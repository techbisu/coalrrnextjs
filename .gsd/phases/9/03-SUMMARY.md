# Plan 9.03 Summary: Citizen Authentication, DPDP Consent & Realm Isolation

**Execution Date:** 2026-11-03
**Status:** Complete
**Phase:** 9 (Module 3 Claims & Share Register)
**Commits:**
- `2b76a7b`: `feat(phase-9): author citizen-auth zod schema and harden otp verify route with dpdp consent`
- `55bc9be`: `feat(phase-9): enforce strict realm isolation in dashboard claims page and author verification test`

---

## 1. Objectives & Compliance
- **Digital Personal Data Protection (DPDP) Act 2023 Compliance**:
  - Enforced mandatory explicit consent verification (`dpdp_consent: true`, version `'2023.1'`) on citizen mobile OTP authentication and profile updates.
  - Stored immutable audit entries in `citizen.consent` capturing timestamp, IP address, user agent, and purpose (`DPDP_ACT_2023_v${version}`).
- **Sensitive PII & Cryptographic Protection (BR-14)**:
  - Canonical deterministic HMAC-SHA256 PAN hashing via `IdentityCryptoService.hashPAN` ensuring constant-time indexed lookup without storing plaintext PAN numbers.
  - Reversible AES-256-GCM encryption for bank account and PAN details (`IdentityCryptoService.encrypt` / `decrypt`).
  - Zero leakage of raw PAN or session secrets in API response payloads or logs (`pan_last4` display mask only).
- **Strict Realm Isolation (DEC-3, DEC-38)**:
  - Preserved boundary between external citizen portal (`/citizen/portal`) and internal colliery enterprise dashboard (`/claims`).
  - Locked internal claims dashboard with `CLAIMS_OFFICER_PANEL_ALLOW_APPLY = false` and `allowApply={false}`, barring internal officers from originating self-filed claims.
  - Added statutory realm isolation banner in `/claims` directing land losers to the public citizen intake portal or authorized offline intake desk.

---

## 2. Changes Made

### A. Shared Validation Schemas
- `src/shared/schemas/citizen-auth.schema.ts`:
  - Defined `CitizenVerifyOtpSchema`: validates 10-digit Indian mobile number (`/^[6-9]\d{9}$/`), 6-digit numeric OTP (`/^\d{6}$/`), optional PAN format (`/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i`), and mandatory `dpdp_consent: z.literal(true)` with default version `'2023.1'`.
  - Defined `CitizenKycSchema`: validates legal profile updates and enforces bank account rules (`account_number` requires corresponding uppercase `ifsc_code`).

### B. Citizen Authentication API & Helper Services
- `src/app/api/citizen/auth/verify/route.ts`:
  - Parses request payloads via `CitizenVerifyOtpSchema.safeParse()`.
  - Resolves OTP sessions from `db.otp_session`.
  - Computes canonical `pan_hash` and `pan_last4` using `IdentityCryptoService`.
  - Records DPDP consent metadata to `citizen.consent`.
  - Issues scoped citizen session cookie via `createCitizenSessionToken` with `httpOnly: true`, `sameSite: 'lax'`, `secure: true`.
  - Returns safe citizen profile projection without raw PAN or session secrets.
- `src/lib/citizen-auth.ts`:
  - Enhanced `bindCitizenAccount` to accept optional `dpdpConsentVersion` and record versioned consent purpose.
- `src/shared/components/coalrr/views/AuthView.tsx`:
  - Updated citizen authentication flows to send `dpdp_consent: true` and `dpdp_consent_version: '2023.1'`.

### C. Dashboard Claims View & Realm Isolation
- `src/app/(dashboard)/claims/page.tsx`:
  - Exported `CLAIMS_OFFICER_PANEL_ALLOW_APPLY = false` constant.
  - Rendered DEC-38 statutory realm isolation alert banner.
  - Passed `allowApply={false}` to `ClaimsPageClient`.
- `src/app/(dashboard)/claims/ClaimsPageClient.tsx`:
  - Updated props interface to accept `allowApply` and hard-lock `allowApply={false}` in `FormIWizardView`.

### D. Verification Test Suite
- `tests/unit/citizen/citizen-auth-and-realm.test.ts`:
  - 17 unit tests verifying:
    - DPDP consent mandatory requirement and error mapping.
    - Mobile and OTP format validation.
    - PAN format validation.
    - KYC profile and bank account refinement rules.
    - Canonical 64-char deterministic HMAC-SHA256 PAN hashing.
    - Authenticated AES-256-GCM encryption/decryption.
    - DEC-38 `CLAIMS_OFFICER_PANEL_ALLOW_APPLY === false` invariant.

---

## 3. Empirical Verification Evidence

1. **Unit Test Suite**:
   ```
   ✓ tests/unit/citizen/citizen-auth-and-realm.test.ts (17 tests) 180ms
   Test Files  1 passed (1)
        Tests  17 passed (17)
   ```
2. **TypeScript Compilation**:
   ```
   npx tsc --noEmit -> Exit code 0 (0 compilation errors).
   ```
3. **Git Commits**:
   - `2b76a7b`: `feat(phase-9): author citizen-auth zod schema and harden otp verify route with dpdp consent`
   - `55bc9be`: `feat(phase-9): enforce strict realm isolation in dashboard claims page and author verification test`

---

## 4. Deviations & Out-of-Scope Discoveries
None. All implementations adhered strictly to the GSD plan and Clean Architecture directives.
