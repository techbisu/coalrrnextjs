---
phase: 15
plan: "01"
type: execute
wave: 1
depends_on: []
files_modified:
  - src/core/security/IdentityCryptoService.ts
  - src/lib/citizen-auth.ts
  - src/lib/auth.ts
  - src/infrastructure/security/EdgeRateLimiter.ts
  - src/proxy.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "IdentityCryptoService.getEncryptionSecret(), getPanHashSecret(), and getDecryptionSecrets() fail fast by throwing an explicit configuration Error in production (NODE_ENV === 'production') when secrets are missing, < 32 chars, or in KNOWN_DEV_SECRETS, and never attempt legacy/dev fallback keys in production."
    - "getCurrentCitizen() is wrapped in React.cache(), enforces server-side sliding inactivity timeout (authConfig.idleTimeout.citizenMinutes), stops re-encrypting valid base64url AES-256-GCM pan_number_enc tokens on every call, and replaces silent catch {} blocks with structured console.warn/error logging."
    - "applySessionCookies() and createCitizenSession() align citizenSessionTimestamp cookie httpOnly behavior with proxy.ts (httpOnly: true) and destroyCitizenSession() expires both cookies with maxAge: 0, path: '/', expires: new Date(0)."
    - "src/lib/auth.ts replaces silent catch {} / .catch(() => {}) blocks around session cleanup and audit logging with structured warning logs."
    - "EdgeRateLimiter pins its window store to globalThis with bounded max-entry pruning, routes /api/citizen/auth/verify and /api/citizen/auth/kyc-lookup under the strict 'auth' rate-limit tier, and src/proxy.ts resolves dual-cookie conflicts deterministically, logs inactivity expiry events, and never refreshes citizenSessionTimestamp on logout routes."
  artifacts:
    - "src/core/security/IdentityCryptoService.ts"
    - "src/lib/citizen-auth.ts"
    - "src/lib/auth.ts"
    - "src/infrastructure/security/EdgeRateLimiter.ts"
    - "src/proxy.ts"
  key_links:
    - "EdgeRateLimiter.getTierForPath() maps /api/citizen/auth/verify and /api/citizen/auth/kyc-lookup -> 'auth' tier consumed by src/proxy.ts step 6."
    - "src/lib/citizen-auth.ts citizenSessionTimestamp cookie flags and idle timeout align with src/proxy.ts session inactivity tracking and logout path exclusion."
    - "src/core/security/IdentityCryptoService.ts fail-fast production secret guard protects citizen-auth.ts PAN/mobile encryption and hashing."
---

# Plan 15.01: Session Core, Crypto Fail-Closed, Proxy & Rate Limiting

<objective>
Eliminate production cryptographic fallback vulnerabilities in `IdentityCryptoService`, fix citizen and staff session lifecycle bugs (infinite auto-heal DB writes, missing `React.cache()`, missing server-side citizen sliding idle timeout, silent `catch {}` swallowing, mismatched cookie `httpOnly` / deletion flags), and harden `EdgeRateLimiter` and `src/proxy.ts` against OTP/KYC brute-force, dual-cookie realm ambiguity, and logout timestamp cookie resurrection.

Purpose: Enforce fail-closed cryptographic boundaries (BR-14, DEC-3) and deterministic dual-realm session lifecycle integrity across edge proxy and Node server handlers.
Output: Hardened `IdentityCryptoService.ts`, `citizen-auth.ts`, `auth.ts`, `EdgeRateLimiter.ts`, and `proxy.ts`.
</objective>

<context>
Load these files for context:
- .agent-memory/decisions.md (DEC-3, DEC-10, DEC-18, DEC-30)
- .agent-memory/business-rules.md (BR-14)
- .agents/rules/security.md
- .agents/rules/config-management.md
- src/core/security/IdentityCryptoService.ts
- src/lib/citizen-auth.ts
- src/lib/auth.ts
- src/infrastructure/security/EdgeRateLimiter.ts
- src/proxy.ts
- src/core/config/auth.config.ts
- src/core/config/security.config.ts
</context>

<tasks>

