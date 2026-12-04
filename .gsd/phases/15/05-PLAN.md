---
phase: 15
plan: "05"
type: execute
wave: 4
depends_on:
  - "15.01"
  - "15.02"
  - "15.03"
  - "15.04"
files_modified:
  - tests/unit/security/IdentityCryptoService.test.ts
  - tests/unit/auth/session-and-ratelimit-hardening.test.ts
  - tests/unit/core/authorization/authorize-api.test.ts
  - tests/unit/citizen/portal-separation-idor.test.ts
  - tests/unit/citizen/citizen-endpoints-hardening.test.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "Automated Vitest tests prove IdentityCryptoService throws in NODE_ENV === 'production' on missing/short/KNOWN_DEV_SECRETS and never uses dev fallback keys in getDecryptionSecrets()."
    - "Automated Vitest tests prove getCurrentCitizen() does NOT write DB updates on valid base64url encrypted PANs, enforces server-side idle timeout, sets httpOnly: true timestamp cookies, and proxy.ts resolves dual-cookie requests and excludes /api/citizen/auth/logout from timestamp cookie resurrection while classifying verify & kyc-lookup under 'auth' rate-limit tier."
    - "Automated Vitest tests prove cross-citizen PATCH/PUT /api/claims/[id] is rejected with 403, post-DRAFT mutations are rejected with 400, and un-scoped citizen enumeration on /api/employment, /api/disbursement/orders, /api/document-engine/instances, /api/projects, and /api/projects/[id] is rejected with 403."
    - "Automated Vitest tests prove verified citizens succeed (200) on their own /api/claims/land-loser/lookup, /api/document-engine/workspace (FORM_I), /api/document-engine/generate, and /api/claims/[id]/acknowledgment while failing with 403 on foreign claims/PANs/templates."
    - "Automated Vitest tests prove /api/citizen/profile rejects empUser fallback, DELETE /api/citizen/profile destroys session on consent withdrawal, mobile-change rejects '123456' bypass, /api/claims ignores spoofable Referer headers, and silent catch {} regressions are absent."
    - "Full verification suite (npx tsc --noEmit and targeted + regression Vitest suites) passes with 0 failures and 0 skipped tests."
  artifacts:
    - "tests/unit/security/IdentityCryptoService.test.ts"
    - "tests/unit/auth/session-and-ratelimit-hardening.test.ts"
    - "tests/unit/core/authorization/authorize-api.test.ts"
    - "tests/unit/citizen/portal-separation-idor.test.ts"
    - "tests/unit/citizen/citizen-endpoints-hardening.test.ts"
  key_links:
    - "Every security fix across Plans 15.01, 15.02, 15.03, and 15.04 has direct positive AND negative (403/400/throw) automated test assertions."
    - "Final verification runs npx tsc --noEmit and Vitest across security, auth, authorization, citizen, claims, and schema-memory suites."
---

# Plan 15.05: End-to-End Portal Separation, IDOR & Auth Verification Suite

<objective>
Build and execute a comprehensive automated Vitest verification suite covering every security, crypto, session, rate-limiter, authorization, IDOR, enumeration, and citizen endpoint hardening requirement delivered across Plans 15.01–15.04, then run full TypeScript and regression verification.

Purpose: Provide empirical proof (per `.agents/skills/empirical-validation/SKILL.md` and `test-guard` standards) that all Phase 15 vulnerabilities are closed with zero regressions to legitimate citizen and staff workflows.
Output: Updated and new unit/integration-style route test suites plus verified `tsc` and `vitest` execution results.
</objective>

<context>
Load these files for context:
- .agent-memory/decisions.md (DEC-61)
- tests/unit/security/IdentityCryptoService.test.ts
- tests/unit/core/authorization/authorize-api.test.ts
- tests/unit/citizen/citizen-auth-and-realm.test.ts
- tests/unit/citizen/citizen-realm-routing.test.ts
- tests/unit/citizen/auth-security.test.ts
- tests/unit/claims/ClaimAcknowledgment.test.ts
</context>

