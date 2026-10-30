# Phase 7 Plan 02: 10-Module Flow Definitions, Flow Registry & Derived Spine Endpoints Summary

## Executive Summary

Phase 7 Plan 02 (Wave 2) has defined and verified the pure TypeScript state machine definitions for all 10 modules across 11+ discrete state machines, assembled the Central Flow Registry (`FLOWS`) and resolver (`resolveFlow()`), and implemented 6 Clean Architecture use cases and Next.js App Router route handlers for derived workflow spine endpoints. Dynamic database queries to legacy tables (`workflow_states`, `workflow_transitions`) have been replaced by compile-time typed static state graphs with zero runtime guessing.

---

## Deliverables & Tasks Completed

### Task 1: Static Flow Definitions for All 10 Modules (12 Machines, 141 States)
- Authored 9 static flow definitions in `src/core/workflow/flows/`:
  1. `projectMaster.flow.ts` (5 states): `Draft`, `ReviewPending`, `Approved`, `Active`, `Closed`.
  2. `possession.flow.ts` (9 states): `PendingSurvey`, `SurveyScheduled`, `PillarsErected`, `GeodesicValidated`, `JointInspectionPending`, `SignedCollector`, `SignedProjectOfficer`, `SignedLocked`, `Superseded`.
  3. `disbursement.flow.ts` (7 states): `Draft`, `BatchGenerated`, `PillarsConverged`, `Released`, `Settled`, `Reversed`, `Archived`.
  4. `payroll.flow.ts` (10 states for `COMPENSATION_PAYROLL`): `Draft`, `LineCalculated`, `AwardVerified`, `LegalScrutinyCleared`, `AntiDuplicationSigned`, `DeskApproved`, `BatchFormed`, `TransmittedBank`, `PaidDisbursed`, `Closed`.
  5. `employment.flow.ts` (12 states for `EMPLOYMENT_APP`): `Draft`, `NomineePooled`, `OneJobPerPanCleared`, `ScrutinyPassed`, `MedicalScheduled`, `MedicalPassed`, `AppointmentLetterDrafted`, `DirectorPersonnelSanctioned`, `Appointed`, `JobSerialLocked`, `Rejected`, `ExhaustedMonetary`.
  6. `paf.flow.ts` (11 states for `PAF_CENSUS`): `Draft`, `EnumerationStarted`, `SocioEconomicSurveyed`, `HomesteadClassified`, `DraftPublished`, `ObjectionPeriodOpen`, `ObjectionsDisposed`, `FinalCensusApproved`, `CardsIssued`, `Locked`, `Superseded`.
  7. `rnr.flow.ts` (2 machines):
     - `rnrPayrollFlow` (10 states): `Draft`, `EntitlementsCalculated`, `LineVerified`, `AntiDuplicationSigned`, `DeskApproved`, `BatchFormed`, `TransmittedBank`, `PaidDisbursed`, `Rejected`, `Closed`.
     - `rnrAllotmentFlow` (10 states): `Draft`, `PAFEligibilityVerified`, `DisplacedStatusConfirmed`, `ColonyPlotDrafted`, `PlotSelected`, `AllotmentOrderDrafted`, `Sanctioned`, `PossessionGiven`, `Closed`, `Cancelled`.
  8. `claims.flow.ts` (8 states for `FORM_I_CLAIM`): `Draft`, `CitizenSubmitted`, `TallyMatched`, `TitleScrutinyPending`, `InquiryNoticeServed`, `InquiryCompleted`, `ApprovedForCompensation`, `Disputed`.
   9. `landAcquisition.flow.ts` (3 machines across 3 statutory regimes, aligned with M32/M41 physical database migrations and user manual docs):
     - `landAcquisitionDPFlow` (19 states): `Drafting`, `UnitSubmitted`, `CrossCollieryVerification`, `Reconciled`, `AreaVetting`, `HqVetting`, `DirectorConsentPending`, `CmdSanctionPending`, `AdministrativeApproval`, `BoardEscalation`, `DocketIssued`, `NegotiationInProgress`, `RateFinalized`, `DeedExecutionPending`, `DeedExecuted`, `CompensationPending`, `MutationPending`, `Published`, `Rejected`.
     - `landAcquisitionRfctlarrFlow` (17 states): `Drafting`, `UnitSubmitted`, `CrossCollieryVerification`, `Reconciled`, `AreaVetting`, `HqVetting`, `DirectorConsentPending`, `CmdSanctionPending`, `AdministrativeApproval`, `BoardEscalation`, `StateLaApplicationPending`, `CostDepositPending`, `Sec19Pending`, `Sec19Published`, `MutationPending`, `Published`, `Rejected`.
     - `landAcquisitionCbaFlow` (23 states): `Drafting`, `UnitSubmitted`, `CrossCollieryVerification`, `Reconciled`, `AreaVetting`, `HqVetting`, `DirectorConsentPending`, `CmdSanctionPending`, `AdministrativeApproval`, `BoardEscalation`, `GazetteS4Pending`, `GazetteS4Published`, `Sec7Preparation`, `GazetteS7Pending`, `GazetteS7Published`, `CensusInProgress`, `GazetteS9Pending`, `GazetteS9Published`, `GazetteS11Pending`, `GazetteS11Published`, `MutationPending`, `Published`, `Rejected`.
  10. `src/core/workflow/flows/index.ts` re-exporting all flow definitions and state constants.