<task type="auto">
  <name>Enforce fail-closed production secrets and decryption in IdentityCryptoService</name>
  <files>
    src/core/security/IdentityCryptoService.ts
  </files>
  <action>
    Update `src/core/security/IdentityCryptoService.ts` to match its own JSDoc fail-fast production guarantees:
    1. In `getEncryptionSecret()` (lines 32–43): when `isProd` (`process.env.NODE_ENV === 'production'`), if `!raw || raw.length < 32 || KNOWN_DEV_SECRETS.has(raw)`, THROW an explicit `Error` (`'[SECURITY FATAL] ENCRYPTION_SECRET must be at least 32 characters and not a default dev secret in production.'`). Remove the resilient fallback return in production.
    2. In `getPanHashSecret()` (lines 66–77): when `isProd`, if `!raw || raw.length < 32 || KNOWN_DEV_SECRETS.has(raw)`, THROW an explicit `Error` (`'[SECURITY FATAL] PAN_HASH_SECRET must be at least 32 characters and not a default dev secret in production.'`). Remove the fallback return in production.
    3. In `getDecryptionSecrets()` (lines 97–109): when `process.env.NODE_ENV === 'production'`, return `[IdentityCryptoService.getEncryptionSecret()]` ONLY — remove all hardcoded dev/legacy fallback keys (`'coalrr_enterprise_secure_key_32b!'`, `'default_secret'`, `'a_very_secure_32_byte_key_min_32!'`) from production decryption attempts. Retain legacy dev candidate keys ONLY when `NODE_ENV !== 'production'`.
    4. In `decrypt()` (lines 142–154): do NOT silently treat arbitrary malformed ciphertext as plaintext in production; keep strict 10-char PAN / 10-digit mobile legacy fallback only when clearly non-base64url or non-production if needed, and log structured warnings if `Buffer.from(cleanToken, 'base64url')` fails tag verification.

    AVOID: Returning hardcoded dev secrets or `KNOWN_DEV_SECRETS` in `NODE_ENV === 'production'` because it allows forged/static ciphertext decryption and breaks DPDP/BR-14 key isolation.
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/security/IdentityCryptoService.test.ts
  </verify>
  <done>
    In `NODE_ENV === 'production'`, missing/short/known-dev `ENCRYPTION_SECRET` or `PAN_HASH_SECRET` throws immediately, and `getDecryptionSecrets()` returns only the validated primary secret.
  </done>
</task>

<task type="auto">
  <name>Fix citizen/staff session caching, auto-heal loop, sliding timeout, cookie flags & structured logging</name>
  <files>
    src/lib/citizen-auth.ts
    src/lib/auth.ts
  </files>
  <action>
    1. Remediate `src/lib/citizen-auth.ts`:
       - Wrap `getCurrentCitizen` in React `cache(async function (): Promise<CitizenAuthUser | null> { ... })` (matching `getCurrentUser` in `src/lib/auth.ts`) to deduplicate DB session/account reads within a single RSC/request render pass.
       - Enforce server-side sliding inactivity timeout inside `getCurrentCitizen()` using `authConfig.idleTimeout.citizenMinutes` (and `last_activity_at` / `session.updt_ts` or `citizenSessionTimestamp` cookie fallback; update activity with debounced touch via `Container.citizenRepository` or `db.session` when stale beyond `securityConfig.sessionActivityDebounceMs`). When idle timeout is exceeded, delete the DB session record, clear citizen cookies, log a structured warning/audit entry, and return `null`.
       - Fix the broken auto-heal at lines 91–103: `IdentityCryptoService.encrypt()` produces a `base64url` string of `iv:authTag:encrypted`, so the outer string NEVER contains `':'` (`!account.pan_number_enc?.includes(':')` was true on EVERY call, causing a DB write on every `getCurrentCitizen()` invocation!). Instead, decode `Buffer.from(account.pan_number_enc, 'base64url').toString('utf8')` and only re-encrypt if the stored value was plaintext (matched raw PAN regex `/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/` and lacked the 3-part `iv:authTag:ciphertext` structure inside `base64url`). Route any DB update through `Container.citizenRepository` (or log error explicitly if repository method is updated) — remove silent `catch {}`.
       - Replace ALL silent `catch {}` / `.catch(() => {})` blocks (lines 62, 79, 86, 102, 162–167, 234) with structured `console.warn('[citizen-auth] ...', err)` logging so decryption failures, `land_owner` fallback failures, and session cleanup errors are never silently swallowed.
       - Align `applySessionCookies()` (lines 206–209) and `createCitizenSession()` (lines 222–225) so `citizenSessionTimestamp` is set with `httpOnly: true` (matching `src/proxy.ts` line 263), `sameSite: 'lax'`, `path: '/'`, `secure: isCookieSecure()`.
       - Fix `destroyCitizenSession()` (lines 229–238): expire both `CITIZEN_SESSION_COOKIE` and `authConfig.cookies.citizenSessionTimestamp` explicitly using `cookieStore.set(name, '', { maxAge: 0, path: '/', expires: new Date(0), httpOnly: true, sameSite: 'lax', secure: isCookieSecure() })` so path/attribute-scoped cookies are guaranteed to clear in all browsers.
    2. Remediate `src/lib/auth.ts`:
       - Replace silent `.catch(() => {})` / `catch (e) {}` blocks at lines 79, 83, 88, 163, 183, and 199 with structured `console.warn('[auth] ...', err)` logging (keeping non-blocking behavior for audit/touch while never hiding errors silently). Keep `touchActivityAsync` debounced warning log on failure only if non-spammy or explicit debug/warn log.

    AVOID: Leaving `!account.pan_number_enc?.includes(':')` as the auto-heal check (triggers a write on every read) or using bare `cookieStore.delete(name)` without matching cookie attributes (`path: '/'`, `maxAge: 0`).
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/citizen/citizen-auth-and-realm.test.ts tests/unit/auth/
  </verify>
  <done>
    `getCurrentCitizen` is `React.cache`-wrapped, does not trigger DB writes for valid encrypted PANs, enforces server-side idle timeout, sets `httpOnly: true` on timestamp cookies, clears cookies with `maxAge: 0`, and neither `citizen-auth.ts` nor `auth.ts` silently swallows errors in `catch {}` blocks.
  </done>
