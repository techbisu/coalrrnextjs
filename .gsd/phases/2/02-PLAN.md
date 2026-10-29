---
phase: 2
plan: 2
wave: 2
gap_closure: false
depends_on:
  - "01"
files_modified:
  - src/core/workflow/guards/ChecklistFullySatisfiedGuard.ts
  - src/core/workflow/TaskWorkflowEngine.ts
  - src/core/jobs/handlers/processDomainEvent.job.ts
  - tests/unit/workflow/ChecklistFullySatisfiedGuard.test.ts
  - tests/unit/workflow/TaskWorkflowEngineGating.test.ts
  - tests/unit/workflow/PolymorphicChecklistBridge.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "ChecklistFullySatisfiedGuard fails-closed when mandatory checklist items in the active stage are not satisfied."
    - "Backward and return transitions are explicitly exempt from checklist forward gating."
    - "TaskWorkflowEngine.transitionPhase() evaluates ChecklistFullySatisfiedGuard before advancing workflow state."
    - "CHECKLIST_STAGE_SATISFIED event triggers polymorphic task completion across any module without LandAcqWorkflowService coupling."
  artifacts:
    - "src/core/workflow/guards/ChecklistFullySatisfiedGuard.ts exists and implements checkPhaseChecklistRequirement"
    - "src/core/workflow/TaskWorkflowEngine.ts invokes checklistFullySatisfiedGuard inside transitionPhase()"
    - "src/core/workflow/TaskWorkflowEngine.ts implements completeChecklistTask()"
    - "tests/unit/workflow/ChecklistFullySatisfiedGuard.test.ts verifies forward blocking and backward exemption"
    - "tests/unit/workflow/PolymorphicChecklistBridge.test.ts verifies cross-module checklist completion"
  key_links:
    - "TaskWorkflowEngine.transitionPhase calls checklistFullySatisfiedGuard.checkPhaseChecklistRequirement"
    - "processDomainEvent.job.ts calls taskWorkflowEngine.completeChecklistTask on CHECKLIST_STAGE_SATISFIED"
---

# Plan 2.2: Workflow FSM Gating & Polymorphic Task Bridge

<objective>
Implement `ChecklistFullySatisfiedGuard` to prevent workflow phase transitions when mandatory checklist items are unsatisfied, wire this statutory guard into `TaskWorkflowEngine.transitionPhase()`, and decouple checklist workflow synchronization from proposal-specific services by implementing a polymorphic `completeChecklistTask()` method on `TaskWorkflowEngine` triggered by `CHECKLIST_STAGE_SATISFIED` events.

Purpose: Enforces statutory compliance gating in the core workflow FSM (K5) and enables universal checklist task auto-completion across all COALRR modules (K3).
Output: Stateless workflow guard, FSM gating integration, polymorphic task completion bridge, and unit test suites.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- AGENTS.md
- src/core/workflow/guards/EdxOutcomeGuard.ts
- src/core/workflow/TaskWorkflowEngine.ts
- src/core/jobs/handlers/processDomainEvent.job.ts
- src/modules/land-acquisition/services/LandAcqWorkflowService.ts
- src/core/checklist/usecases/GetChecklistStatusUseCase.ts
</context>

<tasks>

