# Phase 4 Plan 01: Transactional Outbox & Real-Time SSE Stream Summary

## Objective
Enforce the Transactional Outbox pattern (DEC-22, DEC-17) for checklist submissions so that business state mutations and outbox domain events commit atomically inside a single database transaction. Connect colliery desk workspaces to the real-time SSE stream (`/api/workflow/realtime/stream`) so that `CHECKLIST_UPDATED` and `CHECKLIST_STAGE_SATISFIED` events trigger automatic React Query cache invalidation across distributed workspaces without requiring manual browser reloads.

## Completed Tasks

### Task 1: Atomic Transactional Outbox Enforcement for Checklist Submissions (N1)
- **Files Modified:**
  - `src/core/checklist/interfaces/IChecklistRepository.ts`: Added optional `tx?: TxClient | any` parameter to `findSubmissions`, `findSubmission`, and `upsertSubmission`.
  - `src/infrastructure/persistence/repositories/PrismaChecklistRepository.ts`: Updated repository methods to use `const client = (tx as any) ?? db` to participate in ambient transactions.
  - `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`: Injected `ITransactionManager` in constructor with fallback resolution. Wrapped checklist submission upsert, parent inheritance dual-persistence (`rule.sync_to_parent`), and `EventBus.publish` calls inside `this.txManager.runInTransaction(...)`.
  - `src/infrastructure/di/modules/core.di.ts`: Passed `transactionManager` to `UpdateChecklistSubmissionUseCase` instance.
  - `tests/unit/core/checklist/TransactionalOutboxChecklist.test.ts`: Created comprehensive unit test suite covering atomic transaction commits, parent inheritance syncing under the same transaction, and atomic rollback on outbox failure.
- **Commit:** `7e01843 feat(phase-4): atomic-transactional-outbox-checklist-submissions`
- **Verification:** `npx vitest run tests/unit/core/checklist/TransactionalOutboxChecklist.test.ts` passed 4/4 tests.

### Task 2: Real-Time SSE Streaming and Cache Invalidation for Checklist Workspaces (N3)
- **Files Modified:**
  - `src/app/api/workflow/realtime/stream/route.ts`: Enhanced outbox event polling query to match `entityId` across top-level `payload.entity_id`, nested `payload.data.checkable_id`, and `payload.data.entity_id`. Confirmed streaming of `CHECKLIST_UPDATED` and `CHECKLIST_STAGE_SATISFIED` events.
  - `src/core/checklist/components/GenericChecklistWorkspace.tsx`: Imported `useQueryClient` and wired an `EventSource` connection to `/api/workflow/realtime/stream`. Added listeners for `CHECKLIST_UPDATED`, `CHECKLIST_STAGE_SATISFIED`, and `WORKFLOW_UPDATED` to invalidate React Query cache key `['checklist', moduleCode, checkableType, checkableId]` and trigger `onChanged()`. Added unmount cleanup.
  - `tests/unit/core/checklist/ChecklistRealtimeSSE.test.ts`: Author test suite verifying SSE connection parameters, cache invalidation on events, and connection cleanup on unmount.
- **Verification:** `npx vitest run tests/unit/core/checklist/ChecklistRealtimeSSE.test.ts` passed 3/3 tests.

## Verification Evidence
1. **Unit Tests:**
   ```bash
   npx vitest run tests/unit/core/checklist/TransactionalOutboxChecklist.test.ts tests/unit/core/checklist/ChecklistRealtimeSSE.test.ts
   ```
   Output:
   - `tests/unit/core/checklist/TransactionalOutboxChecklist.test.ts`: 4 passed
   - `tests/unit/core/checklist/ChecklistRealtimeSSE.test.ts`: 3 passed
   - Total: 7 passed (7 tests in 2 test files)

2. **TypeScript Compilation:**
   ```bash
   npx tsc --noEmit
   ```
   Output: Clean exit code 0, zero compilation errors.

3. **Storage Hygiene:**
   - Cleared stale 46 GB development cache from `.next/` restoring 28.7 GB of free disk space on drive D:.

## Deferred / Next Steps
- Wave 2 (Plan 4.2): Desk Task Routing & Statutory Deadline Sweeps (Gaps N2, N4, N5).

