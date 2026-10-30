---
phase: 7
plan: "03"
wave: 3
depends_on:
  - "02"
files_modified:
  - src/application/use-cases/project/AdvanceProjectWorkflowUseCase.ts
  - src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts
  - src/application/use-cases/payrolls/AdvanceCompensationPayrollUseCase.ts
  - src/application/use-cases/rnr-payrolls/AdvanceRnrPayrollUseCase.ts
  - src/application/use-cases/disbursement/AdvanceDisbursementUseCase.ts
  - src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts
  - src/application/use-cases/paf/AdvancePafCensusWorkflowUseCase.ts
  - src/application/use-cases/rnr-payrolls/AdvanceRnrAllotmentUseCase.ts
  - src/application/use-cases/land-acquisition/claims/AdvanceClaimWorkflowUseCase.ts
  - tests/unit/workflow/operational-spine-integration.test.ts
  - tests/unit/workflow/entitlement-spine-integration.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Project Master and Physical Possession state transitions execute exclusively through WorkflowSpineEngine."
    - "Possession workflow strictly enforces WGS84 geodesic perimeter closure <= 0.50m (DEC-35/BR-45) and Form-IV joint certification before SignedLocked."
    - "Compensation and R&R payrolls enforce Banker's Rounding (HALF_EVEN) and 4-signature anti-duplication before desk approval (BR-3)."
    - "Disbursement batch release validates the 4-way statutory convergence join (DEC-33/DEC-37) and appends to Form-D ledger (DEC-34)."
    - "Employment, PAF Census, and Colony Allotment enforce BR-1 (One Job per PAN), DEC-36/BR-46 (1 plot per PAF), and BR-2 (XOR burn)."
  artifacts:
    - "src/application/use-cases/project/AdvanceProjectWorkflowUseCase.ts handles M1 lifecycle."
    - "src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts handles M5 possession lifecycle."
    - "src/application/use-cases/payrolls/AdvanceCompensationPayrollUseCase.ts handles M4 payroll."
    - "src/application/use-cases/disbursement/AdvanceDisbursementUseCase.ts handles M8 disbursement convergence."
    - "src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts handles M6 employment."
    - "tests/unit/workflow/operational-spine-integration.test.ts and tests/unit/workflow/entitlement-spine-integration.test.ts pass 100%."
---

# Plan 7.3: Operational, Master & Entitlement Module Integration

<objective>
Wire the new workflow spine engine into the operational, master, and entitlement modules: Module 1 (`PROJECT_MASTER`), Module 5 (`POSSESSION`), Module 4 (`COMPENSATION_PAYROLL`), Module 8 (`DISBURSEMENT`), Module 6 (`EMPLOYMENT_APP`), Module 7 (`PAF_CENSUS`), Module 9 (`RNR_ALLOTMENT`), and Module 3 (`CLAIMS`). Enforce statutory gates including geodesic boundary closure, 4-way convergence join, Form-D ledger append-only guarantees, one job per PAN, and one colony plot per PAF.

Purpose: Bridge real operational modules to `WorkflowSpineEngine`, replacing legacy `TaskWorkflowEngine` dispatchers with the single-writer spine while preserving non-negotiable legal and financial invariants.
Output: 9 integration use cases, domain guard attachments, and comprehensive integration unit tests.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/phases/7/01-PLAN.md
- .gsd/phases/7/02-PLAN.md
- .agent-memory/decisions.md (DEC-33, DEC-34, DEC-35, DEC-36, DEC-37)
- .agent-memory/business-rules.md (BR-1, BR-2, BR-3, BR-45, BR-46, BR-47, BR-48)
- src/core/workflow/spine/engine.ts
- src/modules/disbursement/services/ConvergenceGate.ts
- src/domain/services/possession/BoundaryDemarcationService.ts
</context>

<tasks>

