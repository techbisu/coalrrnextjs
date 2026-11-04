---
phase: 9
plan: "03"
wave: 2
depends_on: ["01"]
files_modified:
  - src/app/api/citizen/auth/verify/route.ts
  - src/shared/schemas/citizen-auth.schema.ts
  - src/app/(dashboard)/claims/page.tsx
  - tests/unit/citizen/citizen-auth-and-realm.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Citizen registration and login enforce canonical PAN hashing (HMAC-SHA256) per BR-14 and never store plaintext PAN."
    - "Mobile OTP verification captures mandatory DPDP Act 2023 statutory consent timestamp and consent version."
    - "Strict realm isolation (DEC-38) guarantees that external citizens apply exclusively via /citizen, and internal /claims prohibits self-filing (allowApply={false})."
  artifacts:
    - "src/shared/schemas/citizen-auth.schema.ts defines single source of truth Zod validation for mobile OTP and DPDP consent."
    - "src/app/api/citizen/auth/verify/route.ts records DPDP consent metadata and issues scoped citizen session."
    - "src/app/(dashboard)/claims/page.tsx enforces internal officer view-only registry mode with allowApply={false}."
    - "tests/unit/citizen/citizen-auth-and-realm.test.ts verifies DPDP consent recording and realm boundary guards."
---

# Plan 9.03: Citizen Authentication, DPDP Consent & Realm Isolation

<objective>
Harden the external citizen authentication and registration gateway under the Digital Personal Data Protection (DPDP) Act 2023 and enforce strict architectural realm isolation (DEC-38). Citizens register and authenticate at `/citizen` using mobile OTP with mandatory DPDP statutory consent capture, canonical PAN hashing (`IdentityCryptoService.hashPAN`, BR-14), and authenticated AES-256-GCM bank detail encryption. Decouple citizen filing from the internal officer dashboard: `/citizen` is the sole intake portal for land losers, while the internal `/claims` registry strictly operates in review-only mode with `allowApply={false}`.

Purpose: Guarantee data privacy compliance under DPDP Act 2023, prevent internal staff from impersonating citizens or fabricating unvetted claims, and eliminate identity drift between internal and external user contexts.
Output: Shared Zod schema `citizen-auth.schema.ts`, hardened `/api/citizen/auth/verify/route.ts`, isolated `/claims/page.tsx`, and verification test suite `tests/unit/citizen/citizen-auth-and-realm.test.ts`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 9 requirements)
- .agent-memory/decisions.md (DEC-3, DEC-16, DEC-38)
- .agent-memory/business-rules.md (BR-14, BR-23)
- src/core/security/IdentityCryptoService.ts
- src/lib/citizen-auth.ts
- src/app/api/citizen/auth/verify/route.ts
- src/app/(dashboard)/claims/page.tsx
</context>

<tasks>

<task type="auto">
  <name>Author CitizenAuth Zod Schema and Harden OTP Verification Route with DPDP Consent</name>
  <files>
    src/shared/schemas/citizen-auth.schema.ts
    src/app/api/citizen/auth/verify/route.ts
  </files>
  <action>
    1. In `src/shared/schemas/citizen-auth.schema.ts`:
       - Define `CitizenVerifyOtpSchema`:
         - `mobile_no`: valid 10-digit Indian mobile number (`/^[6-9]\d{9}$/`).
         - `otp`: 6-digit numeric string (`/^\d{6}$/`).
         - `pan`: optional 10-character alphanumeric PAN string (`/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i`).
         - `dpdp_consent`: mandatory boolean literal `z.literal(true, { errorMap: () => ({ message: 'validation.dpdp_consent_required' }) })`.
         - `dpdp_consent_version`: string (e.g. `'2023.1'`).
       - Define `CitizenKycSchema` for profile updates with encrypted bank account rules.
    2. In `src/app/api/citizen/auth/verify/route.ts`:
       - Parse request using `CitizenVerifyOtpSchema.safeParse()`.
       - On OTP match:
         - Derive `pan_hash = IdentityCryptoService.hashPAN(pan)` if PAN provided.
         - Update or create `citizen.account` record:
           - Record `dpdp_consent_at = new Date()`, `dpdp_consent_version = body.dpdp_consent_version || '2023.1'`.
           - Set `pan_hash = pan_hash`, `pan_last4 = pan.slice(-4).toUpperCase()`.
           - Set `pan_number_enc = IdentityCryptoService.encrypt(pan)`.
         - Generate secure scoped session token using `createCitizenSession` with `httpOnly`, `secure`, `sameSite: 'lax'` cookie.
         - Return citizen account profile without exposing raw plaintext PAN or session secrets.

    AVOID: Plaintext PAN storage in database or logging.
    USE: `IdentityCryptoService` canonical hashing and AES-256-GCM authenticated encryption.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `CitizenVerifyOtpSchema` is defined, `/api/citizen/auth/verify/route.ts` enforces DPDP consent and canonical PAN hashing, and TypeScript compiles cleanly.
  </done>
</task>

<task type="auto">
  <name>Enforce Strict Realm Isolation in Dashboard Claims Page and Author Verification Test</name>
  <files>
    src/app/(dashboard)/claims/page.tsx
    tests/unit/citizen/citizen-auth-and-realm.test.ts
  </files>
  <action>
    1. In `src/app/(dashboard)/claims/page.tsx`:
       - Ensure `ClaimsPageClient` is invoked with `allowApply={false}`.
       - Disallow internal officers from launching the Form-I self-application wizard directly inside the internal officer workspace.
       - Render a clear banner or tooltip indicating that Form-I claims must be initiated by citizens through the public citizen portal (`/citizen/portal`), or via authorized offline intake desk (`/claims/offline-intake`) with explicit surveyor/clerk attestation.
    2. In `tests/unit/citizen/citizen-auth-and-realm.test.ts`:
       - Test `CitizenVerifyOtpSchema`: verifies rejection when `dpdp_consent` is false or missing.
       - Test PAN hashing: verifies `IdentityCryptoService.hashPAN` produces canonical 64-char SHA256 hex string and is deterministic.
       - Test Realm Isolation: verifies that the internal claims page configuration locks `allowApply={false}` to preserve DEC-38 realm separation.

    AVOID: Blurring citizen self-service identity with internal officer sessions.
    USE: Clean boundary guards and automated unit assertions.
  </action>
  <verify>
    npx vitest run tests/unit/citizen/citizen-auth-and-realm.test.ts
  </verify>
  <done>
    `tests/unit/citizen/citizen-auth-and-realm.test.ts` passes 100% of test assertions.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] PAN numbers are never stored in plaintext and conform to HMAC-SHA256 (BR-14).
- [ ] DPDP consent timestamp and version are captured upon citizen OTP verification.
- [ ] Internal dashboard `/claims` enforces `allowApply={false}` (DEC-38).
- [ ] `npx vitest run tests/unit/citizen/citizen-auth-and-realm.test.ts` passes.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Citizen auth and DPDP consent hardened with strict realm isolation.
</success_criteria>
