---
phase: 8
plan: "02"
wave: 1
depends_on: []
files_modified:
  - src/modules/land-acquisition/workflow/landAcquisition.guards.ts
  - src/core/workflow/spine/guards.ts
  - src/core/workflow/services/WorkflowReturnInvalidationService.ts
  - tests/unit/workflow/proposal-gates-and-returns.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Pre-forward gate at Drafting (draftingRequirementsCleared) validates plot schedules + BR-9 Golden Invariant (B + C == T), cost sheet & rates locked, initiation checklist satisfaction, and Form-XVI surveyor signature."
    - "Form-VII is strictly scoped to Area Vetting / Cross-Colliery stage when cross_colliery_cds.length > 0, requiring 2 Unit Office preparation signatures."
    - "Return transitions bypass forward checklist guards and enforce >= 20 char justification."
    - "Workflow return invalidation marks downstream generated documents STALE (status='DRAFT', pdf_status='STALE', signature_data_json=[]) while strictly preserving user form_data."
    - "WorkflowReturnInvalidationService consumes code-defined FlowDefinition instead of deprecated legacy database tables."
  artifacts:
    - "src/modules/land-acquisition/workflow/landAcquisition.guards.ts implements draftingRequirementsCleared and formViiCleared guards."
    - "src/core/workflow/spine/guards.ts registers draftingRequirementsCleared and formViiCleared in universal GUARDS."
    - "src/core/workflow/services/WorkflowReturnInvalidationService.ts implements FlowDefinition-based return detection and document STALE invalidation."
    - "tests/unit/workflow/proposal-gates-and-returns.test.ts verifies fail-closed gate evaluation and document STALE invalidation."
---

# Plan 8.02: Fail-Closed Requirement Gates & Return State Invalidation

<objective>
Implement statutory fail-closed requirement gates for Land Acquisition Proposals (Module 2) and refactor `WorkflowReturnInvalidationService.ts` to consume code-defined `FlowDefinition` graphs. Enforce pre-forward gates at Drafting (BR-9 plot balance, locked cost sheet rates, initiation checklist, Form-XVI surveyor signature), enforce Form-VII scoping at Area Vetting / Cross-Colliery verification, and guarantee that return actions mark downstream documents `STALE` while preserving user form data.

Purpose: Prevent premature forward transitions from Drafting before statutory baseline data and surveyor signatures are sealed, eliminate premature Form-VII blockers at Unit origin, and ensure clean audit-compliant document invalidation upon workflow returns.
Output: Upgraded workflow guards, refactored `WorkflowReturnInvalidationService.ts`, and test suite in `tests/unit/workflow/proposal-gates-and-returns.test.ts`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 8 requirements)
- .agent-memory/decisions.md (DEC-2, DEC-6, DEC-9, DEC-40, DEC-41)
- .agent-memory/business-rules.md (BR-9, BR-21, BR-29)
- src/modules/land-acquisition/workflow/landAcquisition.guards.ts
- src/core/workflow/spine/guards.ts
- src/core/workflow/services/WorkflowReturnInvalidationService.ts
- src/core/workflow/flows/landAcquisition.flow.ts
</context>

<tasks>

<task type="auto">
  <name>Implement Drafting Pre-Forward & Form-VII Scoped Guards</name>
  <files>
    src/modules/land-acquisition/workflow/landAcquisition.guards.ts
    src/core/workflow/spine/guards.ts
  </files>
  <action>
    1. In `src/modules/land-acquisition/workflow/landAcquisition.guards.ts`, implement `draftingRequirementsCleared`:
       - Verify at least 1 active `plot_schedule` row exists for the proposal (`del_ts: null`).
       - Assert BR-9 Golden Invariant across all plot schedules: $|(B + C) - T| \le 0.0001$. Fail if any plot violates $B + C \equiv T$.
       - Verify cost sheet rates are locked or confirmed (query `cost_rate_schedule` or proposal `cost_sheet_locked` flag).
       - Verify initiation checklist items (`chk_stage = 'INIT'`) are fully satisfied via `ChecklistVerificationService`.
       - Verify Form-XVI (Five-Point Certificate) document instance exists, is `COMPLETED`, and carries the Surveyor signature.
       - If adjacent mines exist (`cross_colliery_cds.length > 0`), assert adjacent mine codes are validated against `master.mine`.
    2. Implement `formViiCleared`:
       - Check if `cross_colliery_cds` is non-empty. If empty, pass trivially (`passed: true`).
       - If non-empty, assert proposal is at `AreaVetting` or `CrossCollieryVerification` (DEC-41).
       - Verify Form-VII document instance exists with at least 2 Unit Office preparation signatures recorded in `signature_data_json`.
    3. Register both guards in `src/core/workflow/spine/guards.ts` under universal `GUARDS` map (`draftingRequirementsCleared`, `formViiCleared`).

    AVOID: Permitting forward transitions from Drafting when plot balance or Form-XVI signature is missing.
    USE: Fail-closed evaluation with clear diagnostic failure reasons in `GuardResult.reason`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `draftingRequirementsCleared` and `formViiCleared` are implemented, registered in `GUARDS`, and pass TypeScript compilation.
  </done>
