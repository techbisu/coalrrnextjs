---
phase: 6
plan: "02"
wave: 1
depends_on: []
files_modified:
  - tests/unit/audit/m1-m2-audit-m2-workflow.test.ts
  - docs/audit/m1-m2-code-audit-report.md
autonomous: true
user_setup: []

must_haves:
  truths:
    - "TaskWorkflowEngine, RoutingActionService, and TransitionRouter are audited across CBA, RFCTLARR, and DP regimes for forward/return correctness and missing transitions."
    - "Apex Sanction gates (SealDossierUseCase, CR4/DEC-9 dossier seals) and Gazette/Milestone publishing via EDX exchanges are audited for unrecorded or blocked states."
    - "The M2->M3 hand-off where published proposals release plots for claims in M3 (plot_schedule, annexure_state = 'B', claim availability triggers) is verified in code."
    - "Any workflow dead-ends, permission mismatches, or missing M3 plot activation triggers are cataloged in docs/audit/m1-m2-code-audit-report.md."
  artifacts:
    - "tests/unit/audit/m1-m2-audit-m2-workflow.test.ts tests workflow state transitions, apex seal triggers, and M3 plot availability queries."
    - "docs/audit/m1-m2-code-audit-report.md updated with workflow, sanction, and M3 hand-off findings."
---

# Plan 6.2: M2 Workflow FSM, Gating, Apex Sanction & M3 Claim Availability Audit

<objective>
Perform an exhaustive code-level inspection of Module 2 workflow state transitions, desk task routing, apex sanctions, dossier sealing, and statutory gazette/milestone publishing across CBA Act 1957, RFCTLARR 2013, and Direct Purchase regimes. Verify the exact mechanism and database state that releases plots for claims in Module 3 (Form-I claims).

Purpose: Discover whether users can advance proposals through all review desks to final published status without artificial blocks, and confirm that published plots are correctly recognized and queryable by the Module 3 claim intake engine.
Output: Automated workflow audit test suite and comprehensive analysis in docs/audit/m1-m2-code-audit-report.md.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- .agent-memory/business-rules.md (BR-8, BR-9, BR-13, BR-21, BR-22)
- .agent-memory/decisions.md (DEC-4, DEC-9, DEC-11, DEC-21)
- src/core/workflow/TaskWorkflowEngine.ts
- src/core/workflow/services/RoutingActionService.ts
- src/core/workflow/services/TransitionRouter.ts
- src/core/workflow/services/SealDossierUseCase.ts
- src/core/workflow/guards/EdxOutcomeGuard.ts
- src/core/workflow/guards/ChecklistFullySatisfiedGuard.ts
- src/app/api/workflow/transition/route.ts
- src/app/api/workflow/routing-action/route.ts
- src/app/api/proposals/[id]/milestones/route.ts
- src/app/api/edx/exchanges/route.ts
- src/app/api/claims/route.ts
- src/modules/claims/services/ShareMatchService.ts
- scripts/walks/m2-walk.ts
</context>

<tasks>

<task type="auto">
  <name>Code-Level Audit of Multi-Regime Workflow FSM & Desk Routing (CBA, RFCTLARR, DP)</name>
  <files>
    tests/unit/audit/m1-m2-audit-m2-workflow.test.ts
    docs/audit/m1-m2-code-audit-report.md
  </files>
  <action>
    Deeply inspect workflow state machine definitions and transition services across all 3 regimes:
    1. Inspect public.workflow_states and public.workflow_transitions topologies loaded by TaskWorkflowEngine and TransitionRouter.ts:
       - Mode 1 (CBA): Drafting -> UnitSubmitted -> CrossCollieryVerification -> AreaVetting -> HqVetting -> CmdSanctionPending -> AdministrativeApproval -> GazetteS4Pending -> GazetteS7Pending -> GazetteS9Pending -> GazetteS11Pending -> Published.
       - Mode 6 (DP): Drafting -> UnitSubmitted -> AreaVetting -> HqVetting -> CmdSanctionPending -> AdministrativeApproval -> DocketIssued -> NegotiationInProgress -> RateFinalized -> DeedExecutionPending -> CompensationPending -> MutationPending -> Published.
       - Mode 2 (RFCTLARR): Drafting -> UnitSubmitted -> AreaVetting -> HqVetting -> CmdSanctionPending -> AdministrativeApproval -> StateLaApplicationPending -> CostDepositPending -> Sec19Pending -> Sec19Published -> MutationPending -> Published.
    2. Inspect RoutingActionService.ts:
       - Validate Forward and Return actions, role checking via canonical auth guards (auth-user-guards), and target user assignment.
       - Check Return actions: verify that returning a proposal correctly clears or invalidates downstream task proofs (WorkflowReturnInvalidationService.ts) and does not permanently orphan or lock the dossier.
       - Check whether any role-hierarchy mismatch or missing required_permission silently returns 403 or blocks transition.
    3. Write tests/unit/audit/m1-m2-audit-m2-workflow.test.ts covering:
       - Valid transition pathways for CBA, DP, and RFCTLARR.
       - Forward/return action gate logic and role validation.
    4. Record all identified routing issues, missing transition definitions, or unwanted blockers in docs/audit/m1-m2-code-audit-report.md.

    AVOID: Relying on hardcoded transition lists in UI components; check DB-driven FSM resolver.
    USE: Canonical auth guards and TaskWorkflowEngine transition Phase methods.
  </action>
  <verify>
    npx vitest run tests/unit/audit/m1-m2-audit-m2-workflow.test.ts
  </verify>
  <done>
    FSM routing audit tests pass; gap report updated with workflow transition analysis for all 3 regimes.
  </done>
