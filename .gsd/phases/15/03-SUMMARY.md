---
phase: 15
plan: "03"
status: complete
completed_at: 2026-12-03T20:08:00+05:30
---

# Summary: Plan 15.03 (Citizen Auth/Profile Endpoints & Citizen Lookup/DocEngine Separation)

## Overview
Plan 15.03 hardens citizen self-service profile, mobile-change, and logout endpoints (`/api/citizen/profile`, `/api/citizen/profile/mobile-change`, `/api/citizen/auth/logout`) and restores secure, ownership-scoped citizen access to Form-I workflows (`/api/claims/land-loser/lookup`, `/api/document-engine/workspace`, `/api/document-engine/generate`, `/api/claims/[id]/acknowledgment`) using the updated `authorizeApi(..., { allowCitizen: true })` and `clearCitizenCookiesOnResponse()` foundations from Plans 15.01 and 15.02.

---

## Tasks Completed

### Task 1: Harden citizen profile, mobile-change & logout endpoints ✅
- **Files:**
  - `src/app/api/citizen/profile/route.ts`
  - `src/app/api/citizen/profile/mobile-change/route.ts`
  - `src/app/api/citizen/auth/logout/route.ts`
  - `src/domain/repositories/ICitizenRepository.ts`
  - `src/infrastructure/persistence/repositories/PrismaCitizenRepository.ts`
  - `src/shared/schemas/citizen-profile.schema.ts`
  - `src/lib/citizen-auth.ts`
- **Commit:** N/A (uncommitted per working-tree convention)
- **Summary:**
  - Removed the `getCurrentUser()` (`empUser`) cross-realm fallback from `GET /api/citizen/profile`; both `GET` and `DELETE` authenticate strictly via `getCurrentCitizen()`.
  - Moved citizen profile consent, claim bank summary, active proceeding check, consent withdrawal, and mobile update queries into `ICitizenRepository` / `PrismaCitizenRepository` (`findConsentsByCitizenId`, `findLatestClaimBankDetails`, `hasActiveProceedings`, `withdrawConsents`, `isMobileHashRegisteredToOther`, `updateAccountMobile`).
  - Replaced silent decryption `catch {}` blocks in `/api/citizen/profile` with structured `console.warn` logging (including when `IdentityCryptoService.decrypt()` returns `null` on malformed tokens).
  - Enforced DPDP statutory retention lock in `DELETE /api/citizen/profile`: blocks consent withdrawal with HTTP `400` if active/non-terminal `claims.form_i_claim` (not in `CLAIM_INACTIVE_STATES`) or `employment.application` (not `APPOINTED`/`REJECTED`) proceedings exist; upon permitted withdrawal, logs via `Container.auditService.logCustomAction`, calls `destroyCitizenSession()`, and expires citizen cookies on the `NextResponse` via `clearCitizenCookiesOnResponse()`.
  - Removed the hardcoded `'123456'` dev OTP bypass in `POST /api/citizen/profile/mobile-change`, validated `send_otp` and `verify_otp` payloads via `.strict()` Zod schemas (`citizenMobileChangeSendOtpSchema`, `citizenMobileChangeVerifyOtpSchema`), enforced real `db.otp_session` + `verifyOTP()` verification, enforced `mobile_hash` uniqueness (`isMobileHashRegisteredToOther`) before updating `citizen.account` (returning HTTP `400` on collision), and audit-logged successful updates.
  - Updated `POST /api/citizen/auth/logout` to call `destroyCitizenSession()` and explicitly expire both `authConfig.cookies.citizenSession` and `authConfig.cookies.citizenSessionTimestamp` on the `NextResponse` (`maxAge: 0, path: '/', expires: new Date(0), httpOnly: true, sameSite: 'lax', secure: isCookieSecure()`).