</task>

<task type="auto">
  <name>Refactor WorkflowReturnInvalidationService for Single-Writer Spine</name>
  <files>
    src/core/workflow/services/WorkflowReturnInvalidationService.ts
  </files>
  <action>
    Refactor `src/core/workflow/services/WorkflowReturnInvalidationService.ts`:
    1. Eliminate queries to legacy tables `workflow_transitions` and `workflow_states`.
    2. Resolve transition semantics by importing `FLOWS` from `@/core/workflow/spine/registry`:
       - Identify edge in `flow.transitions` where `from === fromPhase` and `to === toPhase`.
       - Detect return if edge `action === 'RETURN'` or target phase has earlier step order in flow.
    3. Return transitions bypass forward checklist guards:
       - Forward checklist guards (`checklistComplete`, `draftingRequirementsCleared`) are strictly skipped on return actions.
       - Assert justification length is >= 20 trimmed characters (BR-29).
    4. Invalidate downstream generated documents atomically:
       - Query `document_instance` where `application_id = entityId`.
       - Filter instances associated with returned or downstream stages.
       - Mark status as `DRAFT`, `pdf_status = 'STALE'`, and clear `signature_data_json: []`.
       - CRITICAL: Retain `form_data` completely intact, appending `_invalidated_due_to_return: toPhase` and timestamp metadata.
    5. Memory-pin previous forwarder:
       - Query `workflow_action` for the most recent forward transition INTO `toPhase` on this entity.
       - Record `pinned_user_id` in return metadata so `TransitionRouter` and UI can pre-populate the original forwarder.

    AVOID: Deleting `form_data` or destroying user-entered draft values on return.
    USE: Status reset to `DRAFT` and `pdf_status = 'STALE'` with audit trail logging in `audit.activity_log`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `WorkflowReturnInvalidationService.ts` cleanly handles return invalidations using single-writer flow graphs without touching legacy tables.
  </done>
</task>

<task type="auto">
  <name>Author Proposal Gates & Return Invalidation Unit Tests</name>
  <files>
    tests/unit/workflow/proposal-gates-and-returns.test.ts
  </files>
  <action>
    Author unit tests in `tests/unit/workflow/proposal-gates-and-returns.test.ts`:
    1. Test `draftingRequirementsCleared` fails when:
       - Plot schedule BR-9 invariant is breached ($B + C \ne T$).
       - Form-XVI certificate is missing or lacks surveyor signature.
       - Initiation checklist has unsatisfied mandatory items.
    2. Test `draftingRequirementsCleared` passes when all criteria are met.
    3. Test `formViiCleared` skips when no adjacent mines are involved, and enforces 2 Unit Office signatures when `cross_colliery_cds` is present.
    4. Test return transition invalidation:
       - Confirms downstream documents transition to `DRAFT` / `STALE`.
       - Confirms `form_data` is preserved intact.
       - Confirms previous forwarder is correctly pinned for return suggestions.

    AVOID: Skipping edge cases in plot schedule acreage tolerances.
    USE: Comprehensive mock fixtures for proposals, plot schedules, and document instances.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/proposal-gates-and-returns.test.ts
  </verify>
  <done>
    All unit test suites in `tests/unit/workflow/proposal-gates-and-returns.test.ts` pass with 100% assertions satisfied.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `draftingRequirementsCleared` and `formViiCleared` guards are active and registered in `GUARDS`.
- [ ] `src/core/workflow/services/WorkflowReturnInvalidationService.ts` has zero references to `workflow_transitions` or `workflow_states`.
- [ ] `npx vitest run tests/unit/workflow/proposal-gates-and-returns.test.ts` passes.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Fail-closed gating enforced for Drafting pre-forward and Form-VII area scoping.
- [ ] Document STALE invalidation verified with 100% preservation of form data.
</success_criteria>

