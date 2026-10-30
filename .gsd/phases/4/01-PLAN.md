---
phase: 4
plan: "01"
wave: 1
depends_on: []
files_modified:
  - src/core/checklist/interfaces/IChecklistRepository.ts
  - src/infrastructure/persistence/repositories/PrismaChecklistRepository.ts
  - src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
  - src/app/api/workflow/realtime/stream/route.ts
  - src/core/checklist/components/GenericChecklistWorkspace.tsx
  - tests/unit/core/checklist/TransactionalOutboxChecklist.test.ts
  - tests/unit/core/checklist/ChecklistRealtimeSSE.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Checklist submission upserts and outbox event publishing execute inside a single atomic database transaction (DEC-22, DEC-17)."
    - "If an outbox event persistence fails, the checklist submission write is rolled back atomically."
    - "Real-time SSE stream broadcasts CHECKLIST_UPDATED and CHECKLIST_STAGE_SATISFIED events to connected colliery workspaces."
    - "GenericChecklistWorkspace subscribes to the SSE stream and invalidates React Query cache on checklist events without requiring manual page reload."
  artifacts:
    - "src/core/checklist/interfaces/IChecklistRepository.ts accepts optional transaction client in upsertSubmission."
    - "src/infrastructure/persistence/repositories/PrismaChecklistRepository.ts supports ambient transaction client."
    - "src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts coordinates transactional boundary via transactionManager."
    - "src/core/checklist/components/GenericChecklistWorkspace.tsx listens to SSE events and invalidates checklist queries."
    - "tests/unit/core/checklist/TransactionalOutboxChecklist.test.ts passes 100%."
    - "tests/unit/core/checklist/ChecklistRealtimeSSE.test.ts passes 100%."
---

# Plan 4.1: Transactional Outbox & Real-Time SSE Stream (N1, N3)

<objective>
Enforce the Transactional Outbox pattern (DEC-22, DEC-17) for checklist submissions so that business state mutations and outbox domain events commit atomically inside a single database transaction. Connect colliery desk workspaces to the real-time SSE stream (`/api/workflow/realtime/stream`) so that `CHECKLIST_UPDATED` and `CHECKLIST_STAGE_SATISFIED` events trigger automatic React Query cache invalidation across distributed workspaces.

Purpose: Eliminate split-brain anomalies where submissions persist without outbox events (or vice versa), and ensure colliery officers receive real-time UI updates without manual browser reloads.
Output: Transaction-hardened checklist submission pipeline, real-time SSE client subscriber, and comprehensive unit tests.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- src/core/database/ITransactionManager.ts
- src/core/notifications/EventBus.ts
- src/core/notifications/repositories/IOutboxRepository.ts
- src/core/checklist/interfaces/IChecklistRepository.ts
- src/infrastructure/persistence/repositories/PrismaChecklistRepository.ts
- src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
- src/app/api/workflow/realtime/stream/route.ts
- src/core/checklist/components/GenericChecklistWorkspace.tsx
</context>

<tasks>

<task type="auto">
  <name>Atomic Transactional Outbox Enforcement for Checklist Submissions (N1)</name>
  <files>
    src/core/checklist/interfaces/IChecklistRepository.ts
    src/infrastructure/persistence/repositories/PrismaChecklistRepository.ts
    src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts
    tests/unit/core/checklist/TransactionalOutboxChecklist.test.ts
  </files>
  <action>
    Enforce that checklist submission upsert and outbox event publishing execute within a single atomic database transaction per DEC-22 and DEC-17.
    
    Steps:
    1. Update `IChecklistRepository.upsertSubmission`:
       - Accept optional `tx?: any` (or `TxClient`).
    2. Update `PrismaChecklistRepository`:
       - In `upsertSubmission(data, tx?)`: use `const client = (tx as any) ?? db;` for both `client.checklist_submission.update` and `client.checklist_submission.create`.
       - In `findSubmission(chkId, checkableType, checkableId, contextId, tx?)`: use `const client = (tx as any) ?? db;` so reads within the transaction observe uncommitted writes.
    3. Update `UpdateChecklistSubmissionUseCase`:
       - Inject `ITransactionManager` in constructor (with fallback resolution to DI `Container.transactionManager`).
       - Wrap submission persistence, parent submission synchronization (`rule.sync_to_parent`), and `EventBus.publish` calls (`CHECKLIST_ITEM_SUBMITTED`, `CHECKLIST_UPDATED`, `CHECKLIST_STAGE_SATISFIED`) within `this.transactionManager.runInTransaction(async (tx) => { ... })`.
       - Pass `tx` into `this.repo.upsertSubmission(..., tx)` and `EventBus.publish(..., tx)`.
       - If any step throws inside the transaction block, ensure all changes (both `checklist_submission` and `outbox_events`) are rolled back atomically.
    4. Author unit test `tests/unit/core/checklist/TransactionalOutboxChecklist.test.ts`:
       - Verify successful submission commits both `checklist_submission` and outbox events (`CHECKLIST_ITEM_SUBMITTED`, `CHECKLIST_UPDATED`) under the same `tx`.
       - Verify parent inheritance synchronization persists under the same transaction.
       - Verify simulated outbox failure triggers transaction rollback, leaving no orphaned submission rows.

    AVOID: Publishing outbox events outside the database transaction, because a server crash or database disconnection between the submission write and outbox write produces silent event loss.
    USE: `ITransactionManager.runInTransaction(async (tx) => ...)` and pass `tx` to both repository and `EventBus.publish`.
  </action>
  <verify>
    npx vitest run tests/unit/core/checklist/TransactionalOutboxChecklist.test.ts
  </verify>
  <done>
    `IChecklistRepository` supports ambient `tx`; `UpdateChecklistSubmissionUseCase` executes writes and outbox dispatches inside a single transaction; atomic rollback verified on error.
  </done>
