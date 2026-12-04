---
phase: 15
plan: "02"
status: complete
completed_at: 2026-12-03T12:36:00+05:30
---

# Summary: Plan 15.02 (Dual-Realm Auth Reconciliation, Claims IDOR Closure & Route-Level Access Control)

## Overview
Plan 15.02 reconciles enterprise (`user`) and citizen (`citizen`) authentication in `authorizeApi()` (`fail-closed` by default unless `{ allowCitizen: true }`, canonical `.some()` capability check excluding `'*'`, dual-cookie collision logging without mixing identities, and blocking citizen sessions in `authorizeModuleApi()`), tightens `CITIZEN_CAPABILITIES` to remove enterprise-wide browse capabilities (`project.view`, `employment.view`, `disbursement.view`), eliminates header/referer spoofing and un-scoped reads in `/api/claims`, enforces claimant ownership and draft-state/one-time-upload guards across `GET`/`PATCH`/`PUT /api/claims/[id]` and `UpdateDraftClaimUseCase`, and adds `{ allowCitizen: false }` lockdowns to `/api/employment`, `/api/disbursement/orders`, `/api/document-engine/instances`, `/api/projects`, and `/api/projects/[id]`.

---

## Tasks Completed

### Task 1: Reconcile dual-realm `authorizeApi()`, tighten `CITIZEN_CAPABILITIES`, and eliminate dual-cookie mixing ✅
- **Files:**
  - `src/core/authorization/config/citizen-capabilities.config.ts`
  - `src/core/authorization/middleware/authorize.ts`
  - `tests/unit/core/authorization/authorize-api.test.ts`
- **Commit:** N/A (uncommitted per parent directive)
- **Summary:**
  - Removed `'project.view'`, `'employment.view'`, and `'disbursement.view'` from `CITIZEN_CAPABILITIES` in `src/core/authorization/config/citizen-capabilities.config.ts` and retained/added strictly citizen-scoped capabilities (`'citizen.claims.view'`, `'citizen.documents.view'`, `'citizen.employment.view.own'`, `'citizen.disbursement.view.own'`).
  - Updated `authorizeApi(requiredPermission, options?: AuthorizeApiOptions)` in `src/core/authorization/middleware/authorize.ts` and exported `AuthorizeApiOptions`, `AuthorizedApiUser`, and `isCitizenAuthUser()`.
  - Enforced fail-closed default for citizens (`allowCitizen !== true` returns HTTP `403` `'Forbidden'` even when a citizen session exists), switched citizen permission evaluation from broken `.every()` + wildcard behavior to `perms.filter((p) => p !== '*').some((p) => canCitizen(p))`, logged a security warning when both staff and citizen cookies coexist while keeping the enterprise `user` identity unmixed, and added explicit citizen-session `403` rejection in `authorizeModuleApi()`.

### Task 2: Eliminate Referer-spoofable `/api/claims` branch, add DB-level citizen filtering, and close IDOR + post-draft mutation on `/api/claims/[id]` ✅
- **Files:**
  - `src/app/api/claims/route.ts`
  - `src/app/api/claims/[id]/route.ts`
  - `src/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase.ts`
  - `src/shared/utils/claim.utils.ts`
  - `src/shared/schemas/claim.schema.ts`
  - `src/modules/land-acquisition/interfaces/IClaimRepository.ts`
  - `src/infrastructure/persistence/repositories/PrismaClaimRepository.ts`
  - `tests/unit/claims/claims-idor-and-draft-guard.test.ts` (new, 8 tests)
  - `tests/unit/claims/update-draft-claim-idor.test.ts` (new, 7 tests)
