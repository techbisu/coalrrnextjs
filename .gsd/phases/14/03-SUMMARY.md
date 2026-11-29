---
phase: 14
plan: "03"
status: complete
completed_at: 2026-11-27T11:46:00+05:30
---

# Summary: Plan 14.03 (7-State Machine Reconciliation, Spine Guard Fixes & Stage Progress UI)

## Overview
Plan 14.03 reconciles `src/core/workflow/flows/possession.flow.ts` and downstream workflow infrastructure to the canonical 7-state SOP §9 Physical Possession state machine (`AWAITING_DISPATCH`, `DISPATCHED`, `CAPTURED`, `INCOMPLETE`, `GEOTAG_VERIFIED`, `REJECTED`, `SIGNED_LOCKED`), fixes broken `possession.record` and `possession.encroachment` database guard queries, aligns `AdvancePossessionWorkflowUseCase`, `StageProgressLine`, `UnifiedWorkflowTimeline`, `WorkflowFallbackSnapshotService`, and `WorkflowHeaderService`, and updates the workflow test suite.

---

## Tasks Completed

### Task 1: Reconcile `possessionFlow` to canonical 7-state SOP §9 machine ✅
- **Files:** `src/core/workflow/flows/possession.flow.ts`
- **Commit:** N/A (uncommitted per parent directive: "Do NOT git commit")
- **Summary:**
  - Replaced the dead 9-state PascalCase machine (`PendingSurvey`..`SignedLocked`/`Superseded`) with the canonical 7 uppercase codes from `WORKFLOW_STATES.POSSESSION`: `AWAITING_DISPATCH` (initial, `Colliery Surveyor`), `DISPATCHED` (`Field Officer`), `CAPTURED` (`Field Officer`), `GEOTAG_VERIFIED` (`Colliery Surveyor`), `SIGNED_LOCKED` (terminal, `Mine Manager`), `INCOMPLETE` (`Field Officer`, non-terminal `ESCALATION`), and `REJECTED` (`Field Officer`, non-terminal `REJECTED`).
  - Defined all 8 SOP §9 actions across 11 edges: `DISPATCH_TEAM`, `SUBMIT_FIELD_CAPTURE`, `VERIFY_GEOTAG`, `SIGN_AND_LOCK`, `FLAG_INCOMPLETE` (`DISPATCHED -> INCOMPLETE` and `CAPTURED -> INCOMPLETE`), `RE_CAPTURE_FROM_INCOMPLETE` (`INCOMPLETE -> CAPTURED` and `INCOMPLETE -> DISPATCHED`), `REJECT_GEOTAG` (`CAPTURED -> REJECTED`), and `RE_CAPTURE_FROM_REJECTED` (`REJECTED -> CAPTURED` and `REJECTED -> DISPATCHED`).
  - Placed `{ requiresRemarks: true }` inside `metadata.meta` on `FLAG_INCOMPLETE` and `REJECT_GEOTAG` edges to satisfy `TransitionEdge` typing (resolving `TS2353`).

### Task 2: Fix `geodesicValidated` & `zeroEncroachments` DB queries, retire 9-state spine refs & align `AdvancePossessionWorkflowUseCase` ✅
- **Files:**
  - `src/modules/possession/workflow/possession.guards.ts`
  - `src/core/workflow/spine/guards.ts`
  - `src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts`
  - `src/core/workflow/services/WorkflowFallbackSnapshotService.ts`
  - `src/core/workflow/services/WorkflowHeaderService.ts`
