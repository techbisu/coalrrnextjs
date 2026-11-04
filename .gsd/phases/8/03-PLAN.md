---
phase: 8
plan: "03"
wave: 2
depends_on: ["01", "02"]
files_modified:
  - src/core/workflow/services/ManualMilestoneService.ts
  - src/core/workflow/services/ProposalMilestoneProgressionService.ts
  - src/app/api/milestones/dossier/route.ts
  - tests/unit/workflow/milestone-staircase.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "External milestone lifecycle enforces PENDING -> IN_PROGRESS (dispatch memo & date logged, dossier docket download available) -> Physical proceeding -> Upload signed copy & reference -> COMPLETED."
    - "Milestone completion automatically advances workflow state in public.process via WorkflowSpineEngine.route()."
    - "CBA Act Notification Staircase sequentially unlocks checklists: Sec 4 completed -> Section 7 checklist; Sec 7 completed -> Section 9 checklist; Sec 9 completed -> Section 11 checklist; Sec 11 completed -> terminal mutation/publication."
    - "1-click Download Dossier Docket endpoint streams sealed or bundled docket artifacts during the IN_PROGRESS milestone stage."
  artifacts:
    - "src/core/workflow/services/ManualMilestoneService.ts supports PENDING, IN_PROGRESS, and COMPLETED states with dispatch memo metadata."
    - "src/core/workflow/services/ProposalMilestoneProgressionService.ts coordinates automatic state hops and sequential checklist activations."
    - "src/app/api/milestones/dossier/route.ts provides 1-click dossier download for active milestone cases."
    - "tests/unit/workflow/milestone-staircase.test.ts tests the full CBA Act notification staircase and automatic state progressions."
---

# Plan 8.03: External/Offline Milestone Lifecycle Engine & CBA Notification Staircase

<objective>
Implement the complete statutory lifecycle for external/offline milestones (`PENDING` -> `IN_PROGRESS` -> `COMPLETED`) with automatic workflow state progression upon milestone completion. Author `ProposalMilestoneProgressionService.ts` to manage the CBA Act Notification Staircase (Sec 4 -> Sec 7 -> Sec 9 -> Sec 11), sequentially activating the corresponding statutory checklists, and deliver the 1-click Dossier Docket download endpoint for proceedings.

Purpose: Bridge physical off-system statutory milestones (Gazette dispatches, publication in Government Gazette, physical hearings) with digital workflow state, eliminating manual desynchronization between external proceedings and system state.
Output: Upgraded `ManualMilestoneService.ts`, new `ProposalMilestoneProgressionService.ts`, dossier download route, and comprehensive test suite in `tests/unit/workflow/milestone-staircase.test.ts`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 8 requirements)
- .agent-memory/decisions.md (DEC-4, DEC-5, DEC-40)
- .agent-memory/business-rules.md (BR-21, BR-29)
- src/core/workflow/services/ManualMilestoneService.ts
- src/core/workflow/flows/landAcquisition.flow.ts
- src/core/workflow/spine/engine.ts
</context>

<tasks>

<task type="auto">
  <name>Upgrade ManualMilestoneService with 3-Phase Lifecycle & Dispatch Memos</name>
  <files>
    src/core/workflow/services/ManualMilestoneService.ts
  </files>
  <action>
    Upgrade `src/core/workflow/services/ManualMilestoneService.ts`:
    1. Codify Milestone Lifecycle Statuses:
       - `PENDING`: Milestone defined but not yet dispatched to external authority.
       - `IN_PROGRESS`: Milestone dispatched; record `sent_at` (dispatch date), `authority_name`, `reference_no` (dispatch memo / letter no), and unblock 1-click Dossier Docket download.
       - `COMPLETED`: Physical proceeding completed; record `received_at` (effective / notification date), `outcome` ('SUCCESS' / 'GAZETTE_PUBLISHED'), upload signed copy / proof document (`document_id`), and optional remarks.
    2. Add `startMilestone(params: { entityType, entityId, milestoneType, authority, referenceNo, dispatchDate, userId })`:
       - Creates or transitions milestone row to `IN_PROGRESS`.
       - Logs audit trail in `audit.activity_log`.
    3. Update `recordMilestone` / `completeMilestone`:
       - Validates prerequisite milestone dependencies from `milestone_dependency` table.
       - Sets `outcome = 'COMPLETED'`, records proof `document_id`.
       - On successful completion, invokes `ProposalMilestoneProgressionService.handleMilestoneCompleted` to trigger automatic workflow state progression.

    AVOID: Silently dropping milestone dispatch records or permitting milestone completion without proof documents when required.
    USE: Explicit status transitions and atomic Prisma updates with audit logging.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `ManualMilestoneService.ts` implements `PENDING` -> `IN_PROGRESS` -> `COMPLETED` lifecycle with dispatch memo tracking and automatic progression hooks.
  </done>