<tasks>

<task type="auto">
  <name>Add crypto fail-closed, session auto-heal, logout cookie & EdgeRateLimiter/proxy tests</name>
  <files>
    tests/unit/security/IdentityCryptoService.test.ts
    tests/unit/auth/session-and-ratelimit-hardening.test.ts
  </files>
  <action>
    1. Extend `tests/unit/security/IdentityCryptoService.test.ts`:
       - Assert `getEncryptionSecret()`, `getPanHashSecret()`, and `getDecryptionSecrets()` throw explicit fatal errors in `NODE_ENV === 'production'` when env secrets are missing, < 32 chars, or equal to any `KNOWN_DEV_SECRETS` entry.
       - Assert `getDecryptionSecrets()` in production returns ONLY the single configured production key (length 1, no legacy dev keys).
       - Preserve/verify non-production round-trip encryption/decryption and masking tests.
    2. Create `tests/unit/auth/session-and-ratelimit-hardening.test.ts`:
       - Test `getCurrentCitizen()`: valid `base64url` `pan_number_enc` (even without outer `':'`) does NOT trigger `db.account.update` auto-heal DB write; exceeding `citizenMinutes` idle timeout invalidates session and returns `null`; `applySessionCookies` sets `httpOnly: true` on `citizenSessionTimestamp`; `destroyCitizenSession` sets `maxAge: 0` / `expires: new Date(0)`.
       - Test `EdgeRateLimiter`: `/api/citizen/auth/verify` and `/api/citizen/auth/kyc-lookup` return `'auth'` tier (not `'citizen'`); store is pinned on `globalThis` and enforces bounded capacity eviction.
       - Test `proxy()`: dual-cookie requests (`coalrr_session` + `coalrr_citizen_session`) do not silently skip inactivity checks; `/api/citizen/auth/logout` response does NOT resurrect `coalrr_citizen_session_ts`.

    AVOID: Writing trivial tests that pass regardless of implementation or leaving `process.env.NODE_ENV` mutated after tests (always restore env in `afterEach`).
  </action>
  <verify>
    npx vitest run tests/unit/security/IdentityCryptoService.test.ts tests/unit/auth/session-and-ratelimit-hardening.test.ts
  </verify>
  <done>
    All crypto fail-closed, citizen session lifecycle, logout cookie expiry, and EdgeRateLimiter/proxy assertions pass cleanly.
  </done>
</task>

