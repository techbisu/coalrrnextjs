---
phase: 6
plan: "03"
wave: 2
depends_on: ["01", "02"]
files_modified:
  - src/core/workflow/sections/SectionRegistry.ts
  - src/modules/land-acquisition/components/sections/SectionStatusCards.tsx
  - src/core/workflow/TaskWorkflowEngine.ts
  - src/core/workflow/services/RoutingActionService.ts
  - src/modules/claims/services/ShareMatchService.ts
  - tests/unit/audit/m1-m2-e2e-remediation.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "All identified blockers in M1 master data setup and M2 proposal drafting/section completion are resolved in code."
    - "Workflow transitions across CBA, DP, and RFCTLARR regimes execute smoothly without artificial 400/403/500 blocks or dead-ends."
    - "When a proposal is Published in M2, its plots are consistently marked and queryable by M3 claim intake workflows."
    - "Automated regression tests confirm end-to-end execution without errors."
  artifacts:
    - "src/core/workflow/sections/SectionRegistry.ts updated to eliminate any circular or unreachable section prerequisites."
    - "src/core/workflow/TaskWorkflowEngine.ts and RoutingActionService.ts patched to eliminate unwanted forward/return blocks."
    - "src/modules/claims/services/ShareMatchService.ts ensures seamless plot availability detection for published proposals."
    - "tests/unit/audit/m1-m2-e2e-remediation.test.ts passes 100% demonstrating end-to-end flow completion."
---

# Plan 6.3: Fix Identified End-to-End Workflow Blockers & Event Triggers

<objective>
Fix all code-level blockers, gate mismatches, broken UI interactions, and missing event triggers identified during the Wave 1 audits across Module 1, Module 2, and the M2->M3 plot claim availability hand-off. Guarantee that an operational user (Surveyor, Land Clerk, Colliery Manager, Area Land Officer, GM LRE, Director) can execute a full proposal lifecycle from initial drafting to published plots claimable in Module 3 across all three regimes (CBA, RFCTLARR, Direct Purchase).

Purpose: Fulfill the core directive that "a user can able to complete full module flow without any unwanted blocked condition" with clean, robust business logic and role scoping.
Output: Patched workflow services, section handlers, claims integration, and automated verification tests.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/phases/6/01-PLAN.md
- .gsd/phases/6/02-PLAN.md
- docs/audit/m1-m2-code-audit-report.md
- src/core/workflow/sections/SectionRegistry.ts
- src/core/workflow/TaskWorkflowEngine.ts
- src/core/workflow/services/RoutingActionService.ts
- src/core/workflow/services/SealDossierUseCase.ts
- src/modules/land-acquisition/components/sections/SectionStatusCards.tsx
- src/modules/claims/services/ShareMatchService.ts
- scripts/walks/m2-walk.ts
</context>

<tasks>