- **Commit:** N/A (uncommitted per parent directive)
- **Summary:**
  - Hardened `GET /api/claims` in `src/app/api/claims/route.ts`: removed spoofable `referer.includes('/citizen')`, removed direct `db.*` queries and silent `catch {}` blocks (clean architecture per `service-layer.md`), switched to `authorizeApi(['claim.view', 'citizen.claims.view', 'dashboard.view', 'project.view', '*'], { allowCitizen: true })`, resolved DB-level ownership via `claimRepository.findCitizenAccountById` + `claimRepository.findByCitizen` (falling back to `getClaimsUseCase.execute()` only if `findByCitizen` is unavailable in mocks), and masked PII via `sanitizeClaimForCitizen()`.
  - Hardened `GET`, `PATCH`, and `PUT` in `src/app/api/claims/[id]/route.ts`: enforced `authorizeApi(..., { allowCitizen: true })`, verified claimant ownership (`isCitizenClaimOwner`) and masked PII (`sanitizeClaimForCitizen`) on `GET`, validated `PATCH`/`PUT` request bodies with `updateDraftClaimSchema.safeParse()`, passed explicit `actor` context (`id`, `isCitizen`, `pan_hash`, `owner_id`) into `updateDraftClaimUseCase.execute()`, and mapped `Forbidden` / `not found` / validation failures to HTTP `403` / `404` / `400`.
  - Updated `UpdateDraftClaimUseCase.ts`: requires `actor.id`, validates updates against `.strict()` allowlist `updateDraftClaimSchema.safeParse()`, enforces claimant ownership (`isCitizenClaimOwner`) when `actor.isCitizen === true`, blocks mutations when `ecl_approval_status === 'APPROVED'` or state is non-draft (allowing only one-time `signed_form_i_doc_id` attachment while `signed_form_i_doc_id` is unset in `DRAFTING`/`DRAFT`/`SUBMITTED`), and strips `panNumber`/`aadhaarNumber` before repository persistence.
  - Extended `IClaimRepository` / `PrismaClaimRepository` (`findByCitizen` supporting `pan_hash`, `pan_hashes`, `citizen_id`, `owner_id`, and `LAND_LOSER_PHOTO`/`SIGNED_FORM_I` attachments, plus `findCitizenAccountById`), deduplicated `isCitizenClaimOwner` / `sanitizeClaimForCitizen` in `src/shared/utils/claim.utils.ts`, and exported canonical `.strict()` `updateDraftClaimSchema` in `src/shared/schemas/claim.schema.ts`.

### Task 3: Block un-scoped citizen enumeration on `/api/employment`, `/api/disbursement/orders`, `/api/document-engine/instances`, `/api/projects`, and `/api/projects/[id]` ✅
- **Files:**
  - `src/app/api/employment/route.ts`
  - `src/app/api/disbursement/orders/route.ts`
  - `src/app/api/document-engine/instances/route.ts`
  - `src/app/api/projects/route.ts`
  - `src/app/api/projects/[id]/route.ts`
- **Commit:** N/A (uncommitted per parent directive)
- **Summary:**
  - Configured `{ allowCitizen: false }` explicitly on every staff-only `authorizeApi(...)` call across all handlers (`GET` `/api/employment`, `GET`/`POST` `/api/disbursement/orders`, `GET` `/api/document-engine/instances`, `GET`/`POST` `/api/projects`, `GET`/`PATCH`/`DELETE` `/api/projects/[id]`) and normalized `src/app/api/projects/route.ts` to import canonical `authorizeApi` from `@/core/authorization/middleware/authorize`.

---

## Deviations Applied
1. **[Rule 1 - Mock Compatibility] Updated `tests/unit/core/authorization/authorize-api.test.ts` DB mock:** Added `process: { findFirst: vi.fn().mockResolvedValue(null) }` to `vi.mock('@/lib/db')` so the existing milestone `PATCH` happy-path test aligns with `ManualMilestoneService.validateWorkflowClaim`'s fail-closed check on `db.process.findFirst`.
2. **[Rule 1 - Test Fixture Mask Alignment] Updated `tests/unit/claims/claims-idor-and-draft-guard.test.ts`:** Aligned expected `pan_number_masked` for `draftClaim.pan_number = 'OWNER1111A'` to `'•••• 111A'` matching canonical last-4 PAN masking (`slice(-4)`).
3. **[Tooling] TypeScript Memory Flag & Process Inspection:** Ran both `node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit --pretty false` and `npx tsc --noEmit` cleanly after all code and test edits.