<task type="auto">
  <name>Integrate Operational & Master Modules (PROJECT_MASTER, POSSESSION) with Spine Engine</name>
  <files>
    src/application/use-cases/project/AdvanceProjectWorkflowUseCase.ts
    src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts
    tests/unit/workflow/operational-spine-integration.test.ts
  </files>
  <action>
    Wire Module 1 and Module 5 lifecycles to `WorkflowSpineEngine`:
    1. In `AdvanceProjectWorkflowUseCase.ts`:
       - Handle `PROJECT_MASTER` transitions (`Draft` -> `ReviewPending` -> `Approved` -> `Active` -> `Closed`).
       - Gate transition to `Approved` on project baseline validation (area and financial caps locked).
       - Enforce user authorization via `hasRole(user, 'GENERAL_MANAGER')` or tier permissions.
    2. In `AdvancePossessionWorkflowUseCase.ts`:
       - Handle `POSSESSION` transitions (`PendingSurvey` -> `SurveyScheduled` -> `PillarsErected` -> `GeodesicValidated` -> `JointInspectionPending` -> `SignedCollector` -> `SignedProjectOfficer` -> `SignedLocked`).
       - Gate `GeodesicValidated` using `GeodesicDemarcationGuard` which invokes `BoundaryDemarcationService.calculateClosureError()`: strictly enforce $\Delta_{\text{closure}} \le 0.50\text{ m}$ (DEC-35/BR-45) and GPS accuracy $\le 3.0\text{ m}$.
       - Gate `SignedLocked` on dual statutory signatures (Form-IV joint certificate: Mine Manager + Competent Authority).
       - Check active encroachments via `PrismaEncroachmentRepository` (BR-47).
    3. Write unit tests in `tests/unit/workflow/operational-spine-integration.test.ts` verifying:
       - Baseline cap gating on Project Master.
       - Perimeter closure failure ($> 0.50\text{ m}$) blocks transition to `GeodesicValidated`.
       - Dual signatures required to reach `SignedLocked`.

    AVOID: Permitting possession lock without verified closure error calculation.
    USE: `BoundaryDemarcationService` domain math and `WorkflowSpineEngine.executeTransition()`.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/operational-spine-integration.test.ts
  </verify>
  <done>
    Project Master and Possession transitions operate through `WorkflowSpineEngine`; geodetic tolerance $\le 0.50\text{ m}$ strictly enforced.
  </done>
</task>

<task type="auto">
  <name>Integrate Entitlement & Payroll Modules (COMPENSATION_PAYROLL, RNR_PAYROLL, DISBURSEMENT)</name>
  <files>
    src/application/use-cases/payrolls/AdvanceCompensationPayrollUseCase.ts
    src/application/use-cases/rnr-payrolls/AdvanceRnrPayrollUseCase.ts
    src/application/use-cases/disbursement/AdvanceDisbursementUseCase.ts
    tests/unit/workflow/entitlement-spine-integration.test.ts
  </files>
  <action>
    Wire financial, payroll, and disbursement workflows to `WorkflowSpineEngine`:
    1. In `AdvanceCompensationPayrollUseCase.ts` and `AdvanceRnrPayrollUseCase.ts`:
       - Manage payroll state machine transitions (`Draft` -> `LineCalculated` -> ... -> `DeskApproved` -> `BatchFormed` -> `PaidDisbursed`).
       - Enforce Banker's Rounding (`ROUND_HALF_EVEN`) to 2 decimal places using `decimal.js`.
       - Enforce BR-3 single-payment double-pay prevention and 4-signature anti-duplication certificate before `DeskApproved`.
    2. In `AdvanceDisbursementUseCase.ts`:
       - Manage disbursement batch lifecycle (`Draft` -> `BatchGenerated` -> `PillarsConverged` -> `Released` -> `Settled`).
       - Gate `PillarsConverged` using `ConvergenceJoinGuard` invoking `ConvergenceGate.evaluate()`:
         - Pillar 1: Award Verified (`payroll.compensation_payroll.status = 'DESK_APPROVED'`).
         - Pillar 2: Claim Payment Eligible (`claims.form_i_claim.status = 'APPROVED'`).
         - Pillar 3: Physical Possession Taken (`possession.record.status = 'SIGNED_LOCKED'` AND zero active encroachments, DEC-37/BR-47).
         - Pillar 4: PAF Census Locked (`paf.paf_family` locked).
       - Gate `Released`: compile bank batch transmission CSV and write append-only records to `disbursement.form_d_ledger` with SHA-256 idempotency key (DEC-34).
       - Execute BR-2 XOR burn (`AREA_EXHAUSTED_MONETARY`) when monetary compensation option is elected.
    3. Add integration tests to `tests/unit/workflow/entitlement-spine-integration.test.ts` verifying:
       - 4-way convergence failure when any pillar is missing or active encroachment exists.
       - Successful release generates Form-D ledger row with unique idempotency key.
       - Re-executing release returns existing ledger entry idempotently.

    AVOID: Allowing batch release if Pillar 3 has active encroachment or missing possession certificate.
    USE: `ConvergenceGate.assertConverged()` and `FormDLedgerService.recordDisbursement()`.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/entitlement-spine-integration.test.ts
  </verify>
  <done>
    Payroll and disbursement pipelines advance through spine; convergence join and Form-D ledger immutability hold.
  </done>
