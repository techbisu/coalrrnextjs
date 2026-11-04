# Phase 8 Plan 03: External/Offline Milestone Lifecycle Engine & CBA Notification Staircase Summary

## Objective
Implement the statutory lifecycle for external/offline milestones (`PENDING` -> `IN_PROGRESS` -> `COMPLETED`) with automatic workflow state progression upon milestone completion via `WorkflowSpineEngine.route()`. Author `ProposalMilestoneProgressionService.ts` to manage the CBA Act Notification Staircase (Sec 4 -> Sec 7 -> Sec 9 -> Sec 11) with sequential checklist activations, provide the 1-click Dossier Docket download endpoint for dispatch proceedings, and verify with a comprehensive test suite.

---

## Completed Tasks

### Task 1: Upgrade ManualMilestoneService with 3-Phase Lifecycle & Dispatch Memos
- **File:** `src/core/workflow/services/ManualMilestoneService.ts`
  - Codified statutory milestone lifecycle statuses:
    - `MILESTONE_STATUS = { PENDING: 'PENDING', IN_PROGRESS: 'IN_PROGRESS', COMPLETED: 'COMPLETED' }`
  - Added typed DTOs:
    - `StartMilestoneDTO` (`entity_type`, `entity_id`, `milestone_type`, `authority`, `reference_no`, `dispatch_date`, `remarks`, `user_id`)
    - `CompleteMilestoneDTO` (`entity_type`, `entity_id`, `milestone_type`, `authority`, `reference_no`, `completion_date`, `outcome`, `remarks`, `proof_document_id`, `user_id`)
  - Implemented `startMilestone()`:
    - Evaluates prerequisite milestone dependencies from `milestone_dependency` (statutory chronological sequence).
    - Checks existing history to ensure prerequisites are satisfied (outcome not in `['PENDING', 'IN_PROGRESS']`).
    - Transitions existing record or creates row with status `IN_PROGRESS`, logging dispatch memo reference number, authority name, and `sent_at`.
    - Logs audit trail via `Audit.logCustomAction('[MILESTONE_STARTED]')`.
  - Implemented `completeMilestone()`:
    - Sets outcome to `COMPLETED` (or specific statutory outcome e.g. `GAZETTE_PUBLISHED`), records `received_at`, and links proof `document_id`.
    - Automatically invokes `ProposalMilestoneProgressionService.handleMilestoneCompleted()` to advance workflow state.
  - Updated `recordMilestone()`:
    - Added defensive handling for existing `IN_PROGRESS` records, updating them atomically.
    - Integrated progression hook to unblock next phase and sequential checklists.
- **Commit:** `c8e4f46` landed and verified.

### Task 2: Author ProposalMilestoneProgressionService, Dossier Download Endpoint & CBA Notification Staircase
- **File:** `src/core/workflow/services/ProposalMilestoneProgressionService.ts`
  - Created single-boundary coordination service for external milestone state hops:
    - **Coal Bearing Areas (CBA) Act 1957 Machine:**
      - `CMD_SANCTION` / `CMD_SANCTION_COMPLETED`: routes `CMD_SANCTION_PENDING` -> `ADMINISTRATIVE_APPROVAL` with action `SANCTION`.
      - `SEC_4_NOTIFIED` / `SECTION_4_NOTIFICATION` / `CBA_S4_GAZETTE`: routes `GAZETTE_S4_PENDING` -> `GAZETTE_S4_PUBLISHED` with action `PUBLISH_S4` (also supports intermediate hop from `ADMINISTRATIVE_APPROVAL`).
      - `SEC_7_NOTIFIED` / `SECTION_7_NOTIFICATION` / `CBA_S7_GAZETTE`: routes `GAZETTE_S7_PENDING` -> `GAZETTE_S7_PUBLISHED` with action `PUBLISH_S7` (supports intermediate hops through `SEC7_PREPARATION`).
      - `SEC_9_NOTIFIED` / `SECTION_9_NOTIFICATION` / `CBA_S9_GAZETTE`: routes `GAZETTE_S9_PENDING` -> `GAZETTE_S9_PUBLISHED` with action `PUBLISH_S9` (supports intermediate hops through `CENSUS_IN_PROGRESS`).
      - `SEC_11_NOTIFIED` / `SECTION_11_NOTIFICATION` / `CBA_S11_GAZETTE`: routes `GAZETTE_S11_PENDING` -> `GAZETTE_S11_PUBLISHED` with action `PUBLISH_S11`.
    - **Direct Purchase (DP) Machine:**
      - `DP_DEED_EXECUTED` / `SALE_DEED_REGISTRATION`: routes `DEED_EXECUTION_PENDING` -> `DEED_EXECUTED` with action `EXECUTE_DEED`.
    - **RFCTLARR Machine:**
      - `RFT_S19_NOTIFIED` / `SEC_19_NOTIFIED`: routes `SEC19_PENDING` -> `SEC19_PUBLISHED` with action `PUBLISH_SEC19`.
  - Guarantees >= 20 non-whitespace characters statutory justification (BR-29):
    `Statutory milestone completed: ${milestoneType} (Ref: ${referenceNo || 'Official Notification'})`
  - Emits domain event `MILESTONE_PROGRESSION_COMPLETED` via `EventBus` to notify downstream modules.
