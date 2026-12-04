---
phase: 15
plan: "04"
status: complete
completed_at: 2026-12-03T20:50:00+05:30
---

# Summary: Plan 15.04 (Shared UI Components Cleanup & Architectural Decision Record `DEC-61`)

## Overview
Plan 15.04 completes Phase 15 (Wave 3) by isolating shared Form-I portal components along the `DEC-3` / `DEC-38` / `DEC-61` boundaries: citizen views strictly route to `/api/citizen/claims` and disable staff-only Form-II/Form-III batch and project queries, `FormIWizardView` eliminates substring `.includes()` PAN/hash filtering in favor of strict equality via `isCitizenClaimOwner`, `CitizenDashboard` fixes unverified KYC routing and `NomineeDashboardView` `citizen.id` identity props, `FormIUploadWorkspaceModal` rejects missing `signedDoc[0]?.id` without `file_name` fallback, `FormISubmissionSuccessDialog` adds explicit citizen-portal rendering context and error-handled acknowledgment downloads, and `.agent-memory/decisions.md` (`DEC-61`), `docs/authorization.md`, and `docs/security.md` are synchronized.

---

## Tasks Completed

### Task 1: Fix citizen claim fetching, exact PAN filtering & DEC-38 JSDoc in `ClaimTypes.ts` & `FormIWizardView.tsx` ✅
- **Files:**
  - `src/shared/components/coalrr/claims/ClaimTypes.ts`
  - `src/shared/components/coalrr/views/FormIWizardView.tsx`
- **Commit:** N/A (uncommitted per working-tree convention)
- **Summary:**
  - Updated `fetchClaims(isCitizen = false)` in `ClaimTypes.ts` to query `/api/citizen/claims` when `isCitizen === true` and `/api/claims` for staff callers, normalizing plot arrays, `plot_count`, `own_share_acres`, `transparency_window_ends_at`, `daysRemaining`, and `entry_ts` via `normalizeClaimRecord()` so both endpoints map cleanly to `Claim[]`.
  - Added `StaffQueryOptions` (`{ enabled?: boolean }`) and `@remarks` staff-only documentation to `fetchProjects()`, `fetchForm2Batches()`, and `fetchForm3Batches()`, short-circuiting to `[]` when `enabled === false`.
  - Added explicit `DEC-38` JSDoc on `FormIWizardViewProps` and `FormIWizardView` documenting citizen portal (`allowApply={true}` + `citizenProfile`), internal ECL staff registry (`allowApply={false}`), and counter-assisted offline intake (`allowApply={true}` without `citizenProfile` under an authenticated staff session).
  - Updated `FormIWizardView` to distinguish staff counter-assisted sessions (`isStaffUser`) from citizen sessions (`isCitizen`), use distinct `['citizen-claims']` vs `['claims']` and `['citizen_claims_public_notices']` vs `['claims_public_notices']` TanStack Query keys, pass `isCitizen` to `fetchClaims(isCitizen)`, and set `enabled: !isCitizen` on `fetchProjects`, `fetchForm2Batches`, and `fetchForm3Batches`.
  - Replaced substring `.includes()` PAN/hash/meta filtering (previously lines 370–386) with strict exact equality via canonical `isCitizenClaimOwner()` from `@/shared/utils/claim.utils`, exact `pan_number` equality, and safe masked-DTO matching (`pan_number_masked`) only when raw ownership/meta fields are absent.

### Task 2: Fix `CitizenDashboard` CTA/ID props and upload/success modal handling ✅
- **Files:**
  - `src/app/citizen/CitizenDashboard.tsx`
  - `src/shared/components/coalrr/claims/FormIUploadWorkspaceModal.tsx`
  - `src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx`
