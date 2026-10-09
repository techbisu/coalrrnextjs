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
- In-memory sliding-window algorithm executing in Edge runtime without Redis or native Node.js dependency overhead.
- Tier-aware limit enforcement:
  - **Auth Tier (`/api/auth/*`, `/api/users/login`)**: Strict rate limit (default: 5 requests / min) protecting against credential stuffing, brute-force OTP verification, and enumeration.
  - **Citizen Tier (`/api/citizen/*`)**: Moderate rate limit (default: 60 requests / min).
  - **Unauthenticated / API Tier (`/api/*`)**: Protected baseline rate limit (default: 30 requests / min).
- Breaches immediately return `429 Too Many Requests` with RFC-compliant headers:
  - `Retry-After`: seconds until the active window resets.
  - `X-RateLimit-Limit`: configured tier maximum.
  - `X-RateLimit-Remaining`: `0`.
  - `X-RateLimit-Reset`: unix epoch timestamp.

### 2.4 Session Inactivity Tracking (Sliding Window Timeout)
- Inspects active auth cookies (`coalrr_session` for enterprise, `coalrr_citizen_session` for citizens).
- Reads the last activity timestamp from the companion cookie (`coalrr_session_ts` or embedded format).
- Compares idle duration against `authConfig.idleTimeout`:
  - **Enterprise**: 30 minutes (`AUTH_TIMEOUT_ENTERPRISE_MIN`).
  - **Citizen**: 60 minutes (`AUTH_TIMEOUT_CITIZEN_MIN`).
- **Timeout Breach**:
  - API Routes: Responds with `401 Unauthorized` (`{ error: 'Unauthorized', message: 'Session expired due to inactivity' }`).
  - Page Routes: Redirects to `/auth/login?expired=1` (or `/citizen/login?expired=1`).
  - Automatically deletes `coalrr_session`, `coalrr_citizen_session`, and `coalrr_session_ts` with `Max-Age=0`.
- **Active Session**: Automatically updates and refreshes the `coalrr_session_ts` cookie on the outgoing response.

### 2.5 Route Matcher & Static Asset Bypass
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
