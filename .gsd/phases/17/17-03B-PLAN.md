---
phase: 17
plan: 03B
wave: 4
depends_on:
  - "17-03"
files_modified:
  - src/core/workflow/resolvers/RoutingResolverRegistry.ts
  - src/core/workflow/services/WorkflowReactionService.ts
  - src/core/workflow/services/ChecklistTaskSpawnerService.ts
  - src/core/workflow/services/ProcessInstanceService.ts
  - src/core/workflow/services/WorkflowActionHistoryService.ts
  - src/core/workflow/index.ts
  - src/core/config/workflow-stages.ts
  - tests/unit/application/use-cases/AcquisitionModesDeepReview.test.ts
  - tests/unit/core/workflow/MilestoneFlow.test.ts
  - tests/unit/workflow/milestone-claim-validation.test.ts
  - tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts
  - tests/unit/core/jobs/processDomainEvent.test.ts
  - tests/unit/workflow/transition-modes.test.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "Zero-caller dead workflow services (RoutingResolverRegistry.ts, WorkflowReactionService.ts, ChecklistTaskSpawnerService.ts, ProcessInstanceService.ts, WorkflowActionHistoryService.ts) are removed cleanly along with their barrel re-exports in src/core/workflow/index.ts."
    - "All 6 unit test files referencing removed dead workflow services have their stale mocks/imports updated cleanly without relaxing test assertions."
    - "Unused *_PHASE constants verified with 0 external callers (DRAFTING_PHASE, PREPARATION_PHASE, INITIATION_PHASE, SUBMITTED_PHASE, CROSS_COLLIERY_VERIFICATION_PHASE) are removed from src/core/config/workflow-stages.ts."
    - "Active Phase 16/18/live config & runtime symbols (POOLING, THRESHOLD_MET in workflow-stages.ts, STEP_GROUPS_CONFIG, WORKFLOW_STATE_TO_DOC_PHASE, PrismaWorkflowTaskRepository, StepTrackingService, EntityPrerequisiteRegistry) remain 100% intact."
  artifacts:
    - "src/core/workflow/index.ts cleaned of ProcessInstanceService and WorkflowActionHistoryService exports while retaining StepTrackingService"
    - "src/core/config/workflow-stages.ts cleaned of 5 zero-caller *_PHASE constants while preserving POOLING and THRESHOLD_MET"
    - "Updated 6 unit test suites free of dead-service mock imports"
  key_links:
    - "tsc --noEmit confirms zero dangling imports after deleting RoutingResolverRegistry, WorkflowReactionService, ChecklistTaskSpawnerService, ProcessInstanceService, WorkflowActionHistoryService, and *_PHASE aliases"
    - "StepTrackingService remains exported from src/core/workflow/index.ts and used by /api/workflow/steps/*"
---

# Plan 17.03B: Safe Zero-Caller Workflow Core Dead-Code & Phase-Alias Cleanup

## Objective
Remove verified zero-caller legacy workflow artifacts (`RoutingResolverRegistry.ts`, `WorkflowReactionService.ts`, `ChecklistTaskSpawnerService.ts`, `ProcessInstanceService.ts`, `WorkflowActionHistoryService.ts`), clean their barrel re-exports (`src/core/workflow/index.ts`) and 6 stale test mock/import sites, and strip the 5 zero-external-caller `*_PHASE` constants from `src/core/config/workflow-stages.ts`.

Purpose: Reduce workflow surface entropy cleanly without disturbing any active Phase 16, Phase 18, checklist, or step-tracking dependency.
Output: 5 dead core workflow files removed, `src/core/workflow/index.ts` & `src/core/config/workflow-stages.ts` trimmed cleanly, and 6 unit tests updated & verified green.

