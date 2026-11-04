---
phase: 9
plan: "01"
wave: 1
depends_on: []
files_modified:
  - src/application/use-cases/land-acquisition/TriggerM3ClaimsUseCase.ts
  - src/app/api/land-acquisition/proposals/[id]/trigger-m3/route.ts
  - src/shared/components/coalrr/proposals/StatutoryDeclarationDialog.tsx
  - src/modules/land-acquisition/components/sections/ProposalHeaderBar.tsx
autonomous: true
user_setup: []

must_haves:
  truths:
    - "When proposal reaches statutory milestone (GazetteS9Published for CBA, Sec19Published for RFCTLARR, DeedExecuted for DP), Area-level users can trigger M3 claims availability."
    - "Statutory declaration dialog verifies land vesting and computes eligible plots under Contract C3 and BR-9 (acq_status != 'DROPPED', annexure_state != 'B', available_area > 0)."
    - "Trigger execution atomically marks eligible plots as PUBLISHED, captures satellite freeze snapshot, creates claims publication notice, and spawns parallel PAF census."
  artifacts:
    - "src/application/use-cases/land-acquisition/TriggerM3ClaimsUseCase.ts implements atomic statutory validation, plot release, satellite freeze capture, and outbox event dispatch."
    - "src/app/api/land-acquisition/proposals/[id]/trigger-m3/route.ts guards route with canonical role/permission check (hasPermission('claim.trigger_m3') or Area roles)."
    - "src/shared/components/coalrr/proposals/StatutoryDeclarationDialog.tsx renders statutory confirmation modal with plot eligibility tally and declaration checkbox."
---

# Plan 9.01: M2 Statutory Trigger & Claims Availability Dialog

<objective>
Implement the Area-level statutory trigger and declaration dialog bridging Module 2 (Land Acquisition Proposals) to Module 3 (Claims & Share Register). When an acquisition proposal reaches its statutory vesting state (CBA Mode 1: `GazetteS9Published`, RFCTLARR Mode 2: `Sec19Published`, Direct Purchase Mode 6: `DeedExecuted`), authorized Area officers (`AreaLandOfficer`, `AreaGeneralManager`, `Admin`) can review and confirm statutory land vesting in a dedicated declaration dialog. On confirmation, eligible plots satisfying Contract C3 and BR-9 are released (`acq_status = 'PUBLISHED'`), the baseline satellite freeze is captured, claims publication record is initialized, and the parallel PAF census lifecycle (M6) is spawned via EventBus.

Purpose: Enforce statutory compliance before displaced citizens can file claims, guaranteeing no premature intake, excluding non-claimable Annexure B or dropped plots, and establishing immutable GIS and publication baselines.
Output: Clean Architecture UseCase `TriggerM3ClaimsUseCase`, guarded API route `POST /api/land-acquisition/proposals/[id]/trigger-m3`, and UI component `StatutoryDeclarationDialog.tsx` integrated into `ProposalHeaderBar.tsx`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 9 requirements)
- .agent-memory/decisions.md (DEC-2, DEC-3, DEC-6, DEC-38, DEC-40)
- .agent-memory/business-rules.md (BR-9, BR-17, BR-23, BR-34)
- docs/module-data-contracts.md (Contract C3, C4, C15)
- src/core/workflow/config/workflow-states.config.ts
- src/core/authorization/utils/auth-user-guards.ts
- src/modules/land-acquisition/components/sections/ProposalHeaderBar.tsx
</context>

<tasks>

