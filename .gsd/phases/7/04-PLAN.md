---
phase: 7
plan: "04"
wave: 4
depends_on:
  - "02"
  - "03"
files_modified:
  - src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts
  - src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts
  - src/core/workflow/services/SealDossierUseCase.ts
  - src/infrastructure/persistence/repositories/PrismaProposalRepository.ts
  - tests/unit/workflow/land-acquisition-spine.test.ts
  - tests/unit/workflow/dossier-seal-spine.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Direct Purchase, RFCTLARR, and CBA acquisition regimes progress strictly along statutory gazette milestones through WorkflowSpineEngine."
    - "Board escalation forks route CBA/RFCTLARR proposals to BoardApprovalPending when area or budget thresholds are exceeded."
    - "Entry into apex sanction states automatically triggers SealDossierUseCase, producing a byte-carrying sealed ZIP with SHA-256 manifest (DEC-9/BR-21)."
    - "Post-seal proposals reject non-whitelisted mutations with fail-closed tamper alerts (CR4)."
    - "Terminal handover triggers ReleasePlotsToM3UseCase, releasing plot schedule slices to claims.share_register for citizen intake."
  artifacts:
    - "src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts orchestrates multi-regime land acquisition transitions."
    - "src/core/workflow/services/SealDossierUseCase.ts generates byte-carrying ZIP dossier seals and asserts whitelist mutations."
    - "src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts unlocks plot schedules into M3 claims share register."
    - "tests/unit/workflow/land-acquisition-spine.test.ts and tests/unit/workflow/dossier-seal-spine.test.ts pass 100%."
---

# Plan 7.4: Statutory Land Acquisition Multi-Regime Integration & Dossier Sealing

<objective>
Integrate all three statutory land acquisition regimes (Direct Purchase, RFCTLARR 2013, and CBA Act 1957) into `WorkflowSpineEngine`, implement threshold-based Board escalation forks, wire the apex sanction cryptographic dossier sealing gate (DEC-9/BR-21), and connect terminal possession handover to Module 3 plot claim release in `claims.share_register`.

Purpose: Guarantee legal compliance across all statutory gazette staircases, ensure tamper-evident dossier sealing at apex approval, and provide smooth end-to-end handoff into citizen claim processing.
Output: Land acquisition use cases, dossier sealing adapter, M3 release use case, and comprehensive unit tests.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/phases/7/01-PLAN.md
- .gsd/phases/7/02-PLAN.md
- .agent-memory/decisions.md (DEC-9, DEC-21)
- .agent-memory/business-rules.md (BR-9, BR-21, BR-30, BR-31)
- src/core/workflow/flows/landAcquisition.flow.ts
- src/core/workflow/services/SealDossierUseCase.ts
- src/modules/land-acquisition/interfaces/IProposalRepository.ts
</context>

<tasks>

<task type="auto">
  <name>Integrate Statutory Land Acquisition Regimes (LAND_SCHEDULE_DP, RFCTLARR, CBA) with Spine Engine</name>
  <files>
    src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts
    src/infrastructure/persistence/repositories/PrismaProposalRepository.ts
    tests/unit/workflow/land-acquisition-spine.test.ts
  </files>
  <action>
    Wire statutory acquisition regimes into `WorkflowSpineEngine`:
    1. In `AdvanceLandAcquisitionWorkflowUseCase.ts`:
       - Direct Purchase (Mode 6, 7 states):
         - Progression: `Draft` -> `KhatianVerified` -> `DCRateAdopted` -> `NegotiationApproved` -> `RegisteredDeedExecuted` -> `CompensationPaid` -> `ReleasedToM3`.
         - Gate `RegisteredDeedExecuted` on verified deed registration number (`deed_reg_no IS NOT NULL`).
       - RFCTLARR 2013 (Mode 2, 14 states):
         - Gazette staircase: `Draft` -> `Sec4SiaInitiated` -> `SiaReportSubmitted` -> `Sec7SiaAppraised` -> `Sec11PrelimNotified` -> `Sec15ObjectionsHeard` -> `Sec19DeclarationPublished` -> `Sec21EnquiryHeld` -> `Sec23AwardPassed` -> `CmdSanctionPending` -> `CmdSanctioned` -> `DossierSealed` -> `PossessionHandedOver` -> `ReleasedToM3`.
         - Verify mandatory checklist and publication gazette numbers for Sections 4, 11, 19, and 23.
       - CBA Act 1957 (Mode 1, 16 states):
         - Gazette staircase: `Draft` -> `Sec4ProspectingNotified` -> `ProspectingReportApproved` -> `Sec7IntentNotified` -> `Sec8ObjectionsHeard` -> `Sec9DeclarationPublished` -> `Sec11VestingNotified` -> `Sec13RecordPrepared` -> `Sec14CompensationDetermined` -> `AdministrativeApproval` -> `CmdSanctioned` -> `BoardApprovalPending` -> `BoardApproved` -> `DossierSealed` -> `PossessionHandedOver` -> `ReleasedToM3`.
         - Dynamic Board Escalation Fork: if total land area $\ge 100\text{ Ha}$ or estimated compensation budget $\ge \text{₹50 Crore}$, fork transition from `CmdSanctioned` to `BoardApprovalPending` before proceeding to `DossierSealed`.
    2. Write unit tests in `tests/unit/workflow/land-acquisition-spine.test.ts` verifying:
       - Gazette milestone validation for CBA and RFCTLARR.
       - Board escalation threshold routing trigger.
       - Direct Purchase deed verification gate.

    AVOID: Allowing RFCTLARR or CBA proposals to bypass statutory Section notifications.
    USE: Canonical `WorkflowSpineEngine.executeTransition()` and `resolveFlow()`.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/land-acquisition-spine.test.ts
  </verify>
  <done>
    All 3 statutory acquisition regimes progress through the spine engine with gazette milestone validation and Board escalation forks.
  </done>