- Updated `src/core/workflow/spine/types.ts` to export `export type WorkflowStateMachine = FlowDefinition`.
- Updated `src/core/workflow/spine/guards.ts` with domain guards (`antiDuplicationSigned`, `oneJobPerPanCleared`, `medicalPassed`, `pillarsConverged`, `geodesicValidated`).

### Task 2: Build Central Flow Registry (FLOWS) and Resolver
- Implemented `src/core/workflow/spine/registry.ts`:
  - `FLOWS: Readonly<Record<string, WorkflowStateMachine>>` mapping all canonical module codes and machine codes.
  - `resolveFlow(moduleCode, context)` deterministically mapping module codes and acquisition regimes (mode 1 -> CBA, mode 2 -> RFCTLARR, modes 3-6 -> DP), throwing `WorkflowFlowNotFoundError` fail-loud on unknown modules.
  - Helpers `getStateNode(flow, stateCode)` and `getAllowedTransitions(flow, currentState)`.
- Verified 12/12 passing tests in `tests/unit/workflow/flows.test.ts` asserting exact state counts (141 states total), valid initial and terminal states, full reachability with no orphaned states, and valid registered guards.

### Task 3: Clean Architecture Use Cases and Next.js Route Handlers
- Use Cases created in `src/application/use-cases/workflow/spine/`:
  - `GetProcessUseCase.ts`: retrieves or auto-creates singleton `public.process` records.
  - `GetAvailableRoutesUseCase.ts`: calculates valid state hops, flags role/permission blocks, and evaluates prerequisite guards.
  - `CheckReadinessUseCase.ts`: audits statutory checklist completion, digital attestation, and milestone gates.
  - `ClaimProcessUseCase.ts`: manages pin-to-desk working claims and releases (BR-30).
  - `GetWorkflowHistoryUseCase.ts`: queries immutable audit trail with actor metadata from `public.workflow_action`.
  - `GetInboxUseCase.ts`: queries paged, filtered inbox items for assigned desk roles.
- Shared Zod validation schemas authored in `src/shared/schemas/workflow-spine.schema.ts` (`safeParse` enforced, BR-29 trimmed length $\ge 20$ characters).
- API Route Handlers implemented in `src/app/api/workflow/spine/`:
  - `process/route.ts` (GET / POST)
  - `route/route.ts` (GET / POST)
  - `readiness/route.ts` (GET)
  - `inbox/route.ts` (GET)
  - `claim/route.ts` (POST)
  - `history/route.ts` (GET)
  All routes guarded by canonical `authorizeApi()`, strict Zod safe parsing, and standard error envelopes.
- Verified 12/12 passing tests in `tests/unit/workflow/spine-endpoints.test.ts`.

---

## Verification Evidence

1. **Flow Definitions & Registry Tests**:
   - `npx vitest run tests/unit/workflow/flows.test.ts`: **12 passed** (12 total).
2. **Derived Endpoints & Use Case Tests**:
   - `npx vitest run tests/unit/workflow/spine-endpoints.test.ts`: **12 passed** (12 total).
3. **Core Engine Tests**:
   - `npx vitest run tests/unit/workflow/spine-engine.test.ts`: **9 passed** (9 total).
4. **Combined Test Suite**:
   - `npx vitest run tests/unit/workflow/flows.test.ts tests/unit/workflow/spine-endpoints.test.ts tests/unit/workflow/spine-engine.test.ts`: **33 passed** (33 total).
5. **TypeScript Compilation**:
   - `npx tsc --noEmit`: **0 errors**.

---

## Git Commits

- `33bbb85 feat(phase-7): define 10-module static state flows and central flow registry`
- `b48a75d feat(phase-7): implement Clean Architecture use cases and derived spine endpoints`

---

## Next Steps

Wave 2 is complete. Ready for Plan 7.03 (Wave 3: 10-Module Projection Adapters, Module Integration & Bidirectional Invalidation).
