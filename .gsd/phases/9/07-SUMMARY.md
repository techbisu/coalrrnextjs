# Phase 9 Plan 07 Summary: Form-III Window Expiry Nightly Sweep Job & Grievance Clear

## Objective
Implement scheduled background job `form3WindowExpirySweep.job.ts` to manage the statutory lifecycle of expired 21-day Form-III public notice windows:
1. Sweeps published Form-III notices in `claims.notification_publication` past expiration (`expires_at <= NOW()` / `window_expires_ts <= NOW()` and `is_window_clear = false`).
2. Performs fail-closed grievance gate checking `claims.grievance` for active objections (`status IN ['OPEN', 'UNDER_INVESTIGATION', 'SUBMITTED', 'IN_REVIEW']`). Unresolved objections strictly block window clearance and keep dual workflow freezes active.
3. For clean claims with 0 open grievances:
   - Atomically updates publication notice to `is_window_clear = true`.
   - Deactivates dual workflow freezes (`PAYOUT_FROZEN` and `POSSESSION_FROZEN` in `disbursement.workflow_freeze` set to `status = 'CLEARED'`, `is_active = false`).
   - Transitions `claims.form_i_claim` state to `'PaymentEligible'` (Contract C6).
   - Confirms associated `claims.share_register` slices (`share_status = 'CONFIRMED'`).
   - Emits `CLAIM_PAYMENT_ELIGIBLE` event to EventBus outbox.
   - Invokes `onClaimPaymentEligibleReaction` promoting verified claimant into PAF Family Census (Contract C15).
4. Registers `form3WindowExpirySweep` in `JobDispatcherService` (dev=immediate, prod=BullMQ) and `JobQueue.ts` / cron routes.

## Changes Completed

### Task 1: Author form3WindowExpirySweep Background Job Handler
- **`src/core/jobs/handlers/form3WindowExpirySweep.job.ts`**:
  - Implemented `form3WindowExpirySweepJob(payload?)` supporting both custom reference date payloads and current system time.
  - Queries `claims.notification_publication` candidate records (mockable via Prisma client or fallback via raw SQL).
  - Filters expired notices with un-cleared windows.
  - Enforces fail-closed grievance check querying `claims.grievance` for unresolved objections. If found, logs audit trail and blocks clearance.
  - Executes database transaction for unencumbered notices:
    - Sets `is_window_clear = true`, `cleared_at = NOW()`, `updt_by = 'SYSTEM:form3WindowExpirySweep'`.
    - Deactivates dual freezes (`PAYOUT_FROZEN`, `POSSESSION_FROZEN`) on `disbursement.workflow_freeze` (`status = 'CLEARED'`, `is_active = false`).
    - Transitions claim state to `'PaymentEligible'`.
    - Updates `claims.share_register` slice status to `'CONFIRMED'`.
  - Emits `CLAIM_PAYMENT_ELIGIBLE` outbox event to EventBus with `MODULE_CODES.FORM_I_CLAIM`.
  - Invokes `onClaimPaymentEligibleReaction` promoting claimant into PAF family census.
  - Audits clearance action via `Audit.logCustomAction`.
  - Returns structured result: `{ swept_count, cleared_count, blocked_by_grievance_count, cleared_claim_ids, blocked_claim_ids }`.
- **`src/core/jobs/services/JobDispatcherService.ts`**:
  - Imported `form3WindowExpirySweepJob` and registered `form3WindowExpirySweep: form3WindowExpirySweepJob` in the typed `jobHandlers` registry.
- **`src/core/jobs/JobQueue.ts`**:
  - Exported `JOB_TYPES.FORM3_WINDOW_EXPIRY_SWEEP` and typed `BackgroundJobType`.
- **`src/app/api/cron/process-jobs/route.ts`**:
  - Registered `await jobDispatcher.dispatch('form3WindowExpirySweep', {})` in periodic sweep flow and added `FORM3_WINDOW_EXPIRY_SWEEP` switch handler in `JobQueue.processNext`.
- **Commit**: `172d2b2` (`feat(phase-9): author form3WindowExpirySweep background job handler`).

### Task 2: Author Unit Test Suite for Form-III Window Expiry Sweep
- **`tests/unit/jobs/form3WindowExpirySweep.test.ts`**:
  - Comprehensive unit test suite covering:
    1. *Unexpired Window*: Notice with `expires_at > NOW()` is skipped with 0 mutations.
    2. *Grievance Block*: Notice with `expires_at <= NOW()` and 1 open grievance strictly blocks clearance, keeps dual workflow freezes active, keeps claim in `Published` state, and emits no events.
    3. *Unencumbered Clearance*: Notice with `expires_at <= NOW()` and 0 open grievances sets `is_window_clear = true`, releases freezes, transitions claim state to `PaymentEligible`, confirms share slices, emits `CLAIM_PAYMENT_ELIGIBLE`, and invokes `onClaimPaymentEligibleReaction`.
    4. *Resolved Grievance Clearance*: Claims with all grievances resolved are unblocked and cleared.
    5. *Mixed Batch Routing*: Correctly handles batches containing combinations of unexpired, blocked, and unencumbered notices.
    6. *JobDispatcher Registration*: Validates registration in `JobDispatcherService` and dispatch capability.
- **Commit**: `27ca2ea` (`feat(phase-9): author unit test suite for form-iii window expiry sweep`).

## Verification Evidence
- `npx vitest run tests/unit/jobs/form3WindowExpirySweep.test.ts`: 6/6 tests passing (100%).
- `npx vitest run tests/unit/claims/form-ii-and-iii-publication.test.ts`: 10/10 tests passing (100%).
- `npm run type-check` (`tsc --noEmit`): 0 TypeScript compilation errors.

## Git Commits
- `172d2b2`: `feat(phase-9): author form3WindowExpirySweep background job handler`
- `27ca2ea`: `feat(phase-9): author unit test suite for form-iii window expiry sweep`