</task>

<task type="auto">
  <name>Implement Apex Sanction Dossier Sealing Gate (DEC-9/BR-21) and M3 Plot Release Hand-off</name>
  <files>
    src/core/workflow/services/SealDossierUseCase.ts
    src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts
    tests/unit/workflow/dossier-seal-spine.test.ts
  </files>
  <action>
    Wire apex sanction cryptographic sealing and downstream claim release:
    1. In `SealDossierUseCase.ts`:
       - Hook into `WorkflowSpineEngine` on entry to apex sanction states (`CmdSanctionPending` for DP/RFCTLARR, `AdministrativeApproval` for CBA).
       - Automatically compile all dossier artifacts (Form-II, Form-III, Section notices, RoR sheets, cost estimates) into a byte-carrying ZIP (`dossier-seal-<proposalId>.zip`) stored in `public.file_record`.
       - Compute canonical SHA-256 hash manifest across all embedded artifacts.
       - Append `DOSSIER_SEALED` action to `public.workflow_action` with `file_attachment_id` and hash metadata.
       - Fail loud if the case docket is empty (zero artifacts).
       - Assert whitelist mutations only post-seal (CR4 / DEC-9): reject any edit outside approved addendums.
    2. In `ReleasePlotsToM3UseCase.ts`:
       - On reaching terminal state `ReleasedToM3` after physical possession handover:
         - Query all verified `acquisition.plot_schedule` rows linked to the proposal.
         - Atomically populate `claims.share_register` slices for each schedule, locking the available acreage.
         - Mark plots as claimable in Module 3 (`claims.form_i_claim`), enabling citizen intake without manual interventions or blocking errors.
    3. Write unit tests in `tests/unit/workflow/dossier-seal-spine.test.ts` asserting:
       - Dossier sealing occurs automatically on apex entry and records SHA-256 hash.
       - Post-seal proposal mutations outside whitelist are rejected.
       - Plot schedules are successfully materialized in `claims.share_register` on handover.

    AVOID: Allowing proposal mutation post-apex sanction without recording tamper alerts.
    USE: `SealDossierUseCase.assertMutationAllowed()` and atomic transaction boundary for M3 release.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/dossier-seal-spine.test.ts
  </verify>
  <done>
    Apex entry triggers cryptographic dossier sealing (DEC-9/BR-21); terminal state seamlessly releases unencumbered plots to M3 claims.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] Direct Purchase, RFCTLARR, and CBA progress along their legal gazette staircases.
- [ ] Board escalation forks properly route high-value/large-area proposals.
- [ ] Apex sanction state triggers `SealDossierUseCase` generating byte-carrying sealed ZIP with SHA-256 hash.
- [ ] Terminal handover automatically populates `claims.share_register` and enables M3 claim intake.
- [ ] All tests in `tests/unit/workflow/land-acquisition-spine.test.ts` and `tests/unit/workflow/dossier-seal-spine.test.ts` pass.
</verification>

<success_criteria>
- [ ] All 2 tasks verified passing.
- [ ] Statutory compliance verified across CBA, RFCTLARR, and Direct Purchase.
- [ ] Cryptographic dossier sealing and M3 hand-off verified end-to-end.
</success_criteria>
