---
phase: 6
plan: "01"
wave: 1
depends_on: []
files_modified:
  - tests/unit/audit/m1-m2-audit-m1.test.ts
  - docs/audit/m1-m2-code-audit-report.md
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Module 1 master data entities (Projects, Colliery Hierarchies, Mouzas, Khatians, Plots, Rates, Baseline Limits) are audited at code level for structural integrity and scope filters."
    - "Module 2 proposal drafting, SectionRegistry prerequisites, boundary/mouza validation, and Annexure A/B/C classification are audited for unwanted blocking conditions."
    - "Any discrepancies, broken endpoints, missing validations, or artificial blocks in M1 and early M2 are cataloged with file-level precision."
  artifacts:
    - "tests/unit/audit/m1-m2-audit-m1.test.ts tests M1 entity schemas, ScopeEnforcementService integration, and SectionRegistry prerequisites."
    - "docs/audit/m1-m2-code-audit-report.md documents all audit findings for M1 and M2 drafting."
---

# Plan 6.1: M1 Master Data & Hierarchy Audit + M2 Drafting & Boundary Validation Audit

<objective>
Perform an exhaustive code-level inspection of Module 1 (Master Data, Colliery Hierarchy, Mouzas, Khatians, Plots, Rates, Project Baselines, User Scope Enforcement) and early Module 2 (Proposal Creation, SectionRegistry Prerequisite Gates, Boundary & Mouza Validation, Plot Scheduling, and Annexure A/B/C Invariants) across CBA, RFCTLARR, and Direct Purchase acquisition modes.

Purpose: Eliminate reliance on outdated documentation and discover the actual state of code implementation, uncovering any artificial blocks or incomplete features before workflow progression.
Output: Comprehensive automated audit test suite and structured gap register in docs/audit/m1-m2-code-audit-report.md.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- .agent-memory/business-rules.md (BR-9, BR-14, BR-15, BR-23)
- .agent-memory/decisions.md (DEC-2, DEC-4, DEC-6)
- src/core/authorization/services/ScopeEnforcement.ts
- src/core/authorization/services/UserScopeService.ts
- src/modules/project-master/components/ProjectMasterView.tsx
- src/modules/project-master/components/LockBaselineDialog.tsx
- src/core/workflow/sections/SectionRegistry.ts
- src/application/use-cases/proposal/AddPlotsToProposalUseCase.ts
- src/application/services/PriorPurchaseResolutionService.ts
- src/app/api/proposals/route.ts
- src/app/api/proposals/[id]/route.ts
- src/app/api/proposals/[id]/sections/route.ts
- src/app/api/proposals/[id]/plots/route.ts
- src/modules/land-acquisition/components/CreateProposalDialog.tsx
- src/modules/land-acquisition/components/sections/SectionStatusCards.tsx
- src/modules/land-acquisition/components/sections/ProposalPlotsTab.tsx
</context>

<tasks>

<task type="auto">
  <name>Code-Level Audit of M1 Master Data, Hierarchy & Scope Enforcement</name>
  <files>
    tests/unit/audit/m1-m2-audit-m1.test.ts
    docs/audit/m1-m2-code-audit-report.md
  </files>
  <action>
    Deeply inspect the implementation of Module 1 entities, services, API routes, and UI components:
    1. Inspect master data models in prisma/schema.prisma: Project, mine, area, mouza, khatian, land_plot, comp_rate_config, and project_baseline.
    2. Inspect ScopeEnforcement.ts and UserScopeService.ts: Verify how Area/Colliery filters are applied to projects and master data queries. Check if users are erroneously blocked when accessing un-scoped or multi-area master records.
    3. Inspect Project Master APIs and components: src/app/api/projects/, src/modules/project-master/components/ (ProjectMasterView, LockBaselineDialog, ProjectBoardApprovals). Check baseline area/budget locking gates and whether missing baselines artificially block proposal creation.
    4. Write tests/unit/audit/m1-m2-audit-m1.test.ts validating:
       - Scope filter behaviors on Area / Colliery scopes.
       - Project quota and baseline calculations.
       - Master data lookup integrity for mouza JL numbers, khatians, and plot classifications.
    5. Initialize docs/audit/m1-m2-code-audit-report.md capturing:
       - Status of M1 components (100% implemented vs partial).
       - Any dead code, missing API routes, or unwanted blockers.

    AVOID: Relying on doc assertions without verifying actual code implementations in src/ and prisma/.
    USE: Direct TypeScript code traversal and vitest automated assertions.
  </action>
  <verify>
    npx vitest run tests/unit/audit/m1-m2-audit-m1.test.ts
  </verify>
  <done>
    tests/unit/audit/m1-m2-audit-m1.test.ts passes 100% and docs/audit/m1-m2-code-audit-report.md documents M1 code status.
  </done>
</task>

<task type="auto">
  <name>Code-Level Audit of M2 Proposal Drafting, SectionRegistry & Spatial Boundary Gates</name>
  <files>
    tests/unit/audit/m1-m2-audit-m1.test.ts
    docs/audit/m1-m2-code-audit-report.md
  </files>
  <action>
    Deeply inspect the proposal drafting phase of Module 2:
    1. Inspect CreateProposalDialog.tsx and src/app/api/proposals/route.ts: Check mode resolution (CBA=1, RFCTLARR=2, DP=6), reference number generation (ProposalRefGenerator), and initial state assignment.
    2. Inspect SectionRegistry.ts: Review all 8 proposal sections (OVERVIEW, BOUNDARY, PLOT_SCHEDULE, DOCUMENTS, CHECKLIST, COST_SHEET, RATES, ADJACENT_MINES). Verify the prerequisite tree and completion rules. Check whether any section has unreachable or circular prerequisites that block users from marking sections complete.
    3. Inspect ProposalPlotsTab.tsx, AddPlotDialog.tsx, and AddPlotsToProposalUseCase.ts:
       - Validate plot scheduling: total_ror_area, previously_purchased_area, available_area, and annexure_state ('A', 'B', 'C').
       - Verify Golden Invariant BR-9: sum(Annexure B) + sum(Annexure C) == sum(Gross RoR Area).
       - Validate PriorPurchaseResolutionService precedence hierarchy.
    4. Add test cases to tests/unit/audit/m1-m2-audit-m1.test.ts verifying:
       - SectionRegistry completion status logic for all acquisition modes.
       - Plot schedule validation and annexure calculation.
    5. Append M2 Drafting audit findings into docs/audit/m1-m2-code-audit-report.md.

    AVOID: Hardcoding section keys as loose strings; always verify against SectionRegistry canonical keys.
    USE: Strict Zod validation and Result pattern checks.
  </action>
  <verify>
    npx vitest run tests/unit/audit/m1-m2-audit-m1.test.ts
  </verify>
  <done>
    All M2 drafting, SectionRegistry, and spatial boundary audit tests pass; gap report updated with any identified drafting blockers.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] tests/unit/audit/m1-m2-audit-m1.test.ts executes with zero failures.
- [ ] docs/audit/m1-m2-code-audit-report.md contains comprehensive findings for M1 and M2 drafting.
- [ ] All 3 acquisition regimes (CBA, RFCTLARR, DP) evaluated for proposal creation and section prerequisites.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
- [ ] Zero TypeScript compilation errors
</success_criteria>