<task type="auto">
  <name>Implement ChecklistFullySatisfiedGuard with return-phase exemptions</name>
  <files>
    src/core/workflow/guards/ChecklistFullySatisfiedGuard.ts
    tests/unit/workflow/ChecklistFullySatisfiedGuard.test.ts
  </files>
  <action>
    Create the statutory checklist gating guard:
    1. Create `src/core/workflow/guards/ChecklistFullySatisfiedGuard.ts`:
       - Class `ChecklistFullySatisfiedGuard` with method:
         `async checkPhaseChecklistRequirement(entityType: string, entityId: string, currentPhase: string, targetPhase?: string): Promise<Result<boolean>>`
       - Test/dev bypass: If `process.env.CHECKLIST_BYPASS_GUARDS === 'true'`, return `Ok(true)`.
       - Exemption check: If `targetPhase` indicates a return, rollback, or rejection (e.g. `targetPhase.toLowerCase().includes('return')`, `'recall'`, `'reject'`), return `Ok(true)` because backward movements must never be blocked by incomplete forward checklist requirements.
       - Forward validation:
         - Resolve module code from `entityType` using `normalizeCheckableEntityType` from `@/core/config/module-codes.config`.
         - Lazy-load or inject `getChecklistStatusUseCase` from `@/infrastructure/di/Container`.
         - Execute `getChecklistStatusUseCase.execute({ moduleCode, checkableType: entityType, checkableId: entityId })`.
         - If execution fails, return `Fail('Checklist status evaluation failed: ' + result.error)`.
         - Inspect the active stage items (or check `status.isCurrentStageComplete` / filter items where `item.isMandatory && !item.isSatisfied` in the current stage).
         - If any mandatory item in the active stage is unsatisfied:
           - Extract missing item labels/titles: `const missing = items.filter(i => i.isMandatory && !i.isSatisfied).map(i => i.label || i.chkCode)`.
           - Return `Fail('Cannot transition to "${targetPhase}": mandatory checklist items in stage "${currentPhase}" are not satisfied: ${missing.join(", ")}')`.
         - If all mandatory items in the current stage are satisfied: return `Ok(true)`.
       - Export singleton: `export const checklistFullySatisfiedGuard = new ChecklistFullySatisfiedGuard()`.
    2. Author `tests/unit/workflow/ChecklistFullySatisfiedGuard.test.ts`:
       - Test forward transition blocked when mandatory item is pending.
       - Test forward transition succeeds when all mandatory items are satisfied.
       - Test return transition succeeds even when mandatory items are pending.
       - Test bypass flag (`CHECKLIST_BYPASS_GUARDS === 'true'`).

    AVOID: Blocking return/rejection actions due to unsatisfied checklist items.
    USE: Fail-closed forward evaluation with explicit backward exemption.
  </action>
  <verify>npx vitest run tests/unit/workflow/ChecklistFullySatisfiedGuard.test.ts && npx tsc --noEmit</verify>
  <done>ChecklistFullySatisfiedGuard is implemented, unit tested, and successfully distinguishes forward blocks from return exemptions.</done>
</task>

<task type="auto">
  <name>Wire ChecklistFullySatisfiedGuard into TaskWorkflowEngine.transitionPhase()</name>
  <files>
    src/core/workflow/TaskWorkflowEngine.ts
    tests/unit/workflow/TaskWorkflowEngineGating.test.ts
  </files>
  <action>
    Integrate checklist gating directly into the FSM state advance pipeline:
    1. In `src/core/workflow/TaskWorkflowEngine.ts`:
       - Import `checklistFullySatisfiedGuard` from `@/core/workflow/guards/ChecklistFullySatisfiedGuard`.
       - In `transitionPhase(payload, resolvedFacts)`:
         - Locate the guard evaluation block (immediately following `edxOutcomeGuard.checkPhaseEdxRequirement` around line 640):
         - Add:
           ```ts
           const checklistCheck = await checklistFullySatisfiedGuard.checkPhaseChecklistRequirement(
             instance.entity_type,
             instance.entity_id,
             instance.current_phase,
             payload.targetPhase
           )
           if (!checklistCheck.isSuccess) {
             return Fail(`Cannot advance: ${checklistCheck.error}`)
           }
           ```
    2. Author `tests/unit/workflow/TaskWorkflowEngineGating.test.ts`:
       - Assert that `transitionPhase()` aborts before updating `process_instance.current_phase` or spawning new tasks when checklist is unsatisfied.
       - Assert that `transitionPhase()` advances cleanly when checklist is satisfied.

    AVOID: Checking checklist satisfaction after phase mutation or after task spawning.
    USE: Atomic pre-transition guard execution alongside EDX outcome check.
  </action>
  <verify>npx vitest run tests/unit/workflow/TaskWorkflowEngineGating.test.ts && npx tsc --noEmit</verify>
  <done>TaskWorkflowEngine.transitionPhase() strictly verifies checklist satisfaction before any database state modification.</done>