</task>

<task type="auto">
  <name>Code-Level Audit of Apex Sanction, Milestone Publishing & M3 Plot Claim Availability Hand-off</name>
  <files>
    tests/unit/audit/m1-m2-audit-m2-workflow.test.ts
    docs/audit/m1-m2-code-audit-report.md
  </files>
  <action>
    Deeply inspect the apex sanction stage, statutory gazette milestones, and plot claim hand-off to Module 3:
    1. Inspect SealDossierUseCase.ts:
       - Verify CR4/DEC-9 dossier sealing when entering CmdSanctionPending / AdministrativeApproval.
       - Check BR-21: Dossier seal requires non-empty submissions and documents. Does an empty checklist prevent legitimate apex progression if no checklist items were mandatory?
       - Verify that post-sanction mutations are blocked while viewing or progressing.
    2. Inspect Gazette & Milestone Publishing:
       - Inspect EdxOutcomeGuard.ts, EdxWalkGate.ts, and src/app/api/edx/exchanges/route.ts.
       - Verify how gazette references (S4, S7, S9, S11 for CBA; Sec19 for RFCTLARR; Deed & Mutation for DP) are recorded in acq_proposal table.
       - Check if the terminal transition to 'Published' / 'APPROVED' properly closes process_instance.
    3. Inspect M3 Plot Claim Availability:
       - In Module 3 (src/app/api/claims/, src/modules/claims/services/ShareMatchService.ts, src/shared/schemas/claim.schema.ts):
         - How does a citizen or clerk select a plot for a Form-I claim?
         - Does the query check acq_proposal.workflow_state == 'Published' / 'APPROVED'?
         - Does it check plot_schedule.acq_status or annexure_state ('B') or is_available_for_claim?
         - Does any missing trigger fail to set plot availability upon proposal publishing?
    4. Add unit test assertions in tests/unit/audit/m1-m2-audit-m2-workflow.test.ts testing:
       - Dossier seal behavior during apex approval.
       - Plot claim eligibility criteria matching published proposal plot schedules.
    5. Complete docs/audit/m1-m2-code-audit-report.md with an executive summary of:
       - 100% complete features vs gaps.
       - Exact list of blockers preventing end-to-end execution.
       - Precise requirements for Wave 2 remediation.

    AVOID: Assuming M3 claims automatically detect plots without checking the exact SQL/Prisma query in claims services.
    USE: Exact field-by-field verification against prisma/schema.prisma and ShareMatchService.ts.
  </action>
  <verify>
    npx vitest run tests/unit/audit/m1-m2-audit-m2-workflow.test.ts
  </verify>
  <done>
    Audit report docs/audit/m1-m2-code-audit-report.md is complete with full gap register and M3 claim availability verification.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] tests/unit/audit/m1-m2-audit-m2-workflow.test.ts executes with zero failures.
- [ ] docs/audit/m1-m2-code-audit-report.md contains complete findings for workflow FSM, apex seals, milestones, and M3 plot claim hand-off.
- [ ] All blockers preventing a smooth end-to-end run across CBA, RFCTLARR, and DP are cataloged.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
- [ ] Zero TypeScript compilation errors
</success_criteria>
