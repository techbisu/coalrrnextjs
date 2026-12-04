# COALRR Edge Security & Proxy Architecture (`src/proxy.ts`)

## 1. Overview
The COALRR Network Proxy (`src/proxy.ts`, conforming to Next.js 16+ convention, formerly `middleware.ts`) acts as the first line of defense for both enterprise users (colliery managers, land officers, HQ directors) and external citizens accessing public claim services. Operating at the network boundary before request routing reaches use cases or database queries, it guarantees deterministic, low-latency security enforcement.

---

## 2. Core Security Controls

### 2.1 Enterprise Security Headers (`SecurityHeadersStage.ts`)
Injected on all non-static responses to mitigate clickjacking, MIME-sniffing, XSS, and unauthorized framing:
- **`Content-Security-Policy`**: Strictly tuned for Next.js App Router with Route-Aware Anti-Framing & Granular `frame-src`:
  - `default-src 'self'`
  - `base-uri 'self'`
  - `object-src 'none'`
  - **Clickjacking Anti-Framing & CSP `frame-src` Invariants**:
    - **Default/Normal Routes**: Strict anti-framing (`frame-ancestors 'none'`, `frame-src 'none'`).
    - **General Document Routes & Download Endpoints (`/documents/*`, `/api/files/*/download`, `/api/claims/*/download`)**: Same-origin framing permitted (`frame-ancestors 'self'`, `frame-src 'self'`), explicitly excluding `blob:` to eliminate arbitrary blob URL embedding vectors.
    - **Specific Document Viewer Route (`/documents/viewer`)**: Strictly confined route permitting client blob previews (`frame-ancestors 'self'`, `frame-src 'self' blob:`).
  - `script-src 'self' 'unsafe-eval' 'unsafe-inline'`
  - `style-src 'self' 'unsafe-inline'`
  - `img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://unpkg.com`
  - `font-src 'self' data:`
  - `connect-src 'self'`
- **`X-Frame-Options`**:
  - `DENY` on all standard routes (blocks all framing).
  - `SAMEORIGIN` strictly scoped to document viewer and download routes.
- **Iframe Sandboxing (`DOCUMENT_PREVIEW_IFRAME_SANDBOX`)**:
  - Enforced across document preview iframes (`FilePreview.tsx`, `DocumentEngine.tsx`) with `sandbox="allow-scripts allow-same-origin allow-popups"`.
  - Disallows `allow-top-navigation`, `allow-modals`, and unrestricted sandbox escape primitives.
- **`X-Content-Type-Options`**: `nosniff` (blocks MIME confusion attacks).
- **`Referrer-Policy`**: `strict-origin-when-cross-origin` (prevents PII leakage in referrers).
- **`Permissions-Policy`**: `camera=(), microphone=(), geolocation=(self)` (allows plot GIS surveying while locking down unused sensors).
- **`Strict-Transport-Security`**: `max-age=31536000; includeSubDomains; preload` (enforced in production or when `hstsMaxAgeSeconds > 0`).
- **Fingerprint Suppression**: Explicitly deletes `X-Powered-By` and `Server` headers.

### 2.2 Host Header Validation (`HostValidationStage.ts`)
- Prevents Host Header Poisoning (password reset cache poisoning, server-side request tampering).
- Evaluates `request.headers.get('host')` against `appConfig.allowedHosts` (configured in `src/core/config/app.config.ts`, overridable by `ALLOWED_HOSTS` or `APP_HOST`).
- Rejects unrecognised or spoofed hosts immediately with `400 Bad Request`.

### 2.3 Edge Sliding-Window Rate Limiting (`EdgeRateLimiter.ts`)
- In-memory sliding-window algorithm executing in Edge runtime without Redis or native Node.js dependency overhead, backed by `globalThis.__coalrrEdgeRateLimitStore` and bounded by `securityConfig.edgeRateLimiterMaxEntries` (`RL_EDGE_MAX_ENTRIES ?? 10_000`) with expired-first eviction.
- Tier-aware limit enforcement:
  - **Auth Tier (`/api/auth/*`, `/api/users/login`, `*/login`, `/api/citizen/auth/verify`, `/api/citizen/auth/kyc-lookup`, `/api/citizen/auth/login`, `/api/citizen/nomination/kyc-lookup`)**: Strict rate limit (`securityConfig.rateLimiter.auth`: default 5 requests / min in production, 30 / min in dev) protecting against credential stuffing, brute-force OTP verification, and KYC enumeration.
  - **Upload Tier (`/api/upload/*`)**: Upload rate limit (`securityConfig.rateLimiter.upload`: default 20 requests / min in production, 100 / min in dev).
  - **Citizen Tier (`/api/citizen/*`)**: Moderate rate limit (`securityConfig.rateLimiter.citizen`: default 120 requests / min in production, 1000 / min in dev).
  - **Enterprise / Unauthenticated API Tiers**: `enterprise` (default 300 / min prod) and `unauthenticated` (`/api/*`, default 60 / min prod).