---

## Files Changed (18 files in Plan 15.02 scope)
### Source / Schema / Repository / Config / Utils (14 files)
- `src/core/authorization/config/citizen-capabilities.config.ts` *(modified)* — Replaced un-scoped enterprise browse permissions with citizen-scoped capability strings.
- `src/core/authorization/middleware/authorize.ts` *(modified)* — Dual-realm `authorizeApi(permission, { allowCitizen })`, `isCitizenAuthUser`, dual-cookie collision guard, `authorizeModuleApi` citizen lockdown.
- `src/modules/land-acquisition/interfaces/IClaimRepository.ts` *(modified)* — Extended `findByCitizen` filter signature and added `findCitizenAccountById`.
- `src/infrastructure/persistence/repositories/PrismaClaimRepository.ts` *(modified)* — Implemented DB-level citizen claim lookup, attachment enrichment, and `findCitizenAccountById`.
- `src/shared/utils/claim.utils.ts` *(modified)* — Canonical `isCitizenClaimOwner` and `sanitizeClaimForCitizen` PII masking helpers.
- `src/shared/schemas/claim.schema.ts` *(modified)* — Canonical `.strict()` `updateDraftClaimSchema` allowlist and `UpdateDraftClaimInput` type.
- `src/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase.ts` *(modified)* — Actor ownership enforcement, `updateDraftClaimSchema.safeParse()`, draft-state & one-time signed Form-I upload guards.
- `src/app/api/claims/route.ts` *(modified)* — Removed spoofable referer logic and raw `db.*` calls; DB-level `findByCitizen` + citizen PII sanitization.
- `src/app/api/claims/[id]/route.ts` *(modified)* — `allowCitizen: true`, claimant ownership check & masking on `GET`, `updateDraftClaimSchema.safeParse()` + `actor` forwarding on `PATCH`/`PUT`.
- `src/app/api/employment/route.ts` *(modified)* — Enforced `{ allowCitizen: false }` on `GET`.
- `src/app/api/disbursement/orders/route.ts` *(modified)* — Enforced `{ allowCitizen: false }` on `GET`/`POST`.
- `src/app/api/document-engine/instances/route.ts` *(modified)* — Enforced `{ allowCitizen: false }` on `GET`.
- `src/app/api/projects/route.ts` *(modified)* — Normalized `authorizeApi` import and enforced `{ allowCitizen: false }` on `GET`/`POST`.
- `src/app/api/projects/[id]/route.ts` *(modified)* — Enforced `{ allowCitizen: false }` on `GET`/`PATCH`/`DELETE`.

### Tests & Summary (4 files)
- `tests/unit/core/authorization/authorize-api.test.ts` *(modified)* — Expanded dual-realm/enumeration tests (14 tests total) + `db.process.findFirst` mock compatibility.
- `tests/unit/claims/claims-idor-and-draft-guard.test.ts` *(created/updated)* — 8 unit tests for `UpdateDraftClaimUseCase`, `/api/claims`, and `/api/claims/[id]` IDOR/masking/draft guards.
- `tests/unit/claims/update-draft-claim-idor.test.ts` *(created)* — 7 unit tests for `UpdateDraftClaimUseCase` actor ownership and state-guard invariants.
- `.gsd/phases/15/02-SUMMARY.md` *(created)* — Plan 15.02 execution summary.

---

## Verification
1. **TypeScript Compiler Check (`npx tsc --noEmit` & `node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit --pretty false`):**
   - Executed after final source and test edits (`task-307`, `task-320`): **Command exited with code `0` (0 errors)**.
