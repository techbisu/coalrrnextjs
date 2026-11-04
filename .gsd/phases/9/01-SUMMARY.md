# Plan 9.01 Summary: M2 Area Statutory Trigger & Claims Availability Dialog

## Summary
Executed Plan 9.01 bridging Module 2 (Land Acquisition Proposals) to Module 3 (Citizen Claims & Share Register). Implemented Area-level statutory vesting verification under Contract C3 and BR-9, excluding dropped plots ($P \ge T$ or non-claimable Annexure B), atomically releasing eligible plots with status `PUBLISHED`, creating claims notification publication records, capturing baseline satellite freeze snapshots in `master.satellite_freeze`, and wiring the frontend `StatutoryDeclarationDialog` into `ProposalHeaderBar.tsx`.

## Key Implementations
1. **TriggerM3ClaimsUseCase (`src/application/use-cases/land-acquisition/TriggerM3ClaimsUseCase.ts`)**:
   - Clean Architecture use case executed in atomic interactive database transaction (`runInTransaction`).
   - Enforces statutory vesting milestone per acquisition mode:
     - CBA Mode 1: `WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED`
     - RFCTLARR Mode 2: `WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED`
     - Direct Purchase Mode 6: `WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED`
   - Contract C3 / BR-9 Plot Gate: filters `del_ts IS NULL`, `acq_status != 'DROPPED'`, `annexure_state != 'B'`, and `available_area > 0`.
   - Updates eligible plot schedules to `acq_status = 'PUBLISHED'`.
   - Captures deterministic SHA-256 baseline satellite freeze in `master.satellite_freeze` and sets `freeze_dt` on `acq_proposal`.
   - Ensures 21-day statutory objection window in `claims.notification_publication`.
   - Emits `ACQUISITION_NOTIFIED` and `PLOTS_RELEASED_TO_M3` to EventBus outbox.
   - Dispatches background job `syncChecklistContext` via `JobDispatcherService`.
   - Provides read-only `getEligibilityPreview()` for modal tally preview.

2. **Guarded API Route (`src/app/api/land-acquisition/proposals/[id]/trigger-m3/route.ts`)**:
   - GET: Evaluates and returns eligibility preview (total, dropped, Annexure B, eligible plots, and statutory vesting status).
   - POST: Executes `TriggerM3ClaimsUseCase`.
   - Guarded via `authorizeApi(['claim.trigger_m3', 'proposal.forward', '*'])` and canonical fallback role check: `hasAnyRole(user, ['AreaLandOfficer', 'AreaGeneralManager', 'Admin', 'Super Administrator'])`.

3. **StatutoryDeclarationDialog (`src/shared/components/coalrr/proposals/StatutoryDeclarationDialog.tsx`)**:
   - Renders mode badge, Contract C3 & BR-9 summary tally grid, statutory vesting status, and warning alerts.
   - Requires explicit statutory confirmation checkbox before enabling primary CTA.
   - On confirmation, executes trigger API, displays success toast via `sonner`, and triggers page refresh.

4. **ProposalHeaderBar Integration (`src/modules/land-acquisition/components/sections/ProposalHeaderBar.tsx`)**:
   - Uses canonical `useRole()` and `usePermission()` hooks.
   - Conditionally displays "Open M3 Claims" button when user holds Area roles or `claim.trigger_m3` and proposal is in statutory vesting state.

## Verification
- Unit test suite `tests/unit/application/use-cases/land-acquisition/TriggerM3ClaimsUseCase.test.ts`: 8/8 tests passing.
- Component test suite `tests/unit/modules/land-acquisition/StatutoryDeclarationDialog.test.tsx`: 3/3 tests passing.
- Total tests: 11/11 passing.
- TypeScript compiler `npx tsc --noEmit`: 0 errors.

## Git Commits
- Task 1: `5833696` (`feat(phase-9): author TriggerM3ClaimsUseCase and guarded API route`)
- Task 2: Code authored, tested, and verified; commit blocked by sandbox `.git` write ACL.