- Breaches immediately return `429 Too Many Requests` with RFC-compliant headers:
  - `Retry-After`: seconds until the active window resets.
  - `X-RateLimit-Limit`: configured tier maximum.
  - `X-RateLimit-Remaining`: `0`.
  - `X-RateLimit-Reset`: unix epoch timestamp.

### 2.4 Session Inactivity Tracking & Dual-Cookie Realm Isolation
- Inspects active auth cookies (`coalrr_session` for enterprise, `coalrr_citizen_session` for citizens). When both cookies are present simultaneously, `src/proxy.ts` resolves the active realm deterministically via `isCitizenPath(pathname)` without merging identities, and cleans up expired secondary realm cookies.
- Reads the last activity timestamp from the companion `httpOnly: true` cookie (`coalrr_session_ts` / `coalrr_citizen_session_ts`).
- `src/lib/citizen-auth.ts` wraps `getCurrentCitizen` in React `cache()`, enforces the same server-side sliding idle timeout against DB/cookie timestamps, refreshes `last_activity_at` using `securityConfig.sessionActivityDebounceMs`, and validates AES-256-GCM tokens via `base64url` structure before legacy plaintext PAN auto-heal.
- Compares idle duration against `authConfig.idleTimeout`:
  - **Enterprise**: 30 minutes (`AUTH_TIMEOUT_ENTERPRISE_MIN`).
  - **Citizen**: 60 minutes (`AUTH_TIMEOUT_CITIZEN_MIN`).
- **Timeout Breach & Logout Hygiene**:
  - Logs structured `console.warn('[proxy] Session expired due to inactivity', { realm, pathname })` before clearing cookies.
  - API Routes: Responds with `401 Unauthorized` (`{ error: 'Unauthorized', message: 'Session expired due to inactivity' }`).
  - Page Routes: Redirects to `/?expired=1` (or `/citizen/login?expired=1` / `/citizen?expired=1`).
  - Automatically deletes session and timestamp cookies with `Max-Age=0` (`clearCitizenCookiesOnResponse()` on `POST /api/citizen/auth/logout` and `DELETE /api/citizen/profile`).
- **Active Session**: Automatically refreshes the active realm's `*_ts` cookie on non-logout outgoing responses (`LOGOUT_PATHS` excluded so logout cookies are never resurrected).

### 2.5 Fail-Closed Production Cryptography (`IdentityCryptoService.ts`)
- **Production Secret Guards (`NODE_ENV === 'production'`)**: `ENCRYPTION_SECRET` and `PAN_HASH_SECRET` (or `PAN_HASH_PEPPER`) MUST each be configured, at least 32 characters long, and distinct from `KNOWN_DEV_SECRETS`. Otherwise `IdentityCryptoService.getEncryptionSecret()` and `getPanHashSecret()` throw `[SECURITY FATAL]` immediately (fail-closed, zero fallback).
- **Production Decryption Isolation**: `getDecryptionSecrets()` returns strictly `[primary]` in production (legacy dev candidate keys and plaintext PAN/mobile fallback in `decrypt()` are restricted to non-production environments only).
- **Structured Failure Logging**: Malformed tokens and AES-256-GCM authentication tag mismatches emit structured `console.warn` logs without exposing raw secrets or plaintext PII.

### 2.6 Route Matcher & Static Asset Bypass
Configured via Next.js standard regex to bypass static assets, images, and fonts from middleware evaluation. The `proxy.ts` matcher guarantees all `/api/:path*` routes receive security headers and edge rate limiting.
```ts
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
```

---

## 3. Configuration Mapping
All constants are managed under `src/core/config/` per `.agents/rules/config-management.md`:
- `src/core/config/app.config.ts`: `name`, `version`, `allowedHosts`.
- `src/core/config/auth.config.ts`: `idleTimeout`, `cookies`.
- `src/core/config/security.config.ts`: `rateLimiter`, `headers.hstsMaxAgeSeconds`, `inactivityTimeout`.