</task>

<task type="auto">
  <name>Implement polymorphic completeChecklistTask and wire to CHECKLIST_STAGE_SATISFIED reaction</name>
  <files>
    src/core/workflow/TaskWorkflowEngine.ts
    src/core/jobs/handlers/processDomainEvent.job.ts
    tests/unit/workflow/PolymorphicChecklistBridge.test.ts
  </files>
  <action>
    Decouple checklist workflow completion from proposal-specific code and enable multi-module completion:
    1. In `src/core/workflow/TaskWorkflowEngine.ts`:
       - Implement method:
         ```ts
         async completeChecklistTask(params: {
           entityType: string
           entityId: string
           stageCode: string
           completedBy: number | string
         }): Promise<Result<{ completed: boolean; taskId?: string }>>
         ```
       - Implementation steps:
         1. Query active `process_instance` by `entity_type: params.entityType`, `entity_id: params.entityId`, `status: 'ACTIVE'`.
            If not found, return `Ok({ completed: false })`.
         2. Query step definitions for group `[instance.current_phase, params.stageCode]` where `task_type = 'CHECKLIST'`.
         3. Extract candidate `checklist_code` values from step definition `metadata_json`.
         4. Query pending `workflow_task` on `instance.id` where `status = 'PENDING'`, `task_type = 'CHECKLIST'`, and metadata matches candidate checklist codes or task phase matches `params.stageCode`.
         5. If found, call `this.completeTask({ taskId: task.workflow_task_id, completedBy: params.completedBy, justification: 'Checklist stage satisfied' })`.
         6. Return `Ok({ completed: true, taskId: task.workflow_task_id })`.
    2. In `src/core/jobs/handlers/processDomainEvent.job.ts`:
       - In `handleChecklistStageSatisfied` (from Plan 2.1):
         - Extract `checkable_type || entity_type`, `checkable_id || entity_id`, `stage_code`, `user_id`.
         - Lazy-load or import `taskWorkflowEngine` from `@/core/workflow/TaskWorkflowEngine`.
         - Call `await taskWorkflowEngine.completeChecklistTask(...)`.
    3. Author `tests/unit/workflow/PolymorphicChecklistBridge.test.ts`:
       - Test that emitting `CHECKLIST_STAGE_SATISFIED` for `COMPENSATION_PAYROLL` (or `EMPLOYMENT_APP`) finds and completes its pending checklist task without invoking `LandAcqWorkflowService`.

    AVOID: Hardcoding proposal-only table queries or numeric user IDs in workflow task completion.
    USE: Universal polymorphic resolution by (entity_type, entity_id, stage_code).
  </action>
  <verify>npx vitest run tests/unit/workflow/PolymorphicChecklistBridge.test.ts && npx tsc --noEmit</verify>
  <done>Polymorphic checklist task completion functions seamlessly across any module, verified by unit tests.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] ChecklistFullySatisfiedGuard blocks forward transitions on incomplete checklist and allows return moves.
- [ ] TaskWorkflowEngine.transitionPhase() invokes ChecklistFullySatisfiedGuard.
- [ ] Polymorphic completeChecklistTask operates on any entity_type.
- [ ] All unit tests pass (`npx vitest run tests/unit/workflow/`).
- [ ] TypeScript compilation has zero errors (`npx tsc --noEmit`).
</verification>

<success_criteria>
- [ ] All tasks verified with runnable commands.
- [ ] Must-haves confirmed against codebase.
- [ ] Zero TypeScript errors.
</success_criteria>
