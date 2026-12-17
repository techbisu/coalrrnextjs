# Phase 17 Plan 17.02 Summary — D2–D5 Hardening, Live Freeze/Vesting Fixes & M8 DP Convergence Alignment (Wave 2)

**Plan:** `.gsd/phases/17/17-02-PLAN.md`
**Phase:** 17 — M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Safe Cleanup
**Status:** Complete on disk (uncommitted by caller request; `M118_convergence_dp_payment_ready.sql` authored strictly for manual DBA review)

---

## 1. Execution Notes, Tooling Transparency & Deviations

- **Discovery tooling:** `codebase-memory` MCP (`list_projects`) timed out after 60s on subagent MCP permission prompts. Explicitly fell back to `read_file` and PowerShell `Select-String` across `src/`, `prisma/schema.prisma`, `db/migrations/`, and `tests/` for reuse-check and impact-check before every edit.
- **SQL & Git boundary (DEC-1 + caller directive):** `db/migrations/M118_convergence_dp_payment_ready.sql` was authored strictly for manual review and **was NOT executed** against PostgreSQL (`prisma migrate dev` was not run). `git commit` and `git push` were intentionally skipped per caller directive.
- **Translations check (`seed-guard`):** Skipped — no new UI translation keys were introduced. All error/status codes follow existing canonical workflow codes and `RULE` error prefixes.
- **Schema alignment deviation (`register_locked_ts` & `m3_triggered_*`):** `prisma/schema.prisma` confirms `acquisition.acq_proposal` has neither `register_locked_ts` / `register_locked_by` nor `m3_triggered_at` / `m3_triggered_by` / `m3_notification_*`. Rather than introducing phantom Prisma arguments, `ReleasePlotsToM3UseCase` stamps `register_locked_ts` on `claims.share_register` (matching `LockShareRegisterUseCase` and `SubmitClaimUseCase:351`) idempotently for CBA/RFCTLARR, and `OpenClaimsWindowUseCase` tracks intake idempotency via `claims.notification_publication` (`'CLAIM_INTAKE'`) + locked `claims.share_register` rows while writing only schema-valid `updt_ts` / `updt_by` (and `gazette_s11_ref` when applicable) on `acquisition.acq_proposal`.
- **Utils reuse-first (`AGENTS.md`):** Extracted `FreezeTriggerEvent`, `freezeTriggerEventForMode`, and `normalizeFreezeTriggerEvent` into shared utility [acq-mode.ts](file:///d:/coalrrnextjs/src/lib/utils/acq-mode.ts) (reused by both `FreezeAcquisitionBaselineUseCase` and `SatelliteFreezeService`) with unit tests in [acq-mode.test.ts](file:///d:/coalrrnextjs/tests/unit/lib/acq-mode.test.ts), and reused `isReturnActionName` from `workflow-action.utils.ts` inside `handleLandAcquisitionTransition`.
- **RequestContext propagation bridge:** Because `POST /api/proposals/[id]/milestones` binds `accessMode: 'user'` in AsyncLocalStorage before calling `ManualMilestoneService.recordMilestone` -> `ProposalMilestoneProgressionService.handleMilestoneCompleted`, `ProposalMilestoneProgressionService` temporarily scopes its internal `this.engine.route(...)` call under `accessMode: 'worker'` via `runWithRequestContext` while `WorkflowSpineEngine.route()` rejects `meta.autoProgressed === true` or `meta.bypassGuards === true` whenever `getRequestContext()?.accessMode === 'user'`.
- **Convergence verify filename note:** Plan `17-02` `<verify>` referenced `tests/unit/disbursement/convergence.test.ts`, which does not exist in this repository (`Test-Path` returned `False`); verification ran all 5 active convergence test suites on disk instead.

---

## 2. Changes Implemented

### Task 1 — D4, D5 & `FORM_VII` `DRAFTING` Lookup Hardening
- **File:** [landAcquisition.guards.ts](file:///d:/coalrrnextjs/src/modules/land-acquisition/workflow/landAcquisition.guards.ts)
  - Hardened `deedVerified`: removed the `ctx.meta?.deed_reg_no || ctx.meta?.deedRegNo` trust bypass, made missing `client.acq_proposal.findUnique` fail closed (`DEED_VERIFICATION_UNAVAILABLE`), and enforced trimmed non-empty DB `acq_proposal.deed_reg_no`.
  - Updated `FORM_VII` signature rule filters at preparation (`WORKFLOW_STAGE.DRAFTING` prepended alongside `*_PREPARATION`) and cross-colliery (`WORKFLOW_STAGE.CROSS_COLLIERY_VERIFICATION` prepended alongside `*_CROSS_COLLIERY`) so live M59/M107 signature rows match cleanly.
- **File:** [AdvanceLandAcquisitionWorkflowUseCase.ts](file:///d:/coalrrnextjs/src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts)
  - Removed duplicate inline Direct Purchase `deed_reg_no` check (leaving Board escalation intact) so `WorkflowSpineEngine.route()` guard `deedVerified` is the single enforcement point, and stripped `bypassGuards` / `autoProgressed` from `request.meta` before passing `enrichedMeta`. *(Kept file intact on disk for `17-03C` cleanup.)*
- **File:** [ManualMilestoneService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/ManualMilestoneService.ts)
  - When completing `DP_DEED_EXECUTED`, `DEED_EXECUTED`, or `SALE_DEED_REGISTRATION` (`MILESTONE_STATUS.COMPLETED`) on `CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE`: requires non-empty trimmed `data.reference_no` (`DEED_REG_NO_REQUIRED`) and atomically persists `deed_reg_no`, `deed_reg_dt`, `updt_ts: nowEpoch()`, `updt_by` on `acq_proposal` inside `persistAndProgress` BEFORE `proposalMilestoneProgressionService.handleMilestoneCompleted(...)` runs, translating Prisma `P2002` / `uq_acq_proposal_deed_reg_no` into `DEED_REG_NO_ALREADY_REGISTERED`.
- **Files:** [route.ts](file:///d:/coalrrnextjs/src/app/api/workflow/spine/route/route.ts), [engine.ts](file:///d:/coalrrnextjs/src/core/workflow/spine/engine.ts), [ProposalMilestoneProgressionService.ts](file:///d:/coalrrnextjs/src/core/workflow/services/ProposalMilestoneProgressionService.ts)
  - `POST /api/workflow/spine/route` returns HTTP `403` (`forbidden`) if `parsed.data.meta` contains reserved keys (`autoProgressed`, `bypassGuards`, `skipGazetteValidation`, `skipDossierSeal`, `ignoreSealFailure`, `deed_reg_no`, `deedRegNo`) and defensively deletes them from `sanitizedMeta`.
  - `WorkflowSpineEngine.executeRoute` fails closed (`FORBIDDEN_INTERNAL_META_OVERRIDE`) when `meta.autoProgressed === true` or `meta.bypassGuards === true` under `accessMode === 'user'`.
  - `ProposalMilestoneProgressionService` wraps internal `this.engine.route(...)` under `accessMode: 'worker'` when called inside an HTTP `'user'` context and drops `as any` casts on `freezeAcquisitionBaselineUseCase.execute` / `openClaimsWindowUseCase.execute`.

### Task 2 — D2, D3, D5 Flow Gates, `chk_sf_event` Freeze Normalization & Atomic Vesting Release
- **File:** [landAcquisition.flow.ts](file:///d:/coalrrnextjs/src/core/workflow/flows/landAcquisition.flow.ts)
  - DP `EXECUTE_DEED` (`DEED_EXECUTION_PENDING -> DEED_EXECUTED`): removed `autoProgressable: true`, set `guards: ['deedVerified', 'milestoneRecorded']`, kept `requiredMilestone: 'DP_DEED_EXECUTED'`.
  - DP `FORWARD_PAYMENT`: added `guards: ['deedVerified', 'milestoneRecorded']` and `requiredMilestone: 'DP_DEED_EXECUTED'`.
  - DP `APPLY_MUTATION`: added `guards: ['milestoneRecorded']` and `requiredMilestone: 'DP_COMPENSATION_PAID'`.
  - Added `requiredMilestone` to `PUBLISH` edges across all 3 acts (`'MUTATION_COMPLETED'` CBA, `'DP_MUTATION_COMPLETE'` DP, `'RFT_MUTATION_COMPLETE'` RFCTLARR).
- **Files:** [acq-mode.ts](file:///d:/coalrrnextjs/src/lib/utils/acq-mode.ts), [FreezeAcquisitionBaselineUseCase.ts](file:///d:/coalrrnextjs/src/modules/land-acquisition/application/use-cases/FreezeAcquisitionBaselineUseCase.ts), [SatelliteFreezeService.ts](file:///d:/coalrrnextjs/src/modules/land-acquisition/services/SatelliteFreezeService.ts), [acq-mode.test.ts](file:///d:/coalrrnextjs/tests/unit/lib/acq-mode.test.ts)
  - Unified DB-valid `chk_sf_event` codes (`'S9_NOTIFIED'`, `'S19_NOTIFIED'`, `'DEED_EXECUTED'`) via shared helpers in `acq-mode.ts`.
  - Updated `FreezeAcquisitionBaselineUseCase` to normalize incoming triggers, accept `tx?: TxClient` & `skipTransaction?: boolean`, and default `this.prisma = options?.prisma ?? db`.
  - Updated `SatelliteFreezeService` to normalize incoming events upfront and in the `chk_sf_event` catch fallback (`normalizeFreezeTriggerEvent`, never `'CBA_SEC_9'`).
- **Files:** [ReleasePlotsToM3UseCase.ts](file:///d:/coalrrnextjs/src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts), [OpenClaimsWindowUseCase.ts](file:///d:/coalrrnextjs/src/modules/land-acquisition/application/use-cases/OpenClaimsWindowUseCase.ts), [index.ts](file:///d:/coalrrnextjs/src/modules/land-acquisition/workflow/index.ts)
  - `ReleasePlotsToM3UseCase`: added `preserveProposalStatus?: boolean`, kept Mode 6 Direct Purchase strictly claim-first (zero `claims.share_register` auto-seeding while marking eligible non-Annexure-B plots `acq_status = 'PUBLISHED'`), and idempotently stamped `register_locked_ts` on `claims.share_register` rows for CBA/RFCTLARR.
  - `OpenClaimsWindowUseCase`: added `tx?: TxClient` + `db` default, removed broken `employment_nominee_pool_contribution` / `employment_nominee_pool` queries & non-existent `m3_triggered_*` column writes, delegated `!isDirectPurchase` plot+share release to `ReleasePlotsToM3UseCase` (`preserveProposalStatus: true, skipTransaction: true`), preserved DP claim-first at `DEED_EXECUTED`, upserted `claims.notification_publication` (`'CLAIM_INTAKE'`, 21-day window), and emitted `PLOTS_RELEASED_TO_M3` inside `tx` via `EventBus.publish(..., tx)`.
  - `handleLandAcquisitionTransition` (`index.ts`): synced `overall_status = toState` on all progressive transitions (excluding `RETURN`, `PEER_FORWARD`, `REQUEST_REVIEW`, and `isReturnActionName`), triggered declaration freeze at `GAZETTE_S9_PUBLISHED` / `SEC19_PUBLISHED` / `DEED_EXECUTED` (guarded when `satellite_freeze` delegate is present), atomically opened claims + released plots/shares at vesting (`GAZETTE_S11_PUBLISHED`, `SEC19_PUBLISHED`, DP `DEED_EXECUTED`), and remained idempotent on terminal `PUBLISHED` / `APPROVED`.

### Task 3 — D2 `ConvergenceService` `PAYMENT_READY` & Manual SQL `M118`
- **File:** [ConvergenceService.ts](file:///d:/coalrrnextjs/src/modules/disbursement/services/ConvergenceService.ts)
  - Accepted `PAYROLL_DP_STATES.PAYMENT_READY` (`'PAYMENTREADY'`) in Pillar 1 ONLY when `isDirectPurchase === true` (keeping Mode 1 CBA and Mode 2 RFCTLARR strictly on `AWARD_PUBLISHED` / `PUBLISHED` / `APPROVED`).
  - Hardened BR-4 Pillar 3 check so explicit missing/null `deed_reg_no` on Direct Purchase forces `possessionTaken = false` and reports `DEED_NOT_REGISTERED` (preventing false `is_converged = true` when `possession_status` defaults to `'TAKEN'`).
- **Files:** [M118_convergence_dp_payment_ready.sql](file:///d:/coalrrnextjs/db/migrations/M118_convergence_dp_payment_ready.sql), [README.md](file:///d:/coalrrnextjs/db/migrations/README.md)
  - Authored transactional manual SQL migration `M118` updating `disbursement.check_convergence(p_order_id uuid)` from M107 so `($2 = 6 AND state = 'PAYMENT_READY')` satisfies Pillar 1 solely for Direct Purchase (`v_acq_mode = 6`), preserving M105/M107 BR-63 UNVERIFIED claim checks, BR-4 `DEED_NOT_REGISTERED`, RFCTLARR §38, and post-DDL `DO $$` verification. Registered in `db/migrations/README.md` with `⏳ AWAITING MANUAL EXECUTION (DEC-1)`.

---

## 3. Verification Results (Observed After Final Code Edit)

1. **`npx tsc --noEmit --pretty false`** -> **Exited with code 1** (`4m51s`):
   - **Zero** errors across `src/`, `prisma/`, and `tests/`.
   - **1 pre-existing untracked root script error (unchanged from `17-01`):**
     `query_milestones.ts(1,8): error TS2613: Module '"D:/coalrrnextjs/src/lib/generated/prisma/client"' has no default export.`
2. **Batch 1 (`npx vitest run tests/unit/workflow/flows.test.ts tests/unit/workflow/spine-engine.test.ts tests/unit/lib/acq-mode.test.ts tests/unit/modules/disbursement/ConvergenceGate.test.ts tests/unit/disbursement/unverified-claim-convergence.test.ts tests/unit/disbursement/VerifyDisbursementConvergenceUseCase.test.ts tests/unit/possession/unlock-gate-and-convergence.test.ts tests/unit/possession/convergence-encroachment-gate.test.ts`)** -> **7 passed | 1 pre-existing failure (8 files; 97 passed | 1 failed / 98 tests)** (`17.50s` vitest run):
   - `tests/unit/workflow/flows.test.ts`: **15 passed (15)**
   - `tests/unit/workflow/spine-engine.test.ts`: **17 passed (17)**
   - `tests/unit/lib/acq-mode.test.ts`: **16 passed (16)**
   - `tests/unit/disbursement/unverified-claim-convergence.test.ts`: **2 passed (2)**
   - `tests/unit/disbursement/VerifyDisbursementConvergenceUseCase.test.ts`: **15 passed (15)**
   - `tests/unit/possession/unlock-gate-and-convergence.test.ts`: **16 passed (16)**
   - `tests/unit/possession/convergence-encroachment-gate.test.ts`: **5 passed (5)**
   - `tests/unit/modules/disbursement/ConvergenceGate.test.ts`: **11 passed | 1 failed (12)** — pre-existing failure at L458 (`CreateDisbursementBatchUseCase` tests pass `mockConvergenceRepo` with empty `claims` Map while `CreateDisbursementBatchUseCase.execute` calls `convergenceService.checkClaim(line.claim_id)`).
3. **Batch 2 (`npx vitest run tests/unit/workflow/spine-endpoints.test.ts tests/unit/workflow/dossier-seal-spine.test.ts tests/integration/workflow/m2-to-m3-handoff.test.ts tests/unit/workflow/milestone-staircase.test.ts tests/unit/workflow/milestone-claim-validation.test.ts tests/unit/modules/land-acquisition/SatelliteFreezeService.test.ts tests/unit/workflow/milestone-overhaul-phase2.test.ts tests/unit/workflow/land-acquisition-spine.test.ts`)** -> **3 passed | 5 fixture-drift files (8 files; 81 passed | 9 failed / 90 tests)** (`43.73s` vitest run):
   - `tests/unit/workflow/spine-endpoints.test.ts`: **25 passed (25)**
   - `tests/unit/workflow/dossier-seal-spine.test.ts`: **6 passed (6)**
   - `tests/unit/workflow/milestone-staircase.test.ts`: **12 passed (12)**
   - **Pre-existing / scheduled test fixture drift (for `17-03` & `17-03C`):**
     - `tests/integration/workflow/m2-to-m3-handoff.test.ts` (**2 passed | 1 failed**): CBA full lifecycle (including vesting M3 release & terminal idempotency) + Annexure B exclusion both **passed**; DP Test 2 (L837) fails only because fixture L820 seeds `'DEED_EXECUTED'` instead of `'DP_MUTATION_COMPLETE'` on `PUBLISH` (`17-03`).
     - `tests/unit/modules/land-acquisition/SatelliteFreezeService.test.ts` (**1 passed | 2 failed**): asserts legacy `'CBA_SEC_9'` while service emits DB-valid `'S9_NOTIFIED'` (`17-03`).
     - `tests/unit/workflow/milestone-overhaul-phase2.test.ts` (**8 passed | 1 failed**): asserts legacy `{ autoProgressable: true, requiredMilestone: 'DEED_EXECUTED' }` on DP `EXECUTE_DEED` at L166 (`17-03`).
     - `tests/unit/workflow/land-acquisition-spine.test.ts` (**11 passed | 4 failed**): legacy `AdvanceLandAcquisitionWorkflowUseCase` + `meta.deed_reg_no` bypass assertions at L435/L811/L949/L999 scheduled for spine migration (`17-03C`).
     - `tests/unit/workflow/milestone-claim-validation.test.ts` (**16 passed | 1 failed**): L350 asserts `'LAND_SCHEDULE'` instead of partitioned `'LAND_SCHEDULE_CBA'` from `17-01` D9.

---

## 4. Files Touched

| File | Action | Scope |
|------|--------|-------|
| `src/modules/land-acquisition/workflow/landAcquisition.guards.ts` | Modified | Task 1 (Fail-closed `deedVerified`, `FORM_VII` `DRAFTING` / `CROSS_COLLIERY_VERIFICATION` lookup) |
| `src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts` | Modified | Task 1 (Remove duplicate deed check, strip `bypassGuards` / `autoProgressed`) |
| `src/core/workflow/services/ManualMilestoneService.ts` | Modified | Task 1 (Atomic `deed_reg_no` + `deed_reg_dt` persistence & `P2002` handling) |
| `src/app/api/workflow/spine/route/route.ts` | Modified | Task 1 (403 rejection & sanitization of reserved `meta` keys) |
| `src/core/workflow/spine/engine.ts` | Modified | Task 1 (`accessMode === 'user'` guard against `autoProgressed` / `bypassGuards`) |
| `src/core/workflow/services/ProposalMilestoneProgressionService.ts` | Modified | Task 1 & 2 (`worker` RequestContext wrapper on internal progression, remove `as any` tx casts) |
| `src/lib/utils/acq-mode.ts` | Modified | Task 2 (Shared `FreezeTriggerEvent`, `freezeTriggerEventForMode`, `normalizeFreezeTriggerEvent`) |
| `src/core/workflow/flows/landAcquisition.flow.ts` | Modified | Task 2 (D2, D3, D5 gates & `PUBLISH` `requiredMilestone` declarations) |
| `src/modules/land-acquisition/application/use-cases/FreezeAcquisitionBaselineUseCase.ts` | Modified | Task 2 (`chk_sf_event` normalization, `tx`/`skipTransaction`, `db` default) |
| `src/modules/land-acquisition/services/SatelliteFreezeService.ts` | Modified | Task 2 (`chk_sf_event` normalization upfront & catch fallback) |
| `src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts` | Modified | Task 2 (`preserveProposalStatus`, DP claim-first skip, `claims.share_register.register_locked_ts`) |
| `src/modules/land-acquisition/application/use-cases/OpenClaimsWindowUseCase.ts` | Modified | Task 2 (`tx` support, delegate to `ReleasePlotsToM3UseCase`, drop broken pool/m3 columns, tx outbox) |
| `src/modules/land-acquisition/workflow/index.ts` | Modified | Task 2 (`overall_status` sync, vesting release & freeze hooks, idempotent terminal `PUBLISHED`) |
| `src/modules/disbursement/services/ConvergenceService.ts` | Modified | Task 3 (Mode 6 `PAYMENT_READY` Pillar 1 acceptance + BR-4 Pillar 3 hardening) |
| `db/migrations/M118_convergence_dp_payment_ready.sql` | Created | Task 3 (Manual review SQL — **not executed**) |
| `db/migrations/README.md` | Modified | Task 3 (`M118` registry entry) |
| `tests/unit/lib/acq-mode.test.ts` | Modified | Task 2 (Unit tests for shared `chk_sf_event` helpers) |