<task type="auto">
  <name>Author TriggerM3ClaimsUseCase and Guarded API Route</name>
  <files>
    src/application/use-cases/land-acquisition/TriggerM3ClaimsUseCase.ts
    src/app/api/land-acquisition/proposals/[id]/trigger-m3/route.ts
  </files>
  <action>
    1. In `src/application/use-cases/land-acquisition/TriggerM3ClaimsUseCase.ts`:
       - Implement `IUseCase<TriggerM3ClaimsDTO, TriggerM3ClaimsResult>` wrapped in `runInTransaction`.
       - Validate proposal existence and verify that `overall_status` matches statutory vesting milestone:
         - Mode 1 (CBA): `WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED`
         - Mode 2 (RFCTLARR): `WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED`
         - Mode 6 (Direct Purchase): `WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED`
         - If proposal is in an earlier state, fail loud with `PROPOSAL_NOT_STATUTORILY_VESTED`.
       - Query active plot schedules for `proposal_id`:
         - Filter eligible plots under Contract C3 / BR-9: `del_ts IS NULL`, `acq_status NOT IN ('DROPPED')`, `annexure_state != 'B'`, and `available_area > 0`.
         - Count dropped plots and Annexure B plots for audit summary.
         - Update all eligible plot schedules to `acq_status = 'PUBLISHED'`, updating `updt_ts` and `updt_by`.
       - Capture baseline satellite freeze snapshot in `master.satellite_freeze`:
         - Set `freeze_dt = NOW()`, `notification_type = (mode === 1 ? 'SECTION_9' : mode === 2 ? 'SECTION_19' : 'DEED_EXECUTION')`, `proj_cd = proposal.proj_cd`, `proposal_id = proposal.proposal_id`, `created_by = actor`.
       - Create or update publication record in `claims.notification_publication` (or document_instance context):
         - Set `status = 'PUBLISHED'`, `publication_dt = NOW()`, `is_window_clear = false`.
       - Emit domain events to EventBus outbox:
         - `ACQUISITION_NOTIFIED`: triggers parallel M6 PAF census initialization.
         - `PLOTS_RELEASED_TO_M3`: triggers downstream share register and citizen notification streams.
       - Dispatch background job `syncChecklistContext` via `JobDispatcherService` to update checklist compliance.
    2. In `src/app/api/land-acquisition/proposals/[id]/trigger-m3/route.ts`:
       - Wrap with `authorizeApi(['claim.trigger_m3', 'proposal.forward', '*'])`.
       - Fallback role check: verify `hasAnyRole(user, ['AreaLandOfficer', 'AreaGeneralManager', 'Admin', 'Super Administrator'])` using canonical guards `@/core/authorization/utils/auth-user-guards`.
       - Handle GET request to return eligibility preview (total plots, dropped count, Annexure B count, eligible plot count, statutory state verified).
       - Handle POST request to execute `TriggerM3ClaimsUseCase`.

    AVOID: Allowing Annexure B plots or dropped plots into M3 publication.
    USE: Canonical guards, database transactions via `runInTransaction`, and strongly typed constants from `module-codes.config.ts` and `workflow-states.config.ts`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `TriggerM3ClaimsUseCase` and API route compile cleanly with zero TypeScript errors and implement atomic transaction boundary with Contract C3 / BR-9 filtering.
  </done>
</task>

<task type="auto">
  <name>Author StatutoryDeclarationDialog and Integrate in ProposalHeaderBar</name>
  <files>
    src/shared/components/coalrr/proposals/StatutoryDeclarationDialog.tsx
    src/modules/land-acquisition/components/sections/ProposalHeaderBar.tsx
  </files>
  <action>
    1. Create `src/shared/components/coalrr/proposals/StatutoryDeclarationDialog.tsx`:
       - Use shadcn/ui Dialog, Button, Alert, Checkbox, and Badge components.
       - Props: `proposalId: string`, `proposalCode: string`, `modeId: number`, `currentState: string`, `open: boolean`, `onOpenChange: (open: boolean) => void`, `onSuccess: () => void`.
       - Fetch eligibility summary from `GET /api/land-acquisition/proposals/[id]/trigger-m3`:
         - Displays mode badge (CBA S.9, RFCTLARR S.19, DP Registered Deed).
         - Summary grid: Total Proposal Plots, Dropped Plots (Excluded), Annexure B Plots (Excluded, Prior Vested), and Eligible Plots for M3 Claim Intake.
       - Statutory confirmation checkbox: "I hereby certify under statutory mandate that the Section 9 / Section 19 declaration has been published (or Deed executed), land has vested in the Central Govt / ECL, and the plot schedules above are certified eligible for citizen claims intake under Contract C3 / BR-9."
       - Primary CTA button "Confirm & Open M3 Claims Intake" (disabled until checkbox is checked).
       - Calls `POST /api/land-acquisition/proposals/[id]/trigger-m3`, displays success toast, and triggers `onSuccess`.
    2. In `src/modules/land-acquisition/components/sections/ProposalHeaderBar.tsx`:
       - Check user permissions via `useRole()` and `usePermission()`: `hasAnyRole(['AreaLandOfficer', 'AreaGeneralManager', 'Admin'])` or `hasPermission('claim.trigger_m3')`.
       - When proposal is in statutory state (`GazetteS9Published`, `Sec19Published`, or `DeedExecuted`), render a prominent button:
         `<Button variant="brand" size="sm" onClick={() => setIsStatutoryDialogOpen(true)}>Open M3 Claims</Button>`.
       - Render `<StatutoryDeclarationDialog>` conditionally.

    AVOID: Inline role checks like `user.role === 'admin'`. Use canonical `useRole` / `usePermission`.
    USE: Clean UI with accessible labels, loading spinners, and internationalized strings via `useAppTranslation`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `StatutoryDeclarationDialog.tsx` is authored and wired into `ProposalHeaderBar.tsx` with canonical permission checks and zero TypeScript compilation errors.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `TriggerM3ClaimsUseCase.ts` validates statutory state, filters out Annexure B / dropped plots, and captures satellite freeze.
- [ ] `POST /api/land-acquisition/proposals/[id]/trigger-m3` enforces canonical role/permission guards.
- [ ] `StatutoryDeclarationDialog.tsx` renders eligibility metrics and requires explicit statutory confirmation before execution.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Statutory trigger gate and UI dialog implemented end-to-end.
- [ ] Zero TypeScript regressions.
</success_criteria>