- **Commit:** N/A (uncommitted per working-tree convention)
- **Summary:**
  - Updated `CitizenDashboard.tsx` to call `() => fetchClaims(true)` for the `['citizen-claims']` query, changed the unverified empty-state "Complete KYC to Apply" CTA from `window.location.href = '/'` to `router.push('/citizen/profile')`, replaced `id: fullName` with `id: citizenProfile?.id || ''` (and forwarded `pan_hash: citizenProfile?.pan_hash || null`) on both `<NomineeDashboardView />` call sites (`PURE_NOMINEE` and `DUAL`), and passed `isCitizenPortal={true}` to `<FormISubmissionSuccessDialog />`.
  - Updated `FormIUploadWorkspaceModal.tsx` to require a persisted `signedDoc[0]?.id?.trim()` and removed the `|| signedDoc[0]?.file_name` fallback, showing a descriptive `toast.error` if the uploaded file lacks a persisted ID.
  - Audited and refined `FormISubmissionSuccessDialog.tsx` with JSDoc, optional `isCitizenPortal?: boolean` and `onDownloadAcknowledgment?: (claim: Claim) => Promise<void> | void` props, citizen-context dashboard button copy (`Return to Citizen Dashboard (Upload Later)`), `encodeURIComponent(claim.id)` acknowledgment URL encoding, loading state, and visible `toast.error` feedback on failed acknowledgment downloads.

### Task 3: Record `DEC-61` in `.agent-memory/decisions.md` and sync `docs/authorization.md` + `docs/security.md` ✅
- **Files:**
  - `.agent-memory/decisions.md`
  - `docs/authorization.md`
  - `docs/security.md`
- **Commit:** N/A (uncommitted per working-tree convention)
- **Summary:**
  - Appended `DEC-61: Dual-Realm Authorization Policy, Controlled Portal Component Sharing & Fail-Closed Session/Crypto Guarantees` to `.agent-memory/decisions.md` without modifying `DEC-1`..`DEC-60` (strict append-only protocol).
  - Updated `docs/authorization.md` with the dual-realm `authorizeApi(..., { allowCitizen })` contract, tightened `CITIZEN_CAPABILITIES`, zero `Referer`/`X-Pathname` trust, dual-cookie collision logging, `authorizeModuleApi()` citizen denial, and mandatory `isCitizenClaimOwner()` / `isCitizenPermittedTemplate()` checks.
  - Updated `docs/security.md` with `'auth'`-tier classification for citizen OTP/KYC endpoints (`/api/citizen/auth/verify`, `/api/citizen/auth/kyc-lookup`, `/api/citizen/auth/login`, `/api/citizen/nomination/kyc-lookup`), `globalThis.__coalrrEdgeRateLimitStore` bounded eviction (`RL_EDGE_MAX_ENTRIES`), dual-cookie resolution + logout non-resurrection (`LOGOUT_PATHS`), `React.cache()` + `base64url` auto-heal check in `citizen-auth.ts`, and fail-closed production `IdentityCryptoService` guarantees.

---

## Deviations Applied
1. **[Rule 1 - Staff Counter-Assisted Intake Compatibility (`FormIWizardView.tsx`)]:** While updating `FormIWizardView`, inspection of `src/app/(dashboard)/claims/offline-intake/OfflineIntakeClient.tsx` showed that authenticated staff officers pass `allowApply={true}` without `citizenProfile`. Derived `isStaffUser = Boolean(user && user.tenant_id !== "public" && !hasRole("citizen"))` so `isCitizen` stays `false` for staff counter-assisted intake (preventing 401 `/api/citizen/claims` calls) while remaining `true` whenever `citizenProfile` is supplied or a citizen session is active.
2. **[Rule 2 - Reuse Check (`FormIWizardView.tsx`)]:** Reused canonical `isCitizenClaimOwner` from `@/shared/utils/claim.utils` for exact citizen ownership verification rather than duplicating equality checks inline.
3. **[Tooling Transparency]:** `codebase-memory` MCP (`search_graph`, `trace_path`, `search_code` on project `D-coalrrnextjs`) was used to locate all callers and dependents of `FormIWizardView`, `fetchClaims`, `FormIUploadWorkspaceModal`, and `FormISubmissionSuccessDialog`; PowerShell `Select-String` was used for static pattern auditing.

---

