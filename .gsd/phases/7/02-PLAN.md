---
phase: 7
plan: "02"
wave: 2
depends_on:
  - "01"
files_modified:
  - src/core/workflow/flows/projectMaster.flow.ts
  - src/core/workflow/flows/possession.flow.ts
  - src/core/workflow/flows/disbursement.flow.ts
  - src/core/workflow/flows/payroll.flow.ts
  - src/core/workflow/flows/employment.flow.ts
  - src/core/workflow/flows/paf.flow.ts
  - src/core/workflow/flows/rnr.flow.ts
  - src/core/workflow/flows/claims.flow.ts
  - src/core/workflow/flows/landAcquisition.flow.ts
  - src/core/workflow/flows/index.ts
  - src/core/workflow/spine/registry.ts
  - src/application/use-cases/workflow/spine/GetProcessUseCase.ts
  - src/application/use-cases/workflow/spine/GetAvailableRoutesUseCase.ts
  - src/application/use-cases/workflow/spine/CheckReadinessUseCase.ts
  - src/application/use-cases/workflow/spine/ClaimProcessUseCase.ts
  - src/application/use-cases/workflow/spine/GetWorkflowHistoryUseCase.ts
  - src/app/api/workflow/spine/process/route.ts
  - src/app/api/workflow/spine/route/route.ts
  - src/app/api/workflow/spine/readiness/route.ts
  - src/app/api/workflow/spine/inbox/route.ts
  - src/app/api/workflow/spine/claim/route.ts
  - src/app/api/workflow/spine/history/route.ts
  - tests/unit/workflow/flows.test.ts
  - tests/unit/workflow/spine-endpoints.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "All 10 modules across 11 discrete state machines (117 total states) are defined as compile-time typed static state graphs."
    - "Central Flow Registry (`FLOWS`) indexes and resolves state machines deterministically via `resolveFlow()` with zero fallback guessing."
    - "Derived workflow spine API endpoints (`/process`, `/route`, `/readiness`, `/inbox`, `/claim`, `/history`) provide clean, authorized, and validated access to workflow state."
    - "Route options provide clear forward/return paths, attached desk roles, and real-time gate evaluation."
  artifacts:
    - "src/core/workflow/flows/*.flow.ts define discrete machines for all 10 modules."
    - "src/core/workflow/spine/registry.ts exposes FLOWS map and resolveFlow() helper."
    - "src/application/use-cases/workflow/spine/*.ts implement application orchestration."
    - "src/app/api/workflow/spine/*/route.ts implement guarded Next.js route handlers."
    - "tests/unit/workflow/flows.test.ts and tests/unit/workflow/spine-endpoints.test.ts pass 100%."
---

# Plan 7.2: 10-Module Flow Definitions (117 States), Flow Registry & Derived Endpoints

<objective>
Define all 11 discrete state machines across 10 modules totaling 117 states in pure TypeScript flow definitions, assemble the Central Flow Registry (`FLOWS`), and expose the standard derived REST endpoints (`/api/workflow/spine/process`, `/route`, `/readiness`, `/inbox`, `/claim`, `/history`) following Clean Architecture.

Purpose: Eliminate database roundtrips to `workflow_states` and `workflow_transitions` by replacing dynamic table queries with compile-time validated state machines, while providing clean API interfaces for UI and services.
Output: 9 flow definition files, central registry, 5 application use cases, 6 App Router route handlers, and unit test suites.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/phases/7/01-PLAN.md
- src/core/workflow/spine/types.ts
- src/core/workflow/spine/engine.ts
- src/core/config/module-codes.config.ts
- src/core/authorization/middleware/authorize.ts
</context>

<tasks>