## Context
- `.gsd/SPEC.md`
- Verified call-graph analysis confirming zero production callers for `RoutingResolverRegistry.ts`, `WorkflowReactionService.ts`, `ChecklistTaskSpawnerService.ts`, `ProcessInstanceService.ts`, `WorkflowActionHistoryService.ts`, and `DRAFTING_PHASE`/`PREPARATION_PHASE`/`INITIATION_PHASE`/`SUBMITTED_PHASE`/`CROSS_COLLIERY_VERIFICATION_PHASE` (noting `PrismaAcqProposalRepository.ts` uses `DRAFTING_PHASES` from `module-codes.config.ts`, not `DRAFTING_PHASE`).
- Explicit preservation mandate: **DO NOT DELETE** `POOLING`/`THRESHOLD_MET` (`workflow-stages.ts`), `STEP_GROUPS_CONFIG`, `WORKFLOW_STATE_TO_DOC_PHASE`, `PrismaWorkflowTaskRepository`, `StepTrackingService`, or `EntityPrerequisiteRegistry`.

## Tasks

<task type="auto">
  <name>Delete RoutingResolverRegistry.ts & WorkflowReactionService.ts, trim 5 unused *_PHASE aliases, and clean 3 test mocks</name>
  <files>src/core/workflow/resolvers/RoutingResolverRegistry.ts, src/core/workflow/services/WorkflowReactionService.ts, src/core/config/workflow-stages.ts, tests/unit/application/use-cases/AcquisitionModesDeepReview.test.ts, tests/unit/core/workflow/MilestoneFlow.test.ts, tests/unit/workflow/milestone-claim-validation.test.ts</files>
  <action>
    1. Delete verified zero-caller files:
       - `src/core/workflow/resolvers/RoutingResolverRegistry.ts`
       - `src/core/workflow/services/WorkflowReactionService.ts`
    2. Update `src/core/config/workflow-stages.ts`:
       - Remove the 5 zero-external-caller `*_PHASE` aliases (`DRAFTING_PHASE`, `PREPARATION_PHASE`, `INITIATION_PHASE`, `SUBMITTED_PHASE`, `CROSS_COLLIERY_VERIFICATION_PHASE`) from `WorkflowStage`, `WORKFLOW_STAGE`, `PRIOR_PURCHASE_CUTOFF_STAGES`, `DRAFTING_STATES`, and `isDraftingStage` (keeping `DRAFTING`, `PREPARATION`, `INITIATION`, `SUBMITTED`, `CROSS_COLLIERY_VERIFICATION` intact).
       - **EXPLICITLY PRESERVE**: `WORKFLOW_STAGE.POOLING` & `WORKFLOW_STAGE.THRESHOLD_MET` (until Phase 16.04/M107 migration cleanup completes). Also do NOT touch `STEP_GROUPS_CONFIG`, `WORKFLOW_STATE_TO_DOC_PHASE`, `PrismaWorkflowTaskRepository`, `StepTrackingService`, or `EntityPrerequisiteRegistry`.
    3. Remove obsolete `vi.mock('@/core/workflow/services/WorkflowReactionService', ...)` blocks from:
       - `tests/unit/application/use-cases/AcquisitionModesDeepReview.test.ts` (lines 44-51)
       - `tests/unit/core/workflow/MilestoneFlow.test.ts` (lines 49-54; preserve all active `ManualMilestoneService` tests)
       - `tests/unit/workflow/milestone-claim-validation.test.ts` (lines 50-54)

    AVOID: Deleting `POOLING`/`THRESHOLD_MET`, `STEP_GROUPS_CONFIG`, `WORKFLOW_STATE_TO_DOC_PHASE`, `PrismaWorkflowTaskRepository`, `StepTrackingService`, or `EntityPrerequisiteRegistry`, or removing active `ProposalMilestoneProgressionService`/`ManualMilestoneService`/`EventBus` mocks.
  </action>
  <verify>npx vitest run tests/unit/application/use-cases/AcquisitionModesDeepReview.test.ts tests/unit/core/workflow/MilestoneFlow.test.ts tests/unit/workflow/milestone-claim-validation.test.ts tests/unit/workflow/flows.test.ts && npx tsc --noEmit</verify>
  <done>`RoutingResolverRegistry.ts` and `WorkflowReactionService.ts` are deleted, the 5 unused `*_PHASE` constants are removed from `workflow-stages.ts` (with `POOLING`/`THRESHOLD_MET` preserved), all 3 test files pass without `WorkflowReactionService` mocks, and `npx tsc --noEmit` exits 0.</done>
</task>