</task>

<task type="auto">
  <name>Harden EdgeRateLimiter and src/proxy.ts for auth-tier OTP/KYC limits, dual-cookie separation & logout safety</name>
  <files>
    src/infrastructure/security/EdgeRateLimiter.ts
    src/proxy.ts
  </files>
  <action>
    1. Update `src/infrastructure/security/EdgeRateLimiter.ts`:
       - In `getTierForPath()`: route `/api/citizen/auth/verify`, `/api/citizen/auth/kyc-lookup`, `/api/citizen/auth/login`, and `/api/citizen/nomination/kyc-lookup` under the strict `'auth'` rate-limit tier (5/min in prod per `securityConfig.rateLimiter.auth`) BEFORE the `/api/citizen` `'citizen'` tier check!
       - Pin the backing `Map<string, WindowBucket>` store to `globalThis.__coalrrEdgeRateLimitStore` (following DEC-10's `globalThis` pattern for Next.js Turbopack per-route module isolation) and enforce a bounded size + expired-entry sweep (`maxEntries` from `securityConfig` or safe cap e.g. 10,000 entries pruning expired buckets first, then oldest) so the in-memory limiter cannot grow unboundedly under IP/key churn.
    2. Update `src/proxy.ts`:
       - Resolve the dual-cookie conflict (`coalrr_session` AND `coalrr_citizen_session` both present simultaneously at lines 144–146): never allow `hasActiveSession = true` with both `isCitizen = false` and `isStaff = false`! Determine active realm cleanly by path context (`/citizen` or `/api/citizen` prefers citizen realm; internal staff paths/APIs prefer staff realm) and enforce idle timeout against the active realm's timestamp (or both when ambiguous), avoiding silent inactivity bypass.
       - At line 157–183 (inactivity timeout expiry): emit a structured warning/security log (`console.warn('[proxy] Session expired due to inactivity', { realm, pathname })`) before returning 401/redirect and clearing cookies.
       - At lines 255–267 (sliding window timestamp refresh): NEVER refresh `sessionTimestamp` or `citizenSessionTimestamp` when `pathname` is a logout endpoint (`/api/citizen/auth/logout`, `/api/auth/logout`, `/api/users/logout`) or when response already cleared auth cookies — preventing `proxy.ts` from resurrecting `coalrr_citizen_session_ts` immediately after logout!

    AVOID: Matching `/api/citizen/*` before `/api/citizen/auth/*` in `EdgeRateLimiter.getTierForPath()` (that exposed OTP verification and KYC PAN+DOB lookup to 120 req/min instead of 5 req/min).
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/citizen/citizen-realm-routing.test.ts tests/unit/citizen/auth-security.test.ts
  </verify>
  <done>
    `/api/citizen/auth/verify` and `/api/citizen/auth/kyc-lookup` resolve to `'auth'` tier, `EdgeRateLimiter` uses a bounded `globalThis` store, `proxy.ts` resolves dual-cookie state deterministically, logs inactivity expirations, and never sets `coalrr_citizen_session_ts` on logout responses.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `npx tsc --noEmit` exits 0
- [ ] `IdentityCryptoService` throws in `NODE_ENV === 'production'` when secrets are missing/default and excludes dev keys from `getDecryptionSecrets()`
- [ ] `citizen-auth.ts` has `cache()`, valid base64url auto-heal check, `httpOnly: true` timestamp cookie, `maxAge: 0` logout clearing, and zero silent `catch {}`
- [ ] `EdgeRateLimiter` pins bounded store on `globalThis` and classifies citizen auth/kyc-lookup routes as `'auth'`
- [ ] `src/proxy.ts` resolves dual cookies without blind spot and excludes logout routes from timestamp cookie refresh
</verification>

<success_criteria>
- [ ] All 3 tasks verified with passing unit tests and clean TypeScript compilation
- [ ] Must-haves confirmed with zero overlaps against Plan 15.02
</success_criteria>