<task type="auto">
  <name>Author Static Flow Definitions for All 10 Modules (11 Machines, 117 States)</name>
  <files>
    src/core/workflow/flows/projectMaster.flow.ts
    src/core/workflow/flows/possession.flow.ts
    src/core/workflow/flows/disbursement.flow.ts
    src/core/workflow/flows/payroll.flow.ts
    src/core/workflow/flows/employment.flow.ts
    src/core/workflow/flows/paf.flow.ts
    src/core/workflow/flows/rnr.flow.ts
    src/core/workflow/flows/claims.flow.ts
    src/core/workflow/flows/landAcquisition.flow.ts
    src/core/workflow/flows/index.ts
    tests/unit/workflow/flows.test.ts
  </files>
  <action>
    Define strongly-typed static state machines conforming to `WorkflowStateMachine` across all modules:
    1. `projectMaster.flow.ts`: 5 states (`Draft`, `ReviewPending`, `Approved`, `Active`, `Closed`).
    2. `possession.flow.ts`: 9 states (`PendingSurvey`, `SurveyScheduled`, `PillarsErected`, `GeodesicValidated`, `JointInspectionPending`, `SignedCollector`, `SignedProjectOfficer`, `SignedLocked`, `Superseded`).
    3. `disbursement.flow.ts`: 7 states (`Draft`, `BatchGenerated`, `PillarsConverged`, `Released`, `Settled`, `Reversed`, `Archived`).
    4. `payroll.flow.ts`: 10 states for `COMPENSATION_PAYROLL` (`Draft`, `LineCalculated`, `AwardVerified`, `LegalScrutinyCleared`, `AntiDuplicationSigned`, `DeskApproved`, `BatchFormed`, `TransmittedBank`, `PaidDisbursed`, `Closed`).
    5. `employment.flow.ts`: 12 states for `EMPLOYMENT_APP` (`Draft`, `NomineePooled`, `OneJobPerPanCleared`, `ScrutinyPassed`, `MedicalScheduled`, `MedicalPassed`, `AppointmentLetterDrafted`, `DirectorPersonnelSanctioned`, `Appointed`, `JobSerialLocked`, `Rejected`, `ExhaustedMonetary`).
    6. `paf.flow.ts`: 11 states for `PAF_CENSUS` (`Draft`, `EnumerationStarted`, `SocioEconomicSurveyed`, `HomesteadClassified`, `DraftPublished`, `ObjectionPeriodOpen`, `ObjectionsDisposed`, `FinalCensusApproved`, `CardsIssued`, `Locked`, `Superseded`).
    7. `rnr.flow.ts`:
       - `RNR_PAYROLL`: 10 states (`Draft`, `EntitlementsCalculated`, `LineVerified`, `AntiDuplicationSigned`, `DeskApproved`, `BatchFormed`, `TransmittedBank`, `PaidDisbursed`, `Rejected`, `Closed`).
       - `RNR_ALLOTMENT`: 10 states (`Draft`, `PAFEligibilityVerified`, `DisplacedStatusConfirmed`, `ColonyPlotDrafted`, `PlotSelected`, `AllotmentOrderDrafted`, `Sanctioned`, `PossessionGiven`, `Closed`, `Cancelled`).
    8. `claims.flow.ts`: 8 states for `FORM_I_CLAIM` (`Draft`, `CitizenSubmitted`, `TallyMatched`, `TitleScrutinyPending`, `InquiryNoticeServed`, `InquiryCompleted`, `ApprovedForCompensation`, `Disputed`).
    9. `landAcquisition.flow.ts`:
       - `LAND_SCHEDULE_DP`: 7 states (`Draft`, `KhatianVerified`, `DCRateAdopted`, `NegotiationApproved`, `RegisteredDeedExecuted`, `CompensationPaid`, `ReleasedToM3`).
       - `LAND_SCHEDULE_RFCTLARR`: 14 states (`Draft`, `Sec4SiaInitiated`, `SiaReportSubmitted`, `Sec7SiaAppraised`, `Sec11PrelimNotified`, `Sec15ObjectionsHeard`, `Sec19DeclarationPublished`, `Sec21EnquiryHeld`, `Sec23AwardPassed`, `CmdSanctionPending`, `CmdSanctioned`, `DossierSealed`, `PossessionHandedOver`, `ReleasedToM3`).
       - `LAND_SCHEDULE_CBA`: 16 states (`Draft`, `Sec4ProspectingNotified`, `ProspectingReportApproved`, `Sec7IntentNotified`, `Sec8ObjectionsHeard`, `Sec9DeclarationPublished`, `Sec11VestingNotified`, `Sec13RecordPrepared`, `Sec14CompensationDetermined`, `AdministrativeApproval`, `CmdSanctioned`, `BoardApprovalPending`, `BoardApproved`, `DossierSealed`, `PossessionHandedOver`, `ReleasedToM3`).
    10. Write `tests/unit/workflow/flows.test.ts` verifying that each machine has valid edges, exactly 117 states total, no unreachable states, and canonical role assignments.

    AVOID: Magic string state names; export string union constants or enum objects per flow.
    USE: Canonical constants from `src/core/config/module-codes.config.ts`.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/flows.test.ts
  </verify>
  <done>
    All 11 state machines are created and tested; vitest confirms 117 states and valid transition topologies.
  </done>
</task>

