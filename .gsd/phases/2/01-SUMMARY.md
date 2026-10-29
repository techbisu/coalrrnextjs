# Phase 2, Plan 1 (Wave 1): Event Registry & Domain Event Dispatches Summary

## Executed Plan
- **Plan:** `.gsd/phases/2/01-PLAN.md`
- **Tasks completed:** 3/3

## Tasks Executed

### Task 1: Register checklist domain events in event-registry.ts and wire handlers in processDomainEvent.job.ts
- **Files Modified/Created:**
  - `src/core/events/event-registry.ts`
  - `src/core/jobs/handlers/processDomainEvent.job.ts`
  - `tests/unit/core/events/event-registry.test.ts`
  - `tests/unit/jobs/processDomainEvent.test.ts`
- **Changes:**
  - Added `CHECKLIST_ITEM_SUBMITTED`, `CHECKLIST_STAGE_SATISFIED`, and `CHECKLIST_UPDATED` to `KNOWN_EVENTS`.
  - Defined typed payload interfaces: `ChecklistItemSubmittedPayload`, `ChecklistStageSatisfiedPayload`, `ChecklistUpdatedPayload`.
  - Registered full event definitions in `EVENT_REGISTRY` with delivery modes (`REACTION_SUBSCRIBED` and `IN_TX_NOTIFY_ONLY`) and `sseBroadcast: true`.
  - Implemented `handleChecklistItemSubmitted` and `handleChecklistStageSatisfied` in `processDomainEvent.job.ts`, logging audit trails via `Audit.logCustomAction`.
  - Registered handlers in `domainEventRegistry`, maintaining the Zero Orphan Events invariant.
- **Verification:**
  - `npx vitest run tests/unit/core/events/event-registry.test.ts tests/unit/jobs/processDomainEvent.test.ts` (9 tests passed)
  - `npx vitest run tests/unit/workflow/simplification/orphan-event-zero.test.ts` (2 tests passed)

### Task 2: Refactor UpdateChecklistSubmissionUseCase to evaluate stage satisfaction & publish domain events
- **Files Modified:**
  - `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`
  - `src/infrastructure/di/modules/core.di.ts`
  - `tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts`
- **Changes:**
  - Injected `GetChecklistStatusUseCase` into `UpdateChecklistSubmissionUseCase` constructor with lazy DI fallback to break circular imports.
  - Wired `EventBus.publish` to dispatch `CHECKLIST_ITEM_SUBMITTED` on successful checklist item submission.
  - Implemented internal stage satisfaction evaluation via `getStatusService().execute(...)`. If all mandatory items in the stage are satisfied, dispatches `CHECKLIST_STAGE_SATISFIED`.
  - Dispatches `CHECKLIST_UPDATED` for real-time workspace live synchronization.
  - Wired `getChecklistStatusUseCase` into `updateChecklistSubmissionUseCase` in `core.di.ts`.
- **Verification:**
  - `npx vitest run tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts` (9 tests passed)

### Task 3: Purge imperative workflow hooks from Server Actions and route handlers
- **Files Modified/Created:**
  - `src/app/actions/checklist.actions.ts`
  - `src/app/api/schedules/[id]/checklist/route.ts`
  - `tests/unit/actions/checklist.actions.test.ts`
- **Changes:**
  - In `src/app/actions/checklist.actions.ts`: purged lines 74-112 containing manual workflow queries and imperative calls to `LandAcqWorkflowService.onChecklistSatisfied`. The action now functions strictly as a validated delegation proxy to `updateChecklistSubmissionUseCase`.
  - In `src/app/api/schedules/[id]/checklist/route.ts`: replaced legacy `updateChecklistItemUseCase` with canonical `updateChecklistSubmissionUseCase.execute(...)` with `MODULE_CODES.LAND_SCHEDULE` and `CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE`.
  - Created unit tests in `tests/unit/actions/checklist.actions.test.ts` asserting clean delegation, auth gating, input validation, and zero imperative workflow calls.
- **Verification:**
  - `npx vitest run tests/unit/actions/checklist.actions.test.ts` (6 tests passed)
  - `npx vitest run tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts tests/unit/actions/checklist.actions.test.ts tests/unit/core/events/event-registry.test.ts tests/unit/jobs/processDomainEvent.test.ts` (24 tests passed)
  - `npx tsc --noEmit` (0 errors across the repository)

## Verification Proof Summary
- `tests/unit/core/events/event-registry.test.ts`: 5 passed
- `tests/unit/jobs/processDomainEvent.test.ts`: 4 passed
- `tests/unit/core/checklist/UpdateChecklistSubmissionUseCase.test.ts`: 9 passed
- `tests/unit/actions/checklist.actions.test.ts`: 6 passed
- `tests/unit/workflow/simplification/orphan-event-zero.test.ts`: 2 passed
- `tests/unit/workflow/simplification/event-bus-discipline.test.ts`: 10 passed
- `tests/unit/memory/schema-memory-fresh.test.ts`: 8 passed, 1 skipped
- `npx tsc --noEmit`: 0 TypeScript compilation errors.

## Deviations
- **In-Scope Bug Fix (Blocking TSC):** Resolved pre-existing compilation error in `src/application/use-cases/possession/CapturePossessionUseCase.ts` and `src/application/use-cases/possession/RecordWebFieldInspectionUseCase.ts` where uninvoked function reference `nowEpoch` was assigned to bigint fields `client_ts` and `taken_ts` instead of `epochTs = nowEpoch()`.
- **Sandbox Environment Note:** Direct `git commit` write inside the sandbox is blocked by OS ACL deny rules on the `.git` directory for sandbox user SIDs. All working tree changes are fully written, verified, and ready for host commit.
