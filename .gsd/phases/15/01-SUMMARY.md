---
phase: 15
plan: "01"
status: complete
completed_at: 2026-12-03T12:08:00+05:30
---

# Summary: Plan 15.01 (Session Core, Crypto Fail-Closed, Proxy & Rate Limiting)

## Overview
Plan 15.01 enforces fail-closed production cryptography in `IdentityCryptoService` (eliminating static/dev secret fallbacks and plaintext decryption in `NODE_ENV === 'production'`), hardens citizen and staff session lifecycles (`React.cache()` wrapping, fixed `base64url` PAN auto-heal check, server-side citizen sliding inactivity timeout, `httpOnly: true` activity timestamp cookies, `maxAge: 0` cookie expiry, and structured `console.warn` logging replacing silent `catch {}` blocks), pins `EdgeRateLimiter` to a bounded `globalThis.__coalrrEdgeRateLimitStore` with strict `'auth'`-tier routing for citizen OTP/KYC endpoints, and fixes dual-cookie realm conflict resolution and logout timestamp cookie resurrection in `src/proxy.ts`.

---

## Tasks Completed

### Task 1: Enforce fail-closed production secrets and decryption in `IdentityCryptoService` ✅
- **Files:**
  - `src/core/security/IdentityCryptoService.ts`
  - `tests/unit/security/IdentityCryptoService.test.ts`
- **Commit:** N/A (uncommitted)
- **Summary:**
  - Expanded `KNOWN_DEV_SECRETS` to also cover 32-character padded forms (`default_secret!!!!!!!!!!!!!!!!!!`, `coalrr_pan_hmac_secret_key_v1!!!`).
  - Updated `getEncryptionSecret()` and `getPanHashSecret()` to throw an explicit `[SECURITY FATAL]` `Error` whenever `NODE_ENV === 'production'` and the resolved secret is missing, `< 32` characters, or present in `KNOWN_DEV_SECRETS`.
  - Updated `getDecryptionSecrets()` to return `[IdentityCryptoService.getEncryptionSecret()]` strictly in `NODE_ENV === 'production'`, restricting legacy dev candidate keys to non-production environments only.
  - Updated `encrypt()` and `decrypt()` to resolve secrets outside broad `try/catch` blocks so production configuration errors fail fast, restricted the strict 10-char PAN / 10-digit mobile plaintext fallback in `decrypt()` to `!isProd`, and added structured `console.warn` logging on malformed token structure or GCM auth tag failures.
  - Updated `tests/unit/security/IdentityCryptoService.test.ts` to assert fail-closed `[SECURITY FATAL]` throws, production-only single-key `getDecryptionSecrets()`, and production rejection of legacy dev ciphertext and unencrypted PAN/mobile strings (14/14 passing).

### Task 2: Fix citizen/staff session caching, auto-heal loop, sliding timeout, cookie flags & structured logging ✅
- **Files:**
  - `src/lib/citizen-auth.ts`
  - `src/lib/auth.ts`
  - `tests/unit/citizen/verify-route.test.ts`
  - `tests/unit/infrastructure/citizen-repository-and-auth.test.ts`
  - `tests/unit/auth/session-logging.test.ts` (new, 2 tests)
- **Commit:** N/A (uncommitted)
- **Summary:**
  - Wrapped `getCurrentCitizen` in React `cache(...)` to deduplicate DB reads per request/render pass.
  - Added server-side sliding inactivity timeout enforcement in `getCurrentCitizen()` using `authConfig.idleTimeout.citizenMinutes` (evaluating `last_activity_at` / `updt_ts` / `citizenSessionTimestamp` cookie / `entry_ts`), deleting expired sessions via `Container.citizenRepository.deleteSessionByToken`, clearing cookies via `clearCitizenCookies`, logging a structured warning + `Audit.logCustomAction`, and performing debounced non-blocking activity touches when idle beyond `securityConfig.sessionActivityDebounceMs`.
  - Fixed the `getCurrentCitizen()` auto-heal check using `isValidEncryptedToken()` (`base64url` decode + 3-part `iv:authTag:ciphertext` verification) so valid AES-256-GCM tokens never trigger DB writes on read; legacy raw PAN values (`RAW_PAN_REGEX`) re-encrypt and persist via `Container.citizenRepository.upsertAccount`.
  - Replaced all silent `catch {}` / `.catch(() => {})` blocks in `src/lib/citizen-auth.ts` and `src/lib/auth.ts` with structured `console.warn` logging.
  - Updated `applySessionCookies()` and `createCitizenSession()` to set `httpOnly: true, sameSite: 'lax', path: '/', secure: isCookieSecure()` on `citizenSessionTimestamp`, and updated `destroyCitizenSession()` to expire both `CITIZEN_SESSION_COOKIE` and `authConfig.cookies.citizenSessionTimestamp` with `maxAge: 0, path: '/', expires: new Date(0), httpOnly: true, sameSite: 'lax', secure: isCookieSecure()`.
  - Updated `tests/unit/citizen/verify-route.test.ts` (`httpOnly: true` contract), updated/expanded `tests/unit/infrastructure/citizen-repository-and-auth.test.ts` (valid-token no-write check, legacy auto-heal check, idle expiry check, and `maxAge: 0` cookie clearing), and added `tests/unit/auth/session-logging.test.ts`.