2. **Plan 15.02 Core Unit Test Suites (`npx vitest run tests/unit/core/authorization/authorize-api.test.ts tests/unit/core/authorization/rbac-invariants.test.ts tests/unit/citizen/citizen-remediation-phase1.test.ts tests/unit/citizen/auth-security.test.ts tests/unit/employment/form-a-xor-and-citizen-ssot.test.ts tests/unit/claims/claims-idor-and-draft-guard.test.ts tests/unit/claims/update-draft-claim-idor.test.ts`):**
   - Executed after final source and test edits (`task-321`): **Command exited with code `0`**.
   - **7 passed (7 files), 92 passed (92 tests), 0 failed, 0 skipped**:
     - `tests/unit/core/authorization/authorize-api.test.ts` (14 tests)
     - `tests/unit/core/authorization/rbac-invariants.test.ts` (13 tests)
     - `tests/unit/citizen/citizen-remediation-phase1.test.ts` (7 tests)
     - `tests/unit/citizen/auth-security.test.ts` (36 tests)
     - `tests/unit/employment/form-a-xor-and-citizen-ssot.test.ts` (7 tests)
     - `tests/unit/claims/claims-idor-and-draft-guard.test.ts` (8 tests)
     - `tests/unit/claims/update-draft-claim-idor.test.ts` (7 tests)
3. **Full Requested Authorization + Claims Suite (`npx vitest run tests/unit/core/authorization/authorize-api.test.ts tests/unit/core/authorization/rbac-invariants.test.ts tests/unit/citizen/citizen-remediation-phase1.test.ts tests/unit/citizen/auth-security.test.ts tests/unit/api/citizen/citizen-portal-security-batch.test.ts tests/unit/employment/form-a-xor-and-citizen-ssot.test.ts tests/unit/claims/`):**
   - Executed after final source and test edits (`task-308`): **20 passed | 1 failed (21 files), 205 passed | 3 failed (208 tests)**.
   - All 15 files in `tests/unit/claims/` (119 tests total) plus 5 of the 6 explicit authorization/citizen/employment test files passed with 0 failures (`adjudicate-and-reject-claim` 10, `approve-claim-route` 6, `ClaimAcknowledgment` 7, `claims-idor-and-draft-guard` 8, `form-ii-and-iii-publication` 10, `guards` 18, `nomination-form-a-download-route` 6, `nominee-claim-schema` 5, `plot-search-route` 3, `share-register-multi-khatian` 4, `share-register-population-modes` 8, `submit-claim-statutory-gates` 10, `SubmitClaimUnverifiedTrack` 6, `title-scrutiny-tally` 11, `update-draft-claim-idor` 7; plus `authorize-api` 14, `rbac-invariants` 13, `citizen-remediation-phase1` 7, `auth-security` 36, `form-a-xor-and-citizen-ssot` 7).
   - **Pre-existing Out-of-Scope Failures (`3 tests` in `tests/unit/api/citizen/citizen-portal-security-batch.test.ts` section `3.4`):** Section `3.1`, `3.5`, and `3.6` (9 tests, including `GET /api/claims in citizen context uses DB-level findByCitizen and strips cleartext bank account and PAN`) all passed; 3 older tests in `3.4 Elimination of Default 1.0-Acre Pledge Fabrication (POST /api/claims/nomination-form-a)` failed with `validation.required` because `nomineeClaimSchema` now requires `nominee_pan_no` and those fixtures omit `nominee_pan_no`. (`nomination-form-a` and `nominee-claim.schema.ts` were not modified in Plan 15.02.)

---

## Deferred / Out-of-Scope Notes
- **Pre-existing `citizen-portal-security-batch.test.ts` (`3.4`):** Updating the 3 `POST /api/claims/nomination-form-a` test payloads in `tests/unit/api/citizen/citizen-portal-security-batch.test.ts` to supply `nominee_pan_no` is outside Plan 15.02 file scope and deferred to the nomination/citizen test cleanup.
- **No Plan 15.01 Files Modified:** `IdentityCryptoService.ts`, `citizen-auth.ts`, `auth.ts`, `EdgeRateLimiter.ts`, and `proxy.ts` remain untouched.
- **No Git Commits Created:** Working tree remains uncommitted per parent instructions.