- **Commit:** N/A (uncommitted per parent directive)
- **Summary:**
  - `possession.guards.ts`: Added `normalizePossessionGeodesicPoints` normalizing `PillarCoordinate[]` and raw `gps_trace[]` (`{ lat, lon, accuracy_m }`). Fixed `geodesicValidated` to query `client.record.findUnique` (instead of non-existent `client.possession_record`) selecting `{ pillars, gps_trace, closure_error_meters, geofence_valid, schedule_ids, proposal_id }`, treating non-empty `rec.pillars` before `rec.gps_trace` fallback (avoiding empty default `pillars: []` short-circuiting), enforcing `closure_error_meters <= 0.50` / `geofence_valid` / `BoundaryDemarcationService.verifyPillarSequence`, and failing closed on missing geodesic data (`NO_GEODESIC_DATA`).
  - `possession.guards.ts`: Upgraded `zeroEncroachments` to resolve `proposal_id` and `schedule_ids` via `client.record.findUnique` (`possession.encroachment` does not have a `possession_id` column) and query `client.encroachment.count` filtering `proposal_id` + `eviction_status: { notIn: [...RESOLVED_EVICTION_STATUSES] }` (using canonical constant from `@/shared/schemas/encroachment.schema`) and `schedule_id` scoping (`in: scheduleIds` or `null`), failing closed on database query errors.
  - `guards.ts`: Consolidated `GUARDS.geodesicValidated` and `GUARDS.zeroEncroachments` to delegate cleanly to `possessionGuards`.
  - `AdvancePossessionWorkflowUseCase.ts`: Validated `toState` against `CANONICAL_POSSESSION_STATES`, guarded against mutating `SIGNED_LOCKED` records, imported `isActiveEncroachmentStatus` and `normalizePossessionGeodesicPoints`, deferred DB-only `geodesicValidated` lookups cleanly to `WorkflowSpineEngine` when neither `possessionRepo` nor explicit `meta.pillars` is supplied, and propagated `pillars`, `proposalId`, and `scheduleIds` into `enrichedMeta`.
  - `WorkflowFallbackSnapshotService.ts` & `WorkflowHeaderService.ts`: Replaced retired `'SignedLocked'` check and fallback logic with `WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED`, `WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH`, `MODULE_CODES.POSSESSION`, and `(db as any).record.findFirst`.

### Task 3: Update `StageProgressLine`, `UnifiedWorkflowTimeline` & workflow unit tests ✅
- **Files:**
  - `src/shared/components/coalrr/workflow/StageProgressLine.tsx`
  - `src/shared/components/coalrr/workflow/UnifiedWorkflowTimeline.tsx`
  - `tests/unit/workflow/flows.test.ts`
  - `tests/unit/workflow/operational-spine-integration.test.ts`
  - `tests/unit/workflow/stage-progress-line.test.tsx`
  - `tests/unit/workflow/workflow-snapshot-and-repair.test.ts`
  - `tests/unit/workflow/spine-endpoints.test.ts`
- **Commit:** N/A (uncommitted per parent directive)
- **Summary:**
  - `StageProgressLine.tsx`: Excluded non-linear exception states (`INCOMPLETE`, `REJECTED`, etc.) while keeping the 5 linear progression stages visible, anchoring progress at `CAPTURED` (50%, never `null` or `100%`) and rendering contextual pills (`Incomplete — Obstruction Pending` / `Rejected — Re-survey Required`) when active state is `INCOMPLETE` or non-terminal `REJECTED`, while keeping terminal `'Rejected'` (`is_terminal: true`) behavior intact for other modules.
  - `UnifiedWorkflowTimeline.tsx`: Added `possessionBranchState` computation so `INCOMPLETE` and non-terminal `REJECTED` anchor the stepper at `CAPTURED` without marking `SIGNED_LOCKED` completed, updated `getActionConfig` for `FLAG_INCOMPLETE` and `RE_CAPTURE_FROM_REJECTED` (preventing false `REJECT` danger styling on re-capture actions), and rendered contextual header/stage badges.
  - Updated `flows.test.ts` (`possessionFlow` 7-state count, 134 total states, and explicit 8 SOP §9 action check), `operational-spine-integration.test.ts` (`record` & `encroachment` Prisma mocks, 7-state spine transitions, retired 9-state rejection, closure/GPS/dual-signature/encroachment gates, DB `client.record` lookup test, and `INCOMPLETE`/`REJECTED` recovery loops), `stage-progress-line.test.tsx`, `workflow-snapshot-and-repair.test.ts`, and `spine-endpoints.test.ts`.

---