</task>

<task type="auto">
  <name>Integrate Citizen & Social Modules (EMPLOYMENT_APP, PAF_CENSUS, RNR_ALLOTMENT, CLAIMS)</name>
  <files>
    src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts
    src/application/use-cases/paf/AdvancePafCensusWorkflowUseCase.ts
    src/application/use-cases/rnr-payrolls/AdvanceRnrAllotmentUseCase.ts
    src/application/use-cases/land-acquisition/claims/AdvanceClaimWorkflowUseCase.ts
    tests/unit/workflow/entitlement-spine-integration.test.ts
  </files>
  <action>
    Wire social and citizen-facing modules to `WorkflowSpineEngine`:
    1. In `AdvanceEmploymentWorkflowUseCase.ts`:
       - Manage employment workflow (`Draft` -> `NomineePooled` -> ... -> `Appointed` -> `JobSerialLocked`).
       - Gate `OneJobPerPanCleared` on BR-1 "One Job per PAN" lifetime check (query `disbursement.entitlement_ledger` for `JOB_CONSUMED`).
       - Gate `JobSerialLocked` on atomic allocation of `JOB/<proj_cd>/<seq>` under project row-lock (BR-7).
    2. In `AdvancePafCensusWorkflowUseCase.ts`:
       - Manage PAF Census lifecycle (`Draft` -> `EnumerationStarted` -> ... -> `FinalCensusApproved` -> `Locked`).
       - Enforce displaced vs affected homestead classification (DEC-36/BR-46).
       - Enforce resolution of all citizen objections before `FinalCensusApproved`.
    3. In `AdvanceRnrAllotmentUseCase.ts`:
       - Manage colony plot allotment lifecycle (`Draft` -> ... -> `Sanctioned` -> `PossessionGiven`).
       - Enforce strict 1-plot-per-displaced-PAF invariant (`rnr.colony_plot`, DEC-36/BR-46) before `Sanctioned`.
    4. In `AdvanceClaimWorkflowUseCase.ts`:
       - Manage Form-I claim lifecycle (`Draft` -> `CitizenSubmitted` -> `TallyMatched` -> `TitleScrutinyPending` -> ... -> `ApprovedForCompensation`).
       - Enforce first-write-wins title scrutiny (BR-31): update `land_owner.pan_hash` and `pan_last4` in place upon title approval without duplicates.
       - Enforce heir scrutiny guard for inherited claims.
    5. Add tests in `tests/unit/workflow/entitlement-spine-integration.test.ts` asserting:
       - Duplicate employment appointment for same PAN is rejected fail-closed.
       - Duplicate plot allotment to same PAF family is rejected with `FAMILY_ALREADY_ALLOTTED`.
       - Title scrutiny updates owner PAN hash and locks share register slice.

    AVOID: Allowing non-displaced families (land loss only) to receive colony housing allotments.
    USE: Pure domain rules from `RnrEntitlementCalculationService` and `ClaimTallyService`.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/entitlement-spine-integration.test.ts
  </verify>
  <done>
    Employment, PAF census, R&R allotment, and Claims advance via spine; statutory invariants BR-1, BR-31, and BR-46 verified.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] Project Master and Possession execute transitions through `WorkflowSpineEngine`.
- [ ] Geodesic demarcation perimeter closure $\le 0.50\text{ m}$ is enforced before possession validation.
- [ ] 4-Way statutory convergence join and Form-D ledger immutability are verified in disbursement.
- [ ] One Job per PAN (BR-1) and One Plot per Displaced PAF (BR-46) invariants hold.
- [ ] All unit tests in `tests/unit/workflow/operational-spine-integration.test.ts` and `tests/unit/workflow/entitlement-spine-integration.test.ts` pass.
</verification>

<success_criteria>
- [ ] All 3 tasks verified passing.
- [ ] 100% of operational and entitlement modules operate through the unified spine.
- [ ] Zero raw SQL queries outside repositories (DEC-2).
</success_criteria>
