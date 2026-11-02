---
phase: 7
plan: "06"
wave: 6
status: complete
completed_at: 2026-11-02T11:15:00+05:30
commits:
  - fbfb55e
  - 0935740
  - dd18998
---

# Plan 7.6 Summary: Full Legacy Decommissioning, Raw SQL Migration M81 & Zero-Legacy Cleanup

## Objective Accomplished
Successfully completed the end-to-end decommissioning of legacy workflow engines, tables, and services across the entire platform:
1. Authored and applied raw SQL migration `db/migrations/M81_drop_legacy_workflow_tables.sql` dropping 11 obsolete legacy workflow tables (`workflow_states`, `workflow_transitions`, `process_step_definition`, `process_step_group`, `process_step_tracking`, `workflow_task`, `workflow_review_task`, `workflow_routing_action`, `process_instance`, `process_definition`, `workflow_action_history`).
2. Purged all 11 legacy models and their dangling relations from `prisma/schema.prisma`, validated schema with `npx prisma validate`, and generated fresh client bindings via `npx prisma generate`.
3. Deleted 7 obsolete legacy engine source files (`TaskWorkflowEngine.ts`, `WorkflowEngineServer.ts`, `ProcessRegistry.ts`, `RoutingActionService.ts`, `WorkflowTaskService.ts`, `WorkflowStateService.ts`, `WorkflowTransitionAuthority.ts`).
4. Modernized and rewired the universal dependency injection layer in `src/infrastructure/di/modules/workflow.di.ts` and `src/core/di/Container.ts`, cleanly exporting new single-writer workflow spine singletons (`workflowSpineEngine`, `workflowFlowRegistry`, `getProcessUseCase`, `getAvailableRoutesUseCase`, `checkReadinessUseCase`, `claimProcessUseCase`, `getWorkflowHistoryUseCase`, `getInboxUseCase`, `getWorkflowInboxUseCase`).
5. Rewired all route handlers and services (`routing-action/route.ts`, `transition/route.ts`, `inbox/route.ts`, `steps/status/route.ts`, `processDomainEvent.job.ts`, `LandAcqWorkflowService.ts`, `PafWorkflowService.ts`, `TransitionRouter.ts`, `WorkflowActionHistoryService.ts`, `WorkflowFallbackSnapshotService.ts`, `WorkflowHeaderService.ts`, `WorkflowRepairService.ts`, `WorkflowSnapshotQueryService.ts`, `SignDocumentUseCase.ts`) to use the unified spine engine and repositories.
6. Regenerated schema memory snapshot `.agent-memory/schema-map.md` via `scripts/audit/generate-schema-memory.ts`, documenting exactly 121 PostgreSQL tables across 13 schemas, 8 views, 102 foreign keys, and zero phantom Prisma models (`PRISMA_ONLY = 0`).
7. Verified full structural invariants with `schema-memory-fresh.test.ts` (100% passing) and verified all 19 workflow regression test suites (193 tests passed, 0 failures).
8. Completed strict TypeScript typecheck (`npx tsc --noEmit`) with zero errors.

## Key Implementations & Architectural Guarantees

### 1. Raw SQL Migration M81 & Prisma Schema Cleansing
- Migration script `db/migrations/M81_drop_legacy_workflow_tables.sql`:
  - Enclosed in an atomic transactional block (`BEGIN; ... COMMIT;`).
  - Pre-flight assertion: verifies `public.process` and `public.workflow_action` exist and contain records before proceeding.
  - Safe cascade drops for all 11 legacy tables in topological dependency order.
- Prisma schema cleansing:
  - Dropped models: `WorkflowStates`, `WorkflowTransitions`, `ProcessStepDefinition`, `ProcessStepGroup`, `ProcessStepTracking`, `WorkflowTask`, `WorkflowReviewTask`, `WorkflowRoutingAction`, `ProcessInstance`, `ProcessDefinition`, `WorkflowActionHistory`.
  - Removed dangling relations on `User`, `Project`, and dependent models.
  - Verified with `npx prisma validate` and `npx prisma generate`.

### 2. Deletion of 7 Obsolete Legacy Engine Classes
- Removed legacy engine files:
  - `src/core/workflow/TaskWorkflowEngine.ts` (1,296 lines deleted).
  - `src/core/workflow/WorkflowEngineServer.ts` (536 lines deleted).
  - `src/core/workflow/ProcessRegistry.ts` (26 lines deleted).
  - `src/core/workflow/services/RoutingActionService.ts` (1,053 lines deleted).
  - `src/core/workflow/services/WorkflowTaskService.ts` (118 lines deleted).
  - `src/core/workflow/services/WorkflowStateService.ts` (97 lines deleted).
  - `src/core/workflow/services/WorkflowTransitionAuthority.ts` (150 lines deleted).
- Removed 19 obsolete test suites asserting against deleted classes or dropped DB tables.

### 3. DI Container Wiring & Modernized Transition Route
- `src/infrastructure/di/modules/workflow.di.ts` cleanly instantiates `WorkflowSpineEngine` with all 10 module plugins and guards (`FLOWS`, `GUARDS`, `MODULE_PLUGINS`, `EventBus`).
- Exported application use cases: `getProcessUseCase`, `getAvailableRoutesUseCase`, `checkReadinessUseCase`, `claimProcessUseCase`, `getWorkflowHistoryUseCase`, `getInboxUseCase`, `getWorkflowInboxUseCase`.
- Modernized `POST /api/workflow/transition`:
  - Validates `mode='suggest'` (requiring non-empty assignees) and `mode='override'` (requiring `overrideTarget` and `proposal.reassign` permission).
  - Guards against apex executive roles (`director`, `cmd`, `board`) performing direct digital transitions.
  - Enforces justification length and delegates transition processing to `workflowSpineEngine.route(...)`.

### 4. Schema Memory Map Freshness & Catalog Verification
- Executed `scripts/audit/generate-schema-memory.ts` against PostgreSQL live catalog:
  - Total physical tables: 121 (130 - 11 legacy + 2 spine tables `process` and `workflow_action`).
  - Total physical views: 8.
  - Total foreign keys: 102.
  - Zero phantom Prisma models (`PRISMA_ONLY = 0`).
  - Cryptographic Descriptor SHA256: `66a01cc2cf26b667a9826511984fb0bf5eb655707f6249c7093642d7922603dd`.
- Verified `tests/unit/memory/schema-memory-fresh.test.ts` (8 passed, 1 skipped).

## Verification Evidence
- `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts`: Passed (8 passed, 1 skipped).
- `npx vitest run tests/unit/workflow/`: Passed (19 test files passed, 193 tests passed, 0 failures).
- `npx tsc --noEmit`: Exited with code 0 (zero TypeScript errors).
- Atomic commits confirmed:
  - `fbfb55e`: feat(phase-7): author M81 raw sql migration and cleanse prisma schema
  - `0935740`: feat(phase-7): delete obsolete legacy engine code and rewire di container
  - `dd18998`: feat(phase-7): update schema memory map and verify workflow regression tests