## Deviations Applied
1. **Corrected UI file path + sibling component updates:** `03-PLAN.md` referenced `src/shared/components/coalrr/views/StageProgressLine.tsx`; the actual component path is `src/shared/components/coalrr/workflow/StageProgressLine.tsx`. Its sibling timeline component (`UnifiedWorkflowTimeline.tsx`) and snapshot/header services (`WorkflowFallbackSnapshotService.ts`, `WorkflowHeaderService.ts`) plus 3 additional workflow unit test files (`stage-progress-line.test.tsx`, `workflow-snapshot-and-repair.test.ts`, `spine-endpoints.test.ts`) also consumed retired 9-state strings or linear index assumptions and were updated within Plan 14.03 scope.
2. **Database `possession.encroachment` schema alignment:** Schema inspection showed `possession.encroachment` keys parcels via `(proposal_id, plot_id, schedule_id)` and has no `possession_id` column, so `zeroEncroachments` resolves `proposal_id` + `schedule_ids` from `possession.record` before counting active rows in `client.encroachment`.
3. **Uncommitted working tree:** Left all edits staged/unstaged without creating git commits per explicit parent instruction (`Do NOT git commit`).

---

## Files Changed (13 files)
- `src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts`
- `src/core/workflow/flows/possession.flow.ts`
- `src/core/workflow/services/WorkflowFallbackSnapshotService.ts`
- `src/core/workflow/services/WorkflowHeaderService.ts`
- `src/core/workflow/spine/guards.ts`
- `src/modules/possession/workflow/possession.guards.ts`
- `src/shared/components/coalrr/workflow/StageProgressLine.tsx`
- `src/shared/components/coalrr/workflow/UnifiedWorkflowTimeline.tsx`
- `tests/unit/workflow/flows.test.ts`
- `tests/unit/workflow/operational-spine-integration.test.ts`
- `tests/unit/workflow/spine-endpoints.test.ts`
- `tests/unit/workflow/stage-progress-line.test.tsx`
- `tests/unit/workflow/workflow-snapshot-and-repair.test.ts`

---

## Verification

1. **TypeScript Type Check (`npx tsc --noEmit`):**
   - Executed after final edit: **Exited with code `0`** (0 errors).
2. **Possession Unit Tests (`npx vitest run tests/unit/possession/`):**
   - Executed after final edit: **10 passed (10 files), 89 passed (89 tests), 0 failed**.
3. **Workflow Unit Tests (`npx vitest run tests/unit/workflow/`):**
   - Executed after final edit: **36 passed (36 files), 367 passed (367 tests), 0 failed** (includes `flows.test.ts` [14/14], `operational-spine-integration.test.ts` [15/15], `stage-progress-line.test.tsx` [5/5], `workflow-snapshot-and-repair.test.ts` [13/13], `spine-endpoints.test.ts` [25/25]).
4. **Schema Memory Freshness Check (`npx vitest run tests/unit/memory/schema-memory-fresh.test.ts`):**
   - Executed after final edit: **1 passed (1 file), 8 passed | 1 skipped (9 tests)**.
5. **Retired 9-State & `client.possession_record` Pattern Check (`codebase-memory search_code` + PowerShell `Select-String` across `src/`):**
   - Zero active 9-state workflow machine codes (`PendingSurvey`, `SurveyScheduled`, `PillarsErected`, `SignedCollector`, `SignedProjectOfficer`, `SignedLocked`, `PENDING_SURVEY`, `SURVEY_SCHEDULED`, `PILLARS_ERECTED`, `GEODESIC_VALIDATED`, `JOINT_INSPECTION_PENDING`, `SIGNED_COLLECTOR`, `SIGNED_PROJECT_OFFICER`, `SCHEDULE_SURVEY`, `ERECT_PILLARS`, `VALIDATE_GEODESIC`, `SIGN_COLLECTOR`, `SIGN_PO`) or `client.possession_record` references in M5/workflow `src/` files; `search_code` hit only the negative 9-state rejection test in `tests/unit/workflow/operational-spine-integration.test.ts` (note below on out-of-scope citizen display route).

---

## Deferred / Out-of-Scope Notes
- `src/app/api/citizen/claims/[id]/possession/route.ts:113` emits `demarcation_status: isDemarcationCompleted ? 'DEMARCATED' : 'PENDING_SURVEY'` as a citizen-portal display string unrelated to Module 5 `possessionFlow`; left untouched (out of scope).