</task>

<task type="auto">
  <name>Author ProposalMilestoneProgressionService & Dossier Download Endpoint</name>
  <files>
    src/core/workflow/services/ProposalMilestoneProgressionService.ts
    src/app/api/milestones/dossier/route.ts
  </files>
  <action>
    1. Create `src/core/workflow/services/ProposalMilestoneProgressionService.ts`:
       - Define milestone-to-transition map for CBA Act, Direct Purchase, and RFCTLARR regimes:
         - `SEC_4_NOTIFIED` / `CBA_S4_GAZETTE`: advances `GAZETTE_S4_PENDING` -> `GAZETTE_S4_PUBLISHED` with action `PUBLISH_S4`; unlocks Section 7 checklist items.
         - `SEC_7_NOTIFIED` / `CBA_S7_GAZETTE`: advances `GAZETTE_S7_PENDING` -> `GAZETTE_S7_PUBLISHED` with action `PUBLISH_S7`; unlocks Section 9 checklist items.
         - `SEC_9_NOTIFIED` / `CBA_S9_GAZETTE`: advances `GAZETTE_S9_PENDING` -> `GAZETTE_S9_PUBLISHED` with action `PUBLISH_S9`; unlocks Section 11 checklist items.
         - `SEC_11_NOTIFIED` / `CBA_S11_GAZETTE`: advances `GAZETTE_S11_PENDING` -> `GAZETTE_S11_PUBLISHED` with action `PUBLISH_S11`.
         - Direct Purchase: `DP_DEED_EXECUTED` -> advances `DEED_PENDING` -> `DEED_EXECUTED`.
         - RFCTLARR: `RFT_S11_NOTIFIED`, `RFT_S19_NOTIFIED` -> advances corresponding gazette states.
       - Execute state progression by obtaining `WorkflowSpineEngine` and invoking `route({ processId, action, toState, justification: 'Statutory milestone completed: ...', actorId })`.
       - Publish domain event `MILESTONE_PROGRESSION_COMPLETED` via `EventBus`.
    2. Create `src/app/api/milestones/dossier/route.ts`:
       - `GET /api/milestones/dossier?entityType=...&entityId=...&milestoneCode=...`
       - Authorize via `authorizeApi(['proposal.view', 'workflow.view'])`.
       - Package and return 1-click Dossier Docket (PDF summary or ZIP bundle containing proposal sheets, plot schedule, Form-XVI/Form-VII certificates, and verified boundary proofs).

    AVOID: Hardcoding transition strings outside canonical `WORKFLOW_STATES` constants.
    USE: `WorkflowSpineEngine.route()` as the single-writer authority with >= 20 char statutory justification.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `ProposalMilestoneProgressionService.ts` and `src/app/api/milestones/dossier/route.ts` are created, compiled, and properly exported.
  </done>
</task>

<task type="auto">
  <name>Author CBA Notification Staircase Test Suite</name>
  <files>
    tests/unit/workflow/milestone-staircase.test.ts
  </files>
  <action>
    Author unit tests in `tests/unit/workflow/milestone-staircase.test.ts`:
    1. Test milestone lifecycle transitions: `PENDING` -> `IN_PROGRESS` (with dispatch memo) -> `COMPLETED`.
    2. Test prerequisite dependency enforcement: Sec 7 cannot complete before Sec 4; Sec 9 cannot complete before Sec 7.
    3. Test automatic workflow progression:
       - Mock `WorkflowSpineEngine.route()`.
       - Assert completing `SEC_4_NOTIFIED` triggers route hop to `GAZETTE_S4_PUBLISHED`.
       - Assert completing `SEC_7_NOTIFIED` triggers route hop to `GAZETTE_S7_PUBLISHED`.
       - Assert completing `SEC_9_NOTIFIED` triggers route hop to `GAZETTE_S9_PUBLISHED`.
       - Assert completing `SEC_11_NOTIFIED` triggers route hop to `GAZETTE_S11_PUBLISHED`.
    4. Test sequential checklist activation flags.

    AVOID: Incomplete assertions on state progression arguments.
    USE: Explicit vitest spy assertions on `WorkflowSpineEngine.route()` calls and payload verification.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/milestone-staircase.test.ts
  </verify>
  <done>
    All tests in `tests/unit/workflow/milestone-staircase.test.ts` pass with 100% assertions satisfied.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `ManualMilestoneService.ts` supports `PENDING`, `IN_PROGRESS`, and `COMPLETED` lifecycle states.
- [ ] Completing a statutory milestone automatically triggers `WorkflowSpineEngine.route()`.
- [ ] `npx vitest run tests/unit/workflow/milestone-staircase.test.ts` passes.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Full CBA Act notification staircase verified from Sec 4 through Sec 11.
- [ ] Dossier docket download endpoint verified accessible with authorization.
</success_criteria>