### Task 2: Restore citizen-capable auth & strict ownership scoping on lookup, document-engine & acknowledgment routes ✅
- **Files:**
  - `src/app/api/claims/land-loser/lookup/route.ts`
  - `src/app/api/document-engine/workspace/route.ts`
  - `src/app/api/document-engine/generate/route.ts`
  - `src/app/api/claims/[id]/acknowledgment/route.ts`
  - `src/core/config/document-engine.config.ts`
  - `src/shared/utils/claim.utils.ts`
- **Commit:** N/A (uncommitted per working-tree convention)
- **Summary:**
  - Updated `GET /api/claims/land-loser/lookup` to use `authorizeApi(['claim.view', 'claim.create'], { allowCitizen: true })` and enforce strict identity scoping when `auth.user.is_citizen === true` (citizens may only query `authType === 'pan'` matching their own verified `pan_hash` / `pan_number`, receiving `403 Forbidden` for any other PAN, Aadhaar, or EPIC lookup).
  - Updated `GET` and `POST` in `/api/document-engine/workspace` to use `authorizeApi(['claim.view', 'document.view', 'document.generate', 'project.view'], { allowCitizen: true })`; restricted citizen callers to `CITIZEN_PERMITTED_TEMPLATES` (`DOCUMENT_TEMPLATES.FORM_I` via `isCitizenPermittedTemplate()`) and verified claim ownership via `claimRepository` + `isCitizenClaimOwner()` (`403 Forbidden` on staff-only templates or foreign `applicationId`).
  - Updated `POST /api/document-engine/generate` to use `authorizeApi(['document.generate', 'claim.create', 'project.view'], { allowCitizen: true })`; for citizen callers, pre-loads `documentInstanceRepository.findById(instanceId)` before queuing generation and enforces `isCitizenPermittedTemplate(instance.template_code)` and `isCitizenClaimOwner()` (`403 Forbidden` otherwise).
  - Updated `GET /api/claims/[id]/acknowledgment` to separate staff authorization (`authorizeApi(['claim.view', 'dashboard.view', 'project.view'], { allowCitizen: false })`) cleanly from `getCurrentCitizen()` claimant fallback and canonical ownership verification via `isCitizenClaimOwner()`.

---

## Deviations Applied
1. **[Rule 2 - Clean Architecture / Config Hygiene]:** Extracted citizen profile DB queries into `ICitizenRepository` / `PrismaCitizenRepository`, extracted `CITIZEN_PERMITTED_TEMPLATES` + `isCitizenPermittedTemplate()` into `src/core/config/document-engine.config.ts`, extracted `buildCitizenClaimActor()` into `src/shared/utils/claim.utils.ts`, and exported `clearCitizenCookiesOnResponse()` from `src/lib/citizen-auth.ts` to prevent logic duplication and raw `db.*` access in citizen profile routes.
2. **[Tooling Transparency]:** `codebase-memory` MCP (`list_projects`, `search_graph`, `search_code`) was used for symbol and caller discovery across `src/` and `tests/`; PowerShell `Select-String` was used for test reference checks, Prisma model inspection, and static pattern verification across the 7 target routes.

---