<task type="auto">
  <name>Add authorizeApi, cross-citizen IDOR, enumeration block & citizen endpoint hardening tests</name>
  <files>
    tests/unit/core/authorization/authorize-api.test.ts
    tests/unit/citizen/portal-separation-idor.test.ts
    tests/unit/citizen/citizen-endpoints-hardening.test.ts
  </files>
  <action>
    1. Extend `tests/unit/core/authorization/authorize-api.test.ts`:
       - Assert `{ allowCitizen: false }` rejects valid citizen sessions with 403 even if permission string is present.
       - Assert `{ allowCitizen: true }` evaluates OR-arrays (`['claim.view', 'dashboard.view', '*']`) using consistent `.some()` capability matching for citizens without breaking staff `canAny()`.
       - Assert `CITIZEN_CAPABILITIES` excludes broad un-scoped staff permissions (`employment.view`, `disbursement.view`, `project.view`) or verify exact capability contract.
    2. Create `tests/unit/citizen/portal-separation-idor.test.ts`:
       - Assert Citizen A calling `PATCH /api/claims/[id]` or `PUT /api/claims/[id]` on Citizen B's claim returns `403` and never invokes `claimRepository.update`.
       - Assert Citizen A calling `PATCH` on own non-`DRAFT` claim (or attempting to overwrite `pan_hash`/`citizen_id_hash`/`state`) is rejected (`400`/`403`).
       - Assert Citizen calling `GET /api/employment`, `GET /api/disbursement/orders`, `GET /api/document-engine/instances`, `GET /api/projects`, and `GET /api/projects/[id]` receives `403` (zero cross-citizen PII leakage).
       - Assert `GET /api/claims` ignores spoofed `Referer: http://evil.test/citizen` header when caller is staff/unauthenticated, and fails visibly (`500`) on DB enrichment failure instead of silently swallowing errors.
    3. Create `tests/unit/citizen/citizen-endpoints-hardening.test.ts`:
       - Assert verified Citizen receives `200` on their own `/api/claims/land-loser/lookup`, `/api/document-engine/workspace` (`FORM_I`), `/api/document-engine/generate`, and `/api/claims/[id]/acknowledgment`, and `403` when targeting another citizen's PAN/claim/instance or staff-only template (`FORM_II`/`FORM_III`).
       - Assert `GET /api/citizen/profile` rejects enterprise staff (`empUser`) without citizen cookie (`401`); `DELETE /api/citizen/profile` calls `destroyCitizenSession()`; `POST /api/citizen/profile/mobile-change` rejects `'123456'` when no matching `otp_session` exists and rejects duplicate `mobile_hash`; `POST /api/citizen/auth/logout` sets `Max-Age=0` cookies.

    AVOID: Skipping negative assertions or relaxing status-code expectations on 401/403 security boundaries.
  </action>
  <verify>
    npx vitest run tests/unit/core/authorization/authorize-api.test.ts tests/unit/citizen/portal-separation-idor.test.ts tests/unit/citizen/citizen-endpoints-hardening.test.ts
  </verify>
  <done>
    All authorization, cross-citizen IDOR, enumeration block, citizen lookup/doc-engine, profile, and logout tests pass with zero skipped assertions.
  </done>
</task>

<task type="auto">
  <name>Execute full Phase 15 TypeScript and regression verification sweep</name>
  <files>
    tests/unit/security/IdentityCryptoService.test.ts
    tests/unit/auth/session-and-ratelimit-hardening.test.ts
    tests/unit/core/authorization/authorize-api.test.ts
    tests/unit/citizen/portal-separation-idor.test.ts
    tests/unit/citizen/citizen-endpoints-hardening.test.ts
  </files>
  <action>
    Run the full verification matrix after all code and test edits are complete:
    1. `npx tsc --noEmit` (must exit 0 across the entire repository).
    2. `npx vitest run tests/unit/security/ tests/unit/auth/ tests/unit/core/authorization/ tests/unit/citizen/ tests/unit/claims/ tests/unit/document-engine/ tests/unit/memory/schema-memory-fresh.test.ts`.
    3. Verify via static `search_graph` / `Select-String` check that no `referer.includes('/citizen')`, `'123456'` OTP bypass, `!account.pan_number_enc?.includes(':')`, or production hardcoded dev secrets remain in `src/`.
    4. Document exact observed counts, exit codes, and any environment-skipped live DB probes in `.gsd/phases/15/05-SUMMARY.md` during execution.

    AVOID: Reporting any check as passed without running it after the final edit.
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/security/ tests/unit/auth/ tests/unit/core/authorization/ tests/unit/citizen/ tests/unit/claims/ tests/unit/document-engine/
  </verify>
  <done>
    Zero TypeScript errors and 100% passing Vitest execution across all security, auth, authorization, citizen, claims, and document-engine suites.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `npx tsc --noEmit` exits 0
- [ ] All Phase 15 new and extended test suites pass with 0 failures and 0 relaxed assertions
- [ ] Existing authorization, citizen, claims, and document-engine unit tests pass with zero regressions
</verification>

<success_criteria>
- [ ] All 3 tasks verified empirically
- [ ] Must-haves confirmed
</success_criteria>