<task type="auto">
  <name>Delete ChecklistTaskSpawnerService.ts and remove stale mock from ChecklistAuditAndIntegrity.test.ts</name>
  <files>src/core/workflow/services/ChecklistTaskSpawnerService.ts, tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts</files>
  <action>
    1. Delete verified zero-caller file `src/core/workflow/services/ChecklistTaskSpawnerService.ts`.
    2. In `tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts` (lines 42-46): remove stale `vi.mock('@/core/workflow/services/ChecklistTaskSpawnerService', ...)` without modifying any checklist integrity assertions.

    AVOID: Modifying active checklist service mocks (`ChecklistAuditAndIntegrity`, `WorkflowTransitionAuthority`, `EdxOutcomeGuard`, `WorkflowReturnInvalidationService`).
  </action>
  <verify>npx vitest run tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts && npx tsc --noEmit</verify>
  <done>`ChecklistTaskSpawnerService.ts` is deleted, `ChecklistAuditAndIntegrity.test.ts` passes cleanly, and `npx tsc --noEmit` exits 0.</done>
</task>

<task type="auto">
  <name>Delete ProcessInstanceService.ts & WorkflowActionHistoryService.ts, clean core/workflow/index.ts barrel, and update 2 test files</name>
  <files>src/core/workflow/services/ProcessInstanceService.ts, src/core/workflow/services/WorkflowActionHistoryService.ts, src/core/workflow/index.ts, tests/unit/core/jobs/processDomainEvent.test.ts, tests/unit/workflow/transition-modes.test.ts</files>
  <action>
    1. Delete verified zero-caller files:
       - `src/core/workflow/services/ProcessInstanceService.ts`
       - `src/core/workflow/services/WorkflowActionHistoryService.ts`
    2. Update `src/core/workflow/index.ts`:
       - Remove exports referencing `ProcessInstanceService` (lines 11-12) and `WorkflowActionHistoryService` (line 18), preserving `StepTrackingService` and all remaining active workflow exports intact.
    3. Clean the 2 remaining test references:
       - `tests/unit/core/jobs/processDomainEvent.test.ts` (lines 16-20): remove stale `vi.mock('@/core/workflow/services/ProcessInstanceService', ...)`.
       - `tests/unit/workflow/transition-modes.test.ts` (line 8): remove unused `import { workflowActionHistoryService } from '@/core/workflow/services/WorkflowActionHistoryService'`.

    AVOID: Removing `StepTrackingService` from `src/core/workflow/index.ts` or altering any `workflow.di` mock in `processDomainEvent.test.ts` or transition assertions in `transition-modes.test.ts`.
  </action>
  <verify>npx vitest run tests/unit/core/jobs/processDomainEvent.test.ts tests/unit/workflow/transition-modes.test.ts tests/unit/workflow/flows.test.ts tests/unit/config/module-codes.test.ts && npx tsc --noEmit</verify>
  <done>`ProcessInstanceService.ts` and `WorkflowActionHistoryService.ts` are deleted, `src/core/workflow/index.ts` retains `StepTrackingService` cleanly, both tests pass, and `npx tsc --noEmit` exits 0.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `npx tsc --noEmit` passes with zero errors
- [ ] `npx vitest run tests/unit/application/use-cases/AcquisitionModesDeepReview.test.ts tests/unit/core/workflow/MilestoneFlow.test.ts tests/unit/workflow/milestone-claim-validation.test.ts tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts tests/unit/core/jobs/processDomainEvent.test.ts tests/unit/workflow/transition-modes.test.ts tests/unit/workflow/flows.test.ts tests/unit/config/module-codes.test.ts` passes
- [ ] `POOLING`, `THRESHOLD_MET`, `STEP_GROUPS_CONFIG`, `WORKFLOW_STATE_TO_DOC_PHASE`, `PrismaWorkflowTaskRepository`, `StepTrackingService`, and `EntityPrerequisiteRegistry` remain intact
- [ ] Deleted files: `RoutingResolverRegistry.ts`, `WorkflowReactionService.ts`, `ChecklistTaskSpawnerService.ts`, `ProcessInstanceService.ts`, `WorkflowActionHistoryService.ts`
</verification>

<success_criteria>
- [ ] All 3 tasks verified
- [ ] Zero broken imports or failing unit tests after safe dead-code removal
</success_criteria>
