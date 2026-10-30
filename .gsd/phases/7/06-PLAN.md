---
phase: 7
plan: "06"
wave: 6
depends_on:
  - "05"
files_modified:
  - db/migrations/M81_drop_legacy_workflow_tables.sql
  - prisma/schema.prisma
  - src/core/workflow/TaskWorkflowEngine.ts
  - src/core/workflow/WorkflowEngineServer.ts
  - src/core/workflow/ProcessRegistry.ts
  - src/core/workflow/services/RoutingActionService.ts
  - src/core/workflow/services/WorkflowTaskService.ts
  - src/core/workflow/services/WorkflowStateService.ts
  - src/core/workflow/services/WorkflowTransitionAuthority.ts
  - src/infrastructure/di/Container.ts
  - src/infrastructure/di/modules/workflow.di.ts
  - .agent-memory/schema-map.md
  - tests/unit/memory/schema-memory-fresh.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Raw SQL migration M81_drop_legacy_workflow_tables.sql safely drops all 11 legacy workflow tables."
    - "prisma/schema.prisma is completely purged of phantom legacy workflow models."
    - "Obsolete legacy engine code (TaskWorkflowEngine, WorkflowEngineServer, old routing services) is completely deleted."
    - "Container.ts and workflow.di.ts are cleaned and cleanly export the new spine engine and use cases."
    - "Schema memory snapshot is regenerated and passes freshness test with zero phantom tables."
    - "Full TypeScript compilation (npx tsc --noEmit) succeeds with zero errors."
  artifacts:
    - "db/migrations/M81_drop_legacy_workflow_tables.sql contains reviewed DROP TABLE statements."
    - ".agent-memory/schema-map.md is regenerated reflecting the cleaned catalog topology."
    - "tests/unit/memory/schema-memory-fresh.test.ts passes 100%."
---

# Plan 7.6: Full Legacy Decommissioning, Raw SQL Migration M81 & Zero-Legacy Cleanup

<objective>
Execute the complete legacy decommissioning: author Raw SQL migration `M81_drop_legacy_workflow_tables.sql` dropping obsolete legacy workflow tables (`workflow_states`, `workflow_transitions`, `process_step_definition`, `workflow_task`, `workflow_review_task`, etc.), delete legacy engine source files (`TaskWorkflowEngine.ts`, `WorkflowEngineServer.ts`, obsolete routing services), clean dependency injection in `Container.ts`, regenerate `.agent-memory/schema-map.md`, and prove system stability via full TypeScript compilation and golden walk verification.

Purpose: Achieve 100% clean-architecture state with zero legacy baggage, zero phantom models, and an unambiguous single source of truth.
Output: Migration M81, deleted obsolete files, updated DI container, regenerated schema memory, and passing verification suites.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/phases/7/01-PLAN.md
- .gsd/phases/7/02-PLAN.md
- .gsd/phases/7/05-PLAN.md
- .agent-memory/schema-map.md
- .agent-memory/decisions.md (DEC-1, DEC-40)
- src/infrastructure/di/Container.ts
</context>

<tasks>

<task type="auto">
  <name>Author Raw SQL Migration M81_drop_legacy_workflow_tables.sql & Cleanse Prisma Schema</name>
  <files>
    db/migrations/M81_drop_legacy_workflow_tables.sql
    prisma/schema.prisma
  </files>
  <action>
    Author the legacy table drop migration and align Prisma schema:
    1. Author `db/migrations/M81_drop_legacy_workflow_tables.sql`:
       - Wrap in transactional block (`BEGIN; ... COMMIT;`).
       - Add pre-flight verification: check that `public.process` and `public.workflow_action` exist and are populated.
       - Drop obsolete workflow tables in safe dependency order using `DROP TABLE IF EXISTS ... CASCADE`:
         - `public.workflow_routing_action`
         - `public.workflow_review_task`
         - `public.workflow_task`
         - `public.workflow_transitions`
         - `public.workflow_states`
         - `public.process_step_tracking`
         - `public.process_step_definition`
         - `public.process_step_group`
         - `public.process_instance`
         - `public.process_definition`
         - `public.workflow_action_history`
    2. Cleanse `prisma/schema.prisma`:
       - Remove model definitions for dropped tables: `WorkflowStates`, `WorkflowTransitions`, `ProcessStepDefinition`, `ProcessStepGroup`, `ProcessStepTracking`, `WorkflowTask`, `WorkflowReviewTask`, `WorkflowRoutingAction`, `ProcessInstance`, `ProcessDefinition`, `WorkflowActionHistory`.
       - Remove dangling relation fields on `User`, `Project`, and other parent models.
       - Run `npx prisma validate` to confirm zero relation or model compilation errors.
       - Run `npx prisma generate` to rebuild Prisma client types.

    AVOID: Running `prisma migrate dev` (forbidden by DEC-1).
    USE: Reviewed manual SQL in `db/migrations/` and `prisma generate`.
  </action>
  <verify>
    npx prisma validate
  </verify>
  <done>
    `M81_drop_legacy_workflow_tables.sql` authored with safe pre-flights; `prisma/schema.prisma` validated with zero phantom models.
  </done>