<task type="auto">
  <name>Resolve M1 Master Data & M2 Proposal Drafting/Section Blockers in Code</name>
  <files>
    src/core/workflow/sections/SectionRegistry.ts
    src/modules/land-acquisition/components/sections/SectionStatusCards.tsx
    tests/unit/audit/m1-m2-e2e-remediation.test.ts
  </files>
  <action>
    Address all drafting and section completion blockers identified in Plan 6.1 audit:
    1. Prerequisite Tree Normalization: Update SectionRegistry.ts to resolve any prerequisite locks that artificially block users from completing sections (e.g. ensuring BOUNDARY or PLOT_SCHEDULE prerequisites don't block RATES or ADJACENT_MINES when not required by the regime).
    2. Section Cards & Completion UX: Verify that SectionStatusCards.tsx and ProposalPlotsTab.tsx accurately reflect completed status and emit proper refresh events upon saving changes.
    3. Spatial Boundary & Plot Validation: Ensure AddPlotsToProposalUseCase.ts and UpdatePlotUseCase.ts correctly calculate available_area and annexure_state without throwing unexpected unhandled errors for edge cases (zero prior purchase, 100% prior purchase, fractional acres).
    4. Unit Test: Add unit test assertions in tests/unit/audit/m1-m2-e2e-remediation.test.ts proving that all 8 sections can be marked complete in sequence without artificial blocks.

    AVOID: Modifying statutory constraints (BR-9 Golden Invariant must remain strictly enforced).
    USE: Graceful error handling and shared validation schemas from src/shared/schemas/.
  </action>
  <verify>
    npx vitest run tests/unit/audit/m1-m2-e2e-remediation.test.ts
  </verify>
  <done>
    Drafting and section prerequisites verified free of artificial blockers; tests pass.
  </done>
</task>

<task type="auto">
  <name>Resolve M2 Workflow Routing, Apex Sanctions, and M3 Plot Claim Availability Hand-off</name>
  <files>
    src/core/workflow/TaskWorkflowEngine.ts
    src/core/workflow/services/RoutingActionService.ts
    src/modules/claims/services/ShareMatchService.ts
    tests/unit/audit/m1-m2-e2e-remediation.test.ts
  </files>
  <action>
    Address all transition gating, apex sealing, and M3 plot availability gaps identified in Plan 6.2 audit:
    1. Workflow Routing Hardening: In RoutingActionService.ts and TaskWorkflowEngine.ts, fix any transition role resolution issues where legitimate actors are rejected (e.g., ensure tier-based roles unit_office, area_office, hq_office properly resolve through RoleHierarchyResolver and canonical auth-user-guards).
    2. Apex Sanction & Dossier Sealing: Ensure SealDossierUseCase.ts correctly seals the proposal upon entering apex states (CmdSanctionPending / AdministrativeApproval) while allowing necessary statutory milestone progression (EDX exchanges, Gazette recording).
    3. M3 Plot Availability Trigger: Ensure that when a proposal reaches 'Published' / 'APPROVED' in M2:
       - Plots in acquisition.plot_schedule are marked available for claims (e.g., acq_status set to appropriate active status, or verified accessible via ShareMatchService).
       - ShareMatchService and /api/claims correctly query plots from published proposals so citizens and legal heirs can file Form-I claims against them without "No available plots found" errors.
    4. Unit Test: Add comprehensive assertions in tests/unit/audit/m1-m2-e2e-remediation.test.ts verifying the complete forward chain through apex approval, milestone publishing, and M3 plot lookup.

    AVOID: Bypassing auth checks or dossier immutability (CR4/DEC-9).
    USE: Canonical auth-user-guards (hasRole, hasPermission) and Transactional Outbox domain events.
  </action>
  <verify>
    npx vitest run tests/unit/audit/m1-m2-e2e-remediation.test.ts
  </verify>
  <done>
    Workflow routing and M3 plot claim hand-off fully remediated and verified with green unit tests.
  </done>
</task>

<task type="auto">
  <name>Automated End-to-End Integration Walk & Verification</name>
  <files>
    tests/unit/audit/m1-m2-e2e-remediation.test.ts
  </files>
  <action>
    Execute an automated integration test verifying the full lifecycle across CBA, RFCTLARR, and DP modes:
    1. Verify proposal creation with valid reference number for each mode.
    2. Verify section completion for all required sections.
    3. Verify forward transitions through operational desks (Unit -> Area -> HQ).
    4. Verify apex sanction and dossier sealing.
    5. Verify milestone recording (Gazette for CBA, Deed for DP, Sec19 for RFCTLARR).
    6. Verify final transition to Published and assert that plots in plot_schedule are available for Form-I claim matching in M3.

    AVOID: Mocking away core validation logic; test real domain and workflow engines.
    USE: Deterministic test fixtures with vitest.
  </action>
  <verify>
    npx vitest run tests/unit/audit/m1-m2-e2e-remediation.test.ts
  </verify>
  <done>
    Full end-to-end integration test passes 100% across all 3 acquisition regimes.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] tests/unit/audit/m1-m2-e2e-remediation.test.ts executes with 100% pass rate.
- [ ] No regression in existing tests (`npx vitest run tests/unit/workflow/`).
- [ ] Zero TypeScript compilation errors (`npx tsc --noEmit`).
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
- [ ] Zero unhandled errors in end-to-end proposal lifecycle
</success_criteria>