## Files Changed (15 files in Plan 15.03 scope)
### Source / Config / Schema / Repository / Utils (13 files)
- `src/core/config/document-engine.config.ts` *(modified)* — Added `CITIZEN_PERMITTED_TEMPLATES` and `isCitizenPermittedTemplate()`.
- `src/shared/schemas/citizen-profile.schema.ts` *(modified)* — Added `citizenMobileChangeSendOtpSchema`, `citizenMobileChangeVerifyOtpSchema`, and `citizenMobileChangeActionSchema`.
- `src/shared/utils/claim.utils.ts` *(modified)* — Added `buildCitizenClaimActor()`.
- `src/lib/citizen-auth.ts` *(modified)* — Exported `getExpiredCitizenCookieOpts()` and `clearCitizenCookiesOnResponse()`.
- `src/domain/repositories/ICitizenRepository.ts` *(modified)* — Added profile consent, bank summary, active proceedings, mobile collision check, and mobile update contracts.
- `src/infrastructure/persistence/repositories/PrismaCitizenRepository.ts` *(modified)* — Implemented new citizen repository methods.
- `src/app/api/citizen/profile/route.ts` *(modified)* — Strict `getCurrentCitizen()`, structured decrypt warnings, retention lock on `DELETE`, audit log, session destruction + cookie expiry.
- `src/app/api/citizen/profile/mobile-change/route.ts` *(modified)* — Removed `'123456'` bypass, Zod `.safeParse()`, real `verifyOTP()`, `mobile_hash` uniqueness guard.
- `src/app/api/citizen/auth/logout/route.ts` *(modified)* — Added explicit `clearCitizenCookiesOnResponse()` on `NextResponse`.
- `src/app/api/claims/land-loser/lookup/route.ts` *(modified)* — `allowCitizen: true` + self-PAN enforcement for citizen callers.
- `src/app/api/document-engine/workspace/route.ts` *(modified)* — `allowCitizen: true` + `FORM_I` template restriction + claim ownership verification.
- `src/app/api/document-engine/generate/route.ts` *(modified)* — `allowCitizen: true` + pre-generation instance/template/claim ownership check.
- `src/app/api/claims/[id]/acknowledgment/route.ts` *(modified)* — Separated staff `{ allowCitizen: false }` check from `getCurrentCitizen()` + `isCitizenClaimOwner()`.

### Tests & Summary (2 files)
- `tests/unit/citizen/plan-15-03-endpoints.test.ts` *(created)* — 16 unit tests covering all 7 remediated routes.
- `.gsd/phases/15/03-SUMMARY.md` *(created)* — Plan 15.03 execution summary.

---

## Verification
1. **Plan 15.03 Unit Test Suite (`npx vitest run tests/unit/citizen/citizen-auth-and-realm.test.ts tests/unit/citizen/citizen-remediation-phase1.test.ts tests/unit/security/CitizenMobileAuth.test.ts tests/unit/claims/ClaimAcknowledgment.test.ts tests/unit/document-engine/ tests/unit/citizen/plan-15-03-endpoints.test.ts`):**
   - Executed after final edit (`task-202`): **Command exited with code `0`**.
   - **11 passed (11 files), 82 passed (82 tests), 0 failed, 0 skipped**:
     - `tests/unit/citizen/plan-15-03-endpoints.test.ts` (16 tests)
     - `tests/unit/citizen/citizen-auth-and-realm.test.ts` (18 tests)
     - `tests/unit/citizen/citizen-remediation-phase1.test.ts` (7 tests)
     - `tests/unit/security/CitizenMobileAuth.test.ts` (4 tests)
     - `tests/unit/claims/ClaimAcknowledgment.test.ts` (7 tests)
     - `tests/unit/document-engine/tenant-context-workspace.test.ts` (5 tests)
     - `tests/unit/document-engine/run-leased-document-generation.test.ts` (6 tests)
     - `tests/unit/document-engine/generate-document-job-claim.test.ts` (5 tests)
     - `tests/unit/document-engine/sign-document-sequence.test.ts` (3 tests)
     - `tests/unit/document-engine/workspace-status-route.test.ts` (3 tests)
     - `tests/unit/document-engine/signature-integrity-gate.test.ts` (8 tests)
2. **TypeScript Compiler Check (`npx tsc --noEmit`):**
   - Executed after final edit (`task-211`): **Command exited with code `1`** solely due to 3 pre-existing syntax errors in uncommitted seed files outside Plan 15.03 scope (`prisma/seed/role.seed.ts(90,3)` missing trailing comma on `'colony.view_own'` and `prisma/seed/statutory_compliance_checklist.seed.ts(907,1)` / `(908,5)` malformed edit). **0 TypeScript errors across all `src/` and `tests/` files.**
3. **Static Pattern Audit (`Select-String` on all 7 modified routes):**
   - Checked for `catch {}`, `123456`, `getCurrentUser`, and `'*'`: **Command exited with code `0`, 0 matches**.