<task type="auto">
  <name>Build Central Flow Registry (FLOWS) and Registry Resolver in src/core/workflow/spine/registry.ts</name>
  <files>
    src/core/workflow/spine/registry.ts
  </files>
  <action>
    Create the central registry linking module codes and modes to state machines:
    1. Export `FLOWS: Readonly<Record<string, WorkflowStateMachine>>`:
       - Map `MODULE_CODES.PROJECT_MASTER` -> `projectMasterFlow`
       - Map `MODULE_CODES.POSSESSION` -> `possessionFlow`
       - Map `MODULE_CODES.DISBURSEMENT` -> `disbursementFlow`
       - Map `MODULE_CODES.COMPENSATION_PAYROLL` -> `payrollFlow`
       - Map `MODULE_CODES.EMPLOYMENT_APP` -> `employmentFlow`
       - Map `MODULE_CODES.PAF_CENSUS` -> `pafCensusFlow`
       - Map `MODULE_CODES.RNR_PAYROLL` -> `rnrPayrollFlow`
       - Map `MODULE_CODES.RNR_ALLOTMENT` -> `rnrAllotmentFlow`
       - Map `MODULE_CODES.FORM_I_CLAIM` -> `claimsFlow`
       - Map `MODULE_CODES.LAND_SCHEDULE_DP` -> `landAcquisitionDPFlow`
       - Map `MODULE_CODES.LAND_SCHEDULE_RFCTLARR` -> `landAcquisitionRfctlarrFlow`
       - Map `MODULE_CODES.LAND_SCHEDULE_CBA` -> `landAcquisitionCbaFlow`
    2. Implement `resolveFlow(moduleCode: string, context?: { acqModeId?: number }): WorkflowStateMachine`:
       - Handle mode-specific routing for `MODULE_CODES.LAND_SCHEDULE` based on `acqModeId` (1 -> CBA, 2 -> RFCTLARR, 6 -> DP).
       - Throw typed `WorkflowFlowNotFoundError` if unmapped module or mode is supplied (fail loud).
    3. Export helper utilities: `getStateNode(flow, stateCode)`, `getAllowedTransitions(flow, currentState)`.
    
    AVOID: Silent fallback to default flow on unknown module codes.
    USE: Exact key lookup with explicit typed error on missing mappings.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/flows.test.ts
  </verify>
  <done>
    `FLOWS` registry deterministically maps all modules and acquisition modes; throws cleanly on unknown inputs.
  </done>
</task>

<task type="auto">
  <name>Implement Clean Architecture UseCases and Next.js Route Handlers for Derived Spine Endpoints</name>
  <files>
    src/application/use-cases/workflow/spine/GetProcessUseCase.ts
    src/application/use-cases/workflow/spine/GetAvailableRoutesUseCase.ts
    src/application/use-cases/workflow/spine/CheckReadinessUseCase.ts
    src/application/use-cases/workflow/spine/ClaimProcessUseCase.ts
    src/application/use-cases/workflow/spine/GetWorkflowHistoryUseCase.ts
    src/app/api/workflow/spine/process/route.ts
    src/app/api/workflow/spine/route/route.ts
    src/app/api/workflow/spine/readiness/route.ts
    src/app/api/workflow/spine/inbox/route.ts
    src/app/api/workflow/spine/claim/route.ts
    src/app/api/workflow/spine/history/route.ts
    tests/unit/workflow/spine-endpoints.test.ts
  </files>
  <action>
    Implement application layer use cases and presentation route handlers:
    1. Application Use Cases in `src/application/use-cases/workflow/spine/`:
       - `GetProcessUseCase`: retrieves `public.process` by entity type & ID; initializes if absent.
       - `GetAvailableRoutesUseCase`: returns allowed forward/return transitions, assigned desk roles, candidate users (via `UserScopeService`), and guard readiness flags.
       - `CheckReadinessUseCase`: evaluates statutory checklist status and document signature status for current state.
       - `ClaimProcessUseCase`: claims or unclaims process for current authenticated user.
       - `GetWorkflowHistoryUseCase`: queries ordered `public.workflow_action` timeline with user and attachment metadata.
    2. API Route Handlers in `src/app/api/workflow/spine/`:
       - `GET/POST /api/workflow/spine/process`: get current process or initialize.
       - `GET/POST /api/workflow/spine/route`: inspect routes or execute transition via `WorkflowSpineEngine`.
       - `GET /api/workflow/spine/readiness`: inspect prerequisite gate checklist items.
       - `GET /api/workflow/spine/inbox`: returns paged, filtered inbox items for user's assigned role and scope.
       - `POST /api/workflow/spine/claim`: claim or unclaim process row.
       - `GET /api/workflow/spine/history`: returns full audit trail.
       - All routes guarded by `authorizeApi()`, Zod validation via `safeParse()`, and standard JSON envelopes.
    3. Unit test suite `tests/unit/workflow/spine-endpoints.test.ts`:
       - Validates endpoint authorization, parameter validation, and expected responses.

    AVOID: Placing domain logic inside route handlers; route handlers must delegate to Use Cases (DEC-2).
    USE: Canonical guard `authorizeApi()`, Zod `.strict()` schemas, and Result<T,E> pattern.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/spine-endpoints.test.ts
  </verify>
  <done>
    All 6 derived spine endpoints are fully functional, guarded by authorization, and verified with unit tests.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] 11 flow definitions compile with 117 states and valid transition edges.
- [ ] `resolveFlow()` resolves every module and acquisition mode deterministically.
- [ ] All 6 derived spine endpoints respond to authorized requests.
- [ ] Both test suites `tests/unit/workflow/flows.test.ts` and `tests/unit/workflow/spine-endpoints.test.ts` pass.
</verification>

<success_criteria>
- [ ] All 3 tasks verified passing.
- [ ] Static flows cover 100% of the 10 platform modules.
- [ ] API routes conform strictly to Clean Architecture (DEC-2, DEC-16).
</success_criteria>