## Files Changed (10 files in Plan 15.04 scope)
### Source / Docs / Memory (8 files)
- `src/shared/components/coalrr/claims/ClaimTypes.ts` *(modified)* — `fetchClaims(isCitizen?)` routing + `normalizeClaimRecord()` + `StaffQueryOptions` guards on `fetchProjects`/`fetchForm2Batches`/`fetchForm3Batches`.
- `src/shared/components/coalrr/views/FormIWizardView.tsx` *(modified)* — `DEC-38` JSDoc, `isCitizen` query routing & `enabled: !isCitizen` gating, exact equality Citizen Privacy Isolation Guard (`isCitizenClaimOwner`), `isCitizenPortal={isCitizen}` on success dialog.
- `src/app/citizen/CitizenDashboard.tsx` *(modified)* — `fetchClaims(true)`, `/citizen/profile` CTA redirect, `citizenProfile?.id` on `NomineeDashboardView`, `isCitizenPortal={true}` on success dialog.
- `src/shared/components/coalrr/claims/FormIUploadWorkspaceModal.tsx` *(modified)* — Removed `file_name` fallback on `signedDoc[0]?.id` persistence.
- `src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx` *(modified)* — Added `isCitizenPortal` & `onDownloadAcknowledgment` props, JSDoc, safe URL encoding, and visible toast error feedback on download failure.
- `.agent-memory/decisions.md` *(modified — append-only)* — Appended `DEC-61`.
- `docs/authorization.md` *(modified)* — Documented dual-realm `authorizeApi` policy, `CITIZEN_CAPABILITIES`, and resource ownership rules.
- `docs/security.md` *(modified)* — Documented citizen `'auth'` rate-limit tier, bounded `EdgeRateLimiter`, dual-cookie/logout hygiene, and fail-closed `IdentityCryptoService` production guarantees.

### Tests & Summary (2 files)
- `tests/unit/citizen/plan-15-04-portal-ui.test.tsx` *(created)* — 8 unit tests covering `ClaimTypes`, `FormIWizardView`, `CitizenDashboard`, `FormIUploadWorkspaceModal`, and `FormISubmissionSuccessDialog`.
- `.gsd/phases/15/04-SUMMARY.md` *(created)* — Plan 15.04 execution summary.

---

## Verification
1. **Docs Unit Suite (`npx vitest run tests/unit/docs/`):**
   - Executed after docs updates (`task-128`): **Command exited with code `0` — 1 passed (1 file), 7 passed (7 tests), 0 failed, 0 skipped.**
2. **Full Citizen, Claims & Docs Vitest Suite (`npx vitest run tests/unit/citizen/ tests/unit/claims/ tests/unit/docs/`):**
   - Executed after all source, docs, and test edits (`task-132`): **Command exited with code `0` — 27 passed (27 files), 274 passed (274 tests), 0 failed, 0 skipped**:
     - `tests/unit/citizen/` (11 files: `plan-15-04-portal-ui` 8, `plan-15-03-endpoints` 16, `citizen-auth-and-realm` 18, `citizen-realm-routing` 10, `citizen-remediation-phase1` 7, `auth-security` 36, `verify-route` 10, `employment-apply-route` 10, `citizen-grievance` 7, `CitizenManual` 16, `CitizenPaymentProgressDialog` 10)
     - `tests/unit/claims/` (15 files: 119 tests total)
     - `tests/unit/docs/` (1 file: `docReader.test.ts` 7 tests)
3. **TypeScript Compiler Check (`npx tsc --noEmit`):**
   - Executed after all source and test edits (`task-123`): **Command exited with code `1`** solely due to 3 pre-existing syntax errors in uncommitted seed files outside Plan 15.04 scope (`prisma/seed/role.seed.ts(90,3)` and `prisma/seed/statutory_compliance_checklist.seed.ts(907,1)` / `(908,5)`). **0 TypeScript errors across all `src/` and `tests/` files.**
4. **Static Anti-Pattern Audit (`Select-String`):**
   - Verified zero occurrences of `uPanHash.includes`, `cPanHash.includes`, `cMetaStr.includes`, `signedDoc[0]?.file_name`, `id: fullName`, or `window.location.href = '/'` across `FormIWizardView.tsx`, `FormIUploadWorkspaceModal.tsx`, and `CitizenDashboard.tsx`.
