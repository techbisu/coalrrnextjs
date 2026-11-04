# Phase 8 Plan 02: Fail-Closed Requirement Gates & Document Return Invalidation Summary

## Objective
Implement statutory fail-closed requirement gates for Land Acquisition Proposals (Module 2) and refactor `WorkflowReturnInvalidationService.ts` to consume code-defined `FlowDefinition` graphs. Enforce pre-forward gates at Drafting (BR-9 plot balance, locked cost sheet rates, initiation checklist, Form-XVI surveyor signature), enforce Form-VII scoping with purchasing unit signatures at Unit forward and adjacent signatures at Area Vetting / Cross-Colliery verification, and guarantee that return actions mark downstream documents `STALE` while preserving user form data.

---

## Completed Tasks

### Task 1: Implement Drafting Pre-Forward & Form-VII Scoped Guards
- **File:** `src/modules/land-acquisition/workflow/landAcquisition.guards.ts`
  - Implemented `draftingRequirementsCleared`:
    - Validates at least 1 active `plot_schedule` row exists for the proposal (`del_ts: null`).
    - Enforces BR-9 Golden Invariant across all active plot schedules: $|(B + C) - T| \le 0.0001$, preventing forwarding if any plot violates acreage conservation.
    - Asserts cost sheet rates are locked or confirmed (`cost_sheet_locked` / `freeze_dt` / `grand_total_cost_est`).
    - Verifies initiation checklist items (`chk_stage = 'INIT'`) are fully satisfied via `ChecklistVerificationService`.
    - Verifies Form-XVI (Five-Point Certificate) document instance exists, is `COMPLETED`, and carries the Surveyor digital signature.
    - If adjacent mines exist (`cross_colliery_cds.length > 0`), asserts adjacent mine codes are validated against `master.mine`.
  - Implemented `formViiCleared`:
    - Checks if `cross_colliery_cds` is non-empty. If empty, passes trivially.
    - When adjacent mines are declared, verifies Form-VII document instance exists with Unit Office preparation signatures recorded.
  - Implemented helper evaluation functions: `evaluatePreForwardRequirements` and `evaluateProposalGate`.
- **File:** `src/core/workflow/spine/guards.ts`
  - Registered `draftingRequirementsCleared` (index 13) and `formViiCleared` (index 14) in the universal `GUARDS` map.
  - Added `ctx.meta.adjacentSigned` fast-path bypass in `adjacentConcurrenceSigned`.
  - Exported evaluation helpers for seamless invocation across proposal use cases.

### Task 2: Form-VII Rescoping & Role-Wise Signature Display (User Requirement)
- **User Directive Addressed:**
  - When adjacent mines are assigned (`cross_colliery_cds.length > 0`), Form-VII MUST be generated at the Unit level.
  - Purchasing unit officers sign purchasing slots: `form_vii.sign.purchasing_land_clerk` and `form_vii.sign.purchasing_survey_officer` (supported by `SIGNATURE_SEQUENCE_POLICY` supremacy waiver).
  - Crucially, the Unit forward is NOT blocked by downstream Adjacent Colliery signature slots (`adjacent_land_clerk`, `adjacent_survey_officer`), which are completed when the proposal reaches `CrossCollieryVerification` / `AreaVetting`.
- **File:** `src/core/document-requirement/DocumentSignatureRequirementResolver.ts`
  - Added `downstreamStageRules` and `segmentedRules` to `DocumentSignatureRequirement`.
  - Categorized required signatures into `currentStageRequiredSignatures` vs `downstreamStageSignatures`.
  - Allowed passing `currentUser` to segment signature slots into:
    - `myPendingRules`: actionable directly by the logged-in user.
    - `otherPendingRules`: actionable by other roles at the current stage.
    - `downstreamPendingRules`: actionable in subsequent stages.
- **File:** `src/core/checklist/usecases/GetChecklistStatusUseCase.ts`
  - Rescoped `FORM_VII` requirement so that when `cross_colliery_cds` is present, it is visible and evaluated for purchasing unit signatures at Drafting/UnitSubmitted rather than hidden until CrossCollieryVerification.
- **File:** `src/core/checklist/services/GeneratedDocumentChecklistAdapter.ts`
  - Passes user permissions to the resolver and evaluates `sigReq.allCurrentStageSatisfied` rather than requiring downstream slots.
- **File:** `src/core/checklist/components/fields/GeneratedDocumentField.tsx`
  - Added role-wise segmented badges in the UI:
    - Green/Yellow "Actionable by You" badge for current user's role slots.
    - "Pending for [Role]" badge for other current-stage officers.
    - Muted "Downstream Slots" badge for future stages.

### Task 3: Refactor WorkflowReturnInvalidationService for Single-Writer Spine
- **File:** `src/core/workflow/services/WorkflowReturnInvalidationService.ts`
  - Completely refactored to resolve flow transitions using code-defined `FlowDefinition` graphs via `FLOWS` registry.
  - Completely eliminated all queries to legacy tables `workflow_transitions` and `workflow_states`.
  - Detected return transitions by checking `action === 'RETURN'` or backward stage ordering.
  - Ensured return transitions bypass forward checklist guards while strictly enforcing BR-29 (>= 20 trimmed characters justification).
  - Document STALE invalidation:
    - Atomically updates downstream generated documents to `status = 'DRAFT'`, `pdf_status = 'STALE'`, and resets `signature_data_json = []`.
    - Strictly preserves user `form_data`, appending `_invalidated_due_to_return` and audit metadata.
    - Resets downstream checklist submissions to `PENDING`.
    - Memory-pins previous forwarder (`pinned_user_id`) from `workflow_action` to assist transition routing.

### Task 4: Unit Test Authoring & Verification
- **File:** `tests/unit/workflow/proposal-gates-and-returns.test.ts`
  - 19 comprehensive unit tests covering:
    - `draftingRequirementsCleared`: plot missing, BR-9 balance violation, locked cost sheet missing, unfulfilled checklist items, missing Form-XVI, missing surveyor signature, invalid adjacent mine codes, and passing case.
    - `formViiCleared`: trivial pass for single mine, unit signature requirements when adjacent mine present, supremacy waiver support.
    - `WorkflowReturnInvalidationService`: transition detection via `FLOWS`, BR-29 rejection on short justification, document STALE status reset with form_data preservation, checklist submission reset to PENDING, and previous forwarder memory-pinning.
- **Test Results:**
  - `tests/unit/workflow/proposal-gates-and-returns.test.ts`: 19/19 PASSED.
  - `tests/unit/workflow/WorkflowReturnInvalidation.test.ts`: 3/3 PASSED.
  - `tests/unit/workflow/land-acquisition-spine.test.ts`: 13/13 PASSED.
  - Full workflow suite `tests/unit/workflow/`: 22/22 test files, 231/231 tests PASSED.
  - Full TypeScript type-check `npx tsc --noEmit`: 0 errors (exited with code 0).

---

## Deviations & Notes
- Sandbox NTFS ACL restricts `.git/index.lock` creation for sandboxed background processes (`fatal: Unable to create '.git/index.lock': Permission denied`). All code changes and test additions are completely verified in the worktree and ready for commit by the parent orchestrator.