</task>

<task type="auto">
  <name>Delete Obsolete Legacy Engine Code and Cleanse DI Container Wiring</name>
  <files>
    src/core/workflow/TaskWorkflowEngine.ts
    src/core/workflow/WorkflowEngineServer.ts
    src/core/workflow/ProcessRegistry.ts
    src/core/workflow/services/RoutingActionService.ts
    src/core/workflow/services/WorkflowTaskService.ts
    src/core/workflow/services/WorkflowStateService.ts
    src/core/workflow/services/WorkflowTransitionAuthority.ts
    src/infrastructure/di/Container.ts
    src/infrastructure/di/modules/workflow.di.ts
  </files>
  <action>
    Purge obsolete legacy code and re-wire dependency injection:
    1. Safely remove obsolete legacy files:
       - `src/core/workflow/TaskWorkflowEngine.ts`
       - `src/core/workflow/WorkflowEngineServer.ts`
       - `src/core/workflow/ProcessRegistry.ts`
       - `src/core/workflow/services/RoutingActionService.ts`
       - `src/core/workflow/services/WorkflowTaskService.ts`
       - `src/core/workflow/services/WorkflowStateService.ts`
       - `src/core/workflow/services/WorkflowTransitionAuthority.ts`
    2. In `src/infrastructure/di/modules/workflow.di.ts` and `src/infrastructure/di/Container.ts`:
       - Deregister removed legacy engine services.
       - Register new spine singletons: `workflowSpineEngine`, `workflowFlowRegistry`, and application use cases (`getProcessUseCase`, `getAvailableRoutesUseCase`, `checkReadinessUseCase`, `claimProcessUseCase`, `getWorkflowHistoryUseCase`).
    3. Update any lingering imports across `src/` to reference new spine services in `@/core/workflow/spine`.

    AVOID: Leaving zombie imports pointing to deleted legacy engine files.
    USE: Clean search and replace with strict TypeScript compiler validation.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Legacy engine files deleted; DI container updated; TypeScript compiles with zero broken references.
  </done>
</task>

<task type="auto">
  <name>Execute End-to-End Regression Validation & Schema Memory Freshness</name>
  <files>
    .agent-memory/schema-map.md
    tests/unit/memory/schema-memory-fresh.test.ts
  </files>
  <action>
    Regenerate schema memory and verify full system stability:
    1. Regenerate schema memory snapshot:
       - Run `npx tsx scripts/audit/generate-schema-memory.ts` to inspect current PostgreSQL catalogs and rewrite `.agent-memory/schema-map.md`.
    2. Run schema memory freshness test:
       - Run `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts`.
       - Verify zero phantom tables (`PRISMA_ONLY = 0`) and 100% FK name identity compliance.
    3. Run full workflow test suite:
       - Run `npx vitest run tests/unit/workflow/`.
    4. Run golden walks regression test across all 10 modules:
       - Execute `npx tsx scripts/walks/m2-walk.ts --mode=all` (or equivalent multi-module test runner).
       - Verify seamless transitions across CBA, RFCTLARR, Direct Purchase, and secondary entitlement modules without runtime errors.
    5. Final compile check:
       - Run `npx tsc --noEmit` to ensure total project TypeScript hygiene.

    AVOID: Bypassing the schema memory generation script.
    USE: Authoritative memory regeneration workflow specified in AGENTS.md.
  </action>
  <verify>
    npx vitest run tests/unit/memory/schema-memory-fresh.test.ts && npx tsc --noEmit
  </verify>
  <done>
    Schema memory snapshot 100% fresh; all unit and integration tests pass; TypeScript compiles with zero errors.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `M81_drop_legacy_workflow_tables.sql` authored with safe pre-flights.
- [ ] Legacy engine files completely deleted from repository.
- [ ] `Container.ts` cleanly exports new workflow spine singletons.
- [ ] `.agent-memory/schema-map.md` regenerated with zero phantom tables (`PRISMA_ONLY = 0`).
- [ ] `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts` passes 100%.
- [ ] `npx tsc --noEmit` completes with zero errors.
</verification>

<success_criteria>
- [ ] All 3 tasks verified passing.
- [ ] Zero legacy workflow code or tables remaining in codebase.
- [ ] Schema memory snapshot verified fresh and cryptographically compliant.
</success_criteria>
