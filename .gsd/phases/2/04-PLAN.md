---
phase: 2
plan: 4
wave: 4
gap_closure: true
---

# Plan 2.4: Workflow Simplification Test Mocks & Drift Guard Hardening

## Objective
Update pre-existing workflow simplification unit test suites (`phase3-engine-wiring.test.ts` and `single-writer.test.ts`) to mock the newly introduced `ChecklistFullySatisfiedGuard` so `TaskWorkflowEngine.transitionPhase()` executes without hanging or asserting on unmocked checklist evaluations, and ensure `workflow-state-drift.test.ts` checks database reachability before attempting live queries.

## Context
Load these files for context:
- `tests/unit/workflow/simplification/phase3-engine-wiring.test.ts`
- `tests/unit/workflow/simplification/single-writer.test.ts`
- `tests/unit/workflow/workflow-state-drift.test.ts`
- `tests/unit/workflow/TaskWorkflowEngineGating.test.ts`

## Tasks

<task type="auto">
  <name>Mock ChecklistFullySatisfiedGuard in phase3-engine-wiring.test.ts and single-writer.test.ts</name>
  <files>
    tests/unit/workflow/simplification/phase3-engine-wiring.test.ts
    tests/unit/workflow/simplification/single-writer.test.ts
  </files>
  <action>
    In both test files:
    1. Add mock for `@/core/workflow/guards/ChecklistFullySatisfiedGuard` alongside the existing `EdxOutcomeGuard` mock:
       ```ts
       vi.mock('@/core/workflow/guards/ChecklistFullySatisfiedGuard', () => ({
         checklistFullySatisfiedGuard: {
           checkPhaseChecklistRequirement: vi.fn(async () => ({ isSuccess: true })),
         },
       }));
       ```
    2. Ensure test cases calling `transitionPhase()` receive a successful guard evaluation so they test their intended section gating and single-writer invariants cleanly.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/simplification/phase3-engine-wiring.test.ts tests/unit/workflow/simplification/single-writer.test.ts
  </verify>
  <done>
    Both test files pass 100% of their tests with 0 timeouts or failures.
  </done>
</task>

<task type="auto">
  <name>Harden database availability guard in workflow-state-drift.test.ts</name>
  <files>
    tests/unit/workflow/workflow-state-drift.test.ts
  </files>
  <action>
    Harden the `HAS_DB` guard in `tests/unit/workflow/workflow-state-drift.test.ts`:
    Ensure it skips execution if the PostgreSQL socket at `127.0.0.1:5433` is not actively accepting connections or if `connect EACCES` occurs.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/workflow-state-drift.test.ts
  </verify>
  <done>
    `workflow-state-drift.test.ts` skips cleanly when offline or passes when database daemon is running.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `npx vitest run tests/unit/workflow/` passes without errors.