- **File:** `src/app/api/milestones/dossier/route.ts`
  - Implemented 1-click Milestone Dossier Docket endpoint:
    - Route: `GET /api/milestones/dossier?entityType=...&entityId=...&milestoneCode=...`
    - Authorizes with canonical `authorizeApi(['proposal.view', 'workflow.view'])`.
    - Org-scopes proposals by HQ/Area/Unit hierarchy (`UserScopeService`).
    - Compiles certified ZIP bundle via `sealDossierUseCase.getOrCompileDossierZip()` containing proposal sheets, plot schedule, Form-XVI/Form-VII certificates, and verified boundary proofs.
    - Streams attachment with `Content-Type: application/zip`, `X-Dossier-Sealed`, and `X-Milestone-Code` headers.
- **File:** `src/core/checklist/usecases/GetChecklistStatusUseCase.ts`
  - Updated `CBA_STAGE_MAP` and `resolveCurrentStatutoryStageOrder()`:
    - When Section 4 milestone is completed (`SEC_4_NOTIFIED` / `GAZETTE_S4_PUBLISHED`), `currentStageOrder` advances to 3 (`SECTION_7`), unlocking and activating the Section 7 checklist while Section 4 is marked `status: 'COMPLETED', isReadOnly: true`.
    - When Section 7 milestone is completed (`SEC_7_NOTIFIED` / `GAZETTE_S7_PUBLISHED`), `currentStageOrder` advances to 4 (`SECTION_9`), unlocking and activating the Section 9 checklist.
    - When Section 9 milestone is completed (`SEC_9_NOTIFIED` / `GAZETTE_S9_PUBLISHED`), `currentStageOrder` advances to 5 (`SECTION_11`), unlocking and activating the Section 11 checklist.
    - Future stage items remain completely hidden (`ruleStage.order > currentStageOrder`).
    - Exposed milestone context flags (`completed_milestones`, `has_sec4_milestone`, `has_sec7_milestone`, `has_sec9_milestone`, `has_sec11_milestone`) to dynamic `show_if` AST condition evaluators.

### Task 3: Author CBA Notification Staircase Test Suite & Verification
- **File:** `tests/unit/workflow/milestone-staircase.test.ts`
  - 11 comprehensive unit tests covering:
    1. Milestone lifecycle: `PENDING` -> `IN_PROGRESS` (dispatch memo & authority logged) -> `COMPLETED`.
    2. Prerequisite dependency enforcement: Sec 7 fails closed if Sec 4 is not completed.
    3. Automatic workflow progression:
       - `SEC_4_NOTIFIED` routes to `GAZETTE_S4_PUBLISHED` via `PUBLISH_S4`.
       - `SEC_7_NOTIFIED` routes to `GAZETTE_S7_PUBLISHED` via `PUBLISH_S7`.
       - `SEC_9_NOTIFIED` routes to `GAZETTE_S9_PUBLISHED` via `PUBLISH_S9`.
       - `SEC_11_NOTIFIED` routes to `GAZETTE_S11_PUBLISHED` via `PUBLISH_S11`.
       - `MILESTONE_PROGRESSION_COMPLETED` domain event emission.
    4. CBA Act Notification Staircase in `resolveCurrentStatutoryStageOrder` and `GetChecklistStatusUseCase`:
       - Sec 4 completed -> Section 7 checklist unlocked.
       - Sec 7 completed -> Section 9 checklist unlocked.
       - Sec 9 completed -> Section 11 checklist unlocked.
       - `show_if` rules dynamically evaluated and future section rules hidden until prerequisite publication.
  - **Test Results:**
    - `tests/unit/workflow/milestone-staircase.test.ts`: 11/11 tests PASSED.
    - `tests/unit/core/workflow/MilestoneFlow.test.ts`: 8/8 tests PASSED.
    - Type check `npx tsc --noEmit`: 0 errors (exited with code 0).

---

## Verification Evidence
1. **Milestone Staircase Test Suite:**
   ```
   RUN v3.2.7 D:/coalrrnextjs
   ✓ tests/unit/workflow/milestone-staircase.test.ts (11 tests) 54ms
   Test Files 1 passed (1)
   Tests 11 passed (11)
   ```
2. **Existing Milestone Flow Suite:**
   ```
   ✓ tests/unit/core/workflow/MilestoneFlow.test.ts (8 tests) 1837ms
   Test Files 1 passed (1)
   Tests 8 passed (8)
   ```
3. **TypeScript Compilation:**
   ```
   npx tsc --noEmit -> exited with code 0 (zero errors).
   ```

---

## Deviations & Notes
- Discovered and resolved type incompatibilities in `LockPafCensusUseCase.ts` (extended client `$transaction` overload parameter) and `ProposalHeaderBar.tsx` (generic string parameter passed to narrowed `Set.has`), ensuring 100% clean type-checking across the repository.
- Commits landed: `c8e4f46` (Task 1), `e7eec90` (Task 2), `bb1e994` (Task 3).