### Task 3: Harden `EdgeRateLimiter` and `src/proxy.ts` for auth-tier OTP/KYC limits, dual-cookie separation & logout safety ✅
- **Files:**
  - `src/core/config/security.config.ts`
  - `src/infrastructure/security/EdgeRateLimiter.ts`
  - `src/proxy.ts`
  - `tests/unit/citizen/citizen-realm-routing.test.ts`
- **Commit:** N/A (uncommitted)
- **Summary:**
  - Added `securityConfig.edgeRateLimiterMaxEntries` (`RL_EDGE_MAX_ENTRIES ?? 10_000`) to `src/core/config/security.config.ts`.
  - Updated `EdgeRateLimiter.getTierForPath()` to classify `/api/citizen/auth/verify`, `/api/citizen/auth/kyc-lookup`, `/api/citizen/auth/login`, and `/api/citizen/nomination/kyc-lookup` under the strict `'auth'` tier BEFORE the `/api/citizen` `'citizen'` tier check.
  - Pinned `EdgeRateLimiter`'s backing store to `globalThis.__coalrrEdgeRateLimitStore` and added `pruneIfNeeded()` to evict expired buckets first and oldest entries thereafter when reaching `securityConfig.edgeRateLimiterMaxEntries`.
  - Updated `src/proxy.ts` to resolve dual-cookie conflicts (`coalrr_session` + `coalrr_citizen_session`) deterministically via `isCitizenPath(pathname)` so `hasActiveSession === true` always sets exactly one of `isCitizen` or `isStaff`, enforce idle timeout against the active realm (and clean up expired secondary realm cookies), emit `console.warn('[proxy] Session expired due to inactivity', { realm, pathname })` before clearing cookies/returning 401 or redirect, and skip refreshing activity timestamp cookies on logout endpoints (`LOGOUT_PATHS`: `/api/citizen/auth/logout`, `/api/auth/logout`, `/api/users/logout`) or when the active cookie was cleared on the response.
  - Expanded `tests/unit/citizen/citizen-realm-routing.test.ts` with Layer 4 tests covering `'auth'` tier routing for citizen OTP/KYC routes, `globalThis` store sharing + bounded eviction, dual-cookie conflict resolution + warning logging, and logout timestamp non-resurrection.

---

## Deviations Applied
1. **[Config Hygiene - `src/core/config/security.config.ts`]:** Added `edgeRateLimiterMaxEntries` (`Number(process.env.RL_EDGE_MAX_ENTRIES ?? 10_000)`) to `securityConfig` per `.agents/rules/config-management.md` instead of hardcoding `10_000` inline inside `EdgeRateLimiter.ts`.
2. **[Pre-existing Mock Isolation - `tests/unit/infrastructure/citizen-repository-and-auth.test.ts`]:** Added `vi.spyOn(db, '$queryRaw').mockRejectedValueOnce(...)` in `findAccountByMobile` and `vi.spyOn(Container.citizenRepository, 'findAccountByPanHash').mockResolvedValueOnce(null)` in `bindCitizenAccount` so those pre-existing unit tests do not attempt real TCP connections (`EACCES 127.0.0.1:5433`) in the network-isolated test sandbox.
3. **[Tooling Transparency]:** `codebase-memory` MCP (`list_projects`, `search_graph`, `search_code`) was used for symbol and caller discovery across `src/` and `tests/`; PowerShell `Select-String` was used for `.prisma` model lookup and regex pattern verification across modified files.

---

## Files Changed
### Source / Config (6 files)
- `src/core/security/IdentityCryptoService.ts` *(modified)* — Fail-closed production key guards, production-only `getDecryptionSecrets()`, restricted plaintext fallback in `decrypt()`, structured warning logs.
- `src/core/config/security.config.ts` *(modified)* — Added env-overridable `edgeRateLimiterMaxEntries` (`RL_EDGE_MAX_ENTRIES ?? 10_000`).
- `src/lib/citizen-auth.ts` *(modified)* — `React.cache()` wrapper on `getCurrentCitizen`, server-side sliding idle timeout + debounced touch, fixed `base64url` auto-heal check via `Container.citizenRepository`, `httpOnly: true` on `citizenSessionTimestamp`, `maxAge: 0` cookie clearing, structured `console.warn` error logging.
- `src/lib/auth.ts` *(modified)* — Replaced silent `catch` / `.catch(() => {})` blocks with structured `console.warn('[auth] ...', err)` logging.
- `src/infrastructure/security/EdgeRateLimiter.ts` *(modified)* — `'auth'` tier routing for citizen verify/kyc-lookup/login/nomination-kyc-lookup, `globalThis.__coalrrEdgeRateLimitStore` pinning, bounded max-entry pruning.
- `src/proxy.ts` *(modified)* — Deterministic dual-cookie realm resolution (`isCitizenPath`), secondary expired-realm cookie cleanup, inactivity expiry `console.warn` logging, and logout route exclusion from sliding timestamp cookie refresh.