</task>

<task type="auto">
  <name>Real-Time SSE Streaming and Cache Invalidation for Checklist Workspaces (N3)</name>
  <files>
    src/app/api/workflow/realtime/stream/route.ts
    src/core/checklist/components/GenericChecklistWorkspace.tsx
    tests/unit/core/checklist/ChecklistRealtimeSSE.test.ts
  </files>
  <action>
    Wire real-time Server-Sent Events (SSE) into the checklist workspace for immediate multi-user synchronization across colliery desks.

    Steps:
    1. Enhance `src/app/api/workflow/realtime/stream/route.ts`:
       - Ensure outbox event polling resolves entity matching on both top-level `payload.entity_id` and nested `payload.data.checkable_id` / `payload.data.entity_id`.
       - Confirm `event: CHECKLIST_UPDATED` and `event: CHECKLIST_STAGE_SATISFIED` are broadcasted with event payload and timestamp.
    2. Update `src/core/checklist/components/GenericChecklistWorkspace.tsx`:
       - Connect to `/api/workflow/realtime/stream?entityType=${checkableType}&entityId=${encodeURIComponent(checkableId)}` using native `EventSource`.
       - Register event listeners for `CHECKLIST_UPDATED`, `CHECKLIST_STAGE_SATISFIED`, and `WORKFLOW_UPDATED`.
       - On event reception, trigger `queryClient.invalidateQueries({ queryKey: ['checklist', moduleCode, checkableType, checkableId] })` to refresh the checklist state and stage progress without a full page reload.
       - Clean up the connection on component unmount (`eventSource.close()`).
    3. Author unit test `tests/unit/core/checklist/ChecklistRealtimeSSE.test.ts`:
       - Verify that `CHECKLIST_UPDATED` and `CHECKLIST_STAGE_SATISFIED` events trigger cache invalidation for the target workspace query key.
       - Verify connection cleanup closes the `EventSource` instance.

    AVOID: Polling `/api/checklists/status` on short intervals in client components, which saturates database connections.
    USE: Server-Sent Events via `/api/workflow/realtime/stream` with targeted React Query key invalidation.
  </action>
  <verify>
    npx vitest run tests/unit/core/checklist/ChecklistRealtimeSSE.test.ts
  </verify>
  <done>
    SSE stream correctly broadcasts checklist events; `GenericChecklistWorkspace` invalidates queries in real time; unit tests pass.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] Checklist submissions and outbox records persist atomically within `runInTransaction`.
- [ ] An error during event publishing triggers rollback of the submission upsert.
- [ ] `GenericChecklistWorkspace` invalidates React Query cache on `CHECKLIST_UPDATED` and `CHECKLIST_STAGE_SATISFIED`.
- [ ] All unit tests in `tests/unit/core/checklist/TransactionalOutboxChecklist.test.ts` and `tests/unit/core/checklist/ChecklistRealtimeSSE.test.ts` pass.
- [ ] TypeScript check clean: `npx tsc --noEmit`.
</verification>

<success_criteria>
- [ ] 2 tasks completed and verified with executable commands.
- [ ] Must-haves confirmed.
- [ ] Zero TypeScript errors.
</success_criteria>