### Tests & Summary (6 files)
- `tests/unit/security/IdentityCryptoService.test.ts` *(modified)* — Updated production key guardrail assertions to expect `[SECURITY FATAL]` throws and added production `getDecryptionSecrets()` / `decrypt()` tests (14 tests).
- `tests/unit/citizen/verify-route.test.ts` *(modified)* — Updated `applySessionCookies()` contract test to assert `httpOnly: true` on `coalrr_citizen_session_ts` (10 tests).
- `tests/unit/infrastructure/citizen-repository-and-auth.test.ts` *(modified)* — Added valid-token no-write, legacy plaintext auto-heal, idle timeout expiry, and `maxAge: 0` cookie-clear tests + isolated pre-existing DB spies (17 tests).
- `tests/unit/citizen/citizen-realm-routing.test.ts` *(modified)* — Added Layer 4 Plan 15.01 tests for `EdgeRateLimiter` and `proxy.ts` dual-cookie/logout behavior (10 tests).
- `tests/unit/auth/session-logging.test.ts` *(created)* — Verifies structured `console.warn` logging on DB/audit errors in `getCurrentUser()` and `destroySession()` (2 tests).
- `.gsd/phases/15/01-SUMMARY.md` *(created)* — Plan 15.01 execution summary.

---

## Verification
All verification commands were run after the final relevant edits:

1. **TypeScript Compiler Check (`.\node_modules\.bin\tsc.cmd --noEmit --pretty false`):**
   - Executed after all source and test edits (`task-272`): **Status `DONE`, exited with code `0`, 0 errors** across the entire codebase.
2. **Security, Citizen & Session-Logging Unit Tests (`npx vitest run tests/unit/security/IdentityCryptoService.test.ts tests/unit/security/CitizenMobileAuth.test.ts tests/unit/citizen/citizen-auth-and-realm.test.ts tests/unit/citizen/citizen-realm-routing.test.ts tests/unit/citizen/auth-security.test.ts tests/unit/citizen/verify-route.test.ts tests/unit/auth/session-logging.test.ts`):**
   - Executed after all source and test edits in those files (`task-196`): **Command exited with code `0`**.
   - **7 passed (7 files), 93 passed (93 tests), 0 failed, 0 skipped**:
     - `IdentityCryptoService.test.ts` (14 tests)
     - `auth-security.test.ts` (35 tests)
     - `CitizenMobileAuth.test.ts` (4 tests)
     - `session-logging.test.ts` (2 tests)
     - `citizen-auth-and-realm.test.ts` (18 tests)
     - `verify-route.test.ts` (10 tests)
     - `citizen-realm-routing.test.ts` (10 tests)
3. **Auth Unit Test Suite (`npx vitest run tests/unit/auth/ --testTimeout=15000`):**
   - Executed after all `src/lib/auth.ts` and `tests/unit/auth/` edits (`task-217`): **Command exited with code `0`**.
   - **7 passed (7 files), 53 passed (53 tests), 0 failed, 0 skipped**:
     - `test-otp-exposure.test.ts` (5 tests)
     - `EclRegistrationView.test.tsx` (11 tests)
     - `EclRegistrationBackend.test.ts` (16 tests)
     - `login-and-user-repository.test.ts` (7 tests)
     - `session-logging.test.ts` (2 tests)
     - `verify-otp-route.test.ts` (2 tests)
     - `global-otp-disable.test.ts` (10 tests)
4. **Citizen Repository & Auth Unit Tests (`npx vitest run tests/unit/infrastructure/citizen-repository-and-auth.test.ts`):**
   - Executed after final edit to `tests/unit/infrastructure/citizen-repository-and-auth.test.ts` (`task-265`): **Command exited with code `0`**.
   - **1 passed (1 file), 17 passed (17 tests), 0 failed, 0 skipped**.
5. **Static Pattern Audit (`Select-String` on Plan 15.01 source files):**
   - Checked `src/lib/citizen-auth.ts`, `src/lib/auth.ts`, `src/core/security/IdentityCryptoService.ts`, `src/infrastructure/security/EdgeRateLimiter.ts`, `src/proxy.ts` for `catch {}`, `.catch(() => {})`, `httpOnly: false`, and `!account.pan_number_enc?.includes`: **Command exited with code `0`, 0 matches**.
   - *(Pre-existing unrelated note: `tests/unit/core/security/middleware.test.ts` line 323 had a pre-existing baseline failure asserting `/auth/login?expired=1` whereas `src/proxy.ts` redirects to `/?expired=1`; untouched as `/auth/login` does not exist in `src/app/`.)*
