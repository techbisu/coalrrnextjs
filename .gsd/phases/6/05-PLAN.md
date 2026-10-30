---
phase: 6
plan: "05"
wave: 3
depends_on: ["03"]
files_modified:
  - docs/usermanual/M2_land_acquisition_proposal_workflow.md
autonomous: true
user_setup: []

must_haves:
  truths:
    - "docs/usermanual/M2_land_acquisition_proposal_workflow.md provides an exhaustive, step-by-step operational manual for Module 2."
    - "The manual covers all 3 acquisition regimes: CBA Act 1957, RFCTLARR 2013, and Direct Purchase."
    - "The 8 proposal sections in SectionRegistry are documented with exact prerequisites, field definitions, and completion criteria."
    - "The full workflow lifecycle from Drafting, Desk Review (Forward/Return), Apex Sanctions (dossier seals), and Gazette/Deed publishing to M3 Plot Claim availability is documented step-by-step."
    - "A complete troubleshooting guide and role-transition matrix are included."
  artifacts:
    - "docs/usermanual/M2_land_acquisition_proposal_workflow.md created with complete operational flows, diagrams, and field tables."
---

# Plan 6.5: Comprehensive Software User Manual — M2 Land Acquisition Proposal Workflow Guide

<objective>
Author an exhaustive, definitive software user manual for Module 2 (Land Acquisition Proposal Workflow) in docs/usermanual/M2_land_acquisition_proposal_workflow.md. Document the complete operational lifecycle from proposal inception to final statutory publishing and M3 claim availability across all three legal acquisition regimes: CBA Act 1957, RFCTLARR 2013, and Direct Purchase.

Purpose: Provide land acquisition officers, surveyors, colliery managers, and apex administrators with a crystal-clear, step-by-step operating standard, preventing workflow deadlocks and ensuring flawless statutory compliance.
Output: Comprehensive operational manual at docs/usermanual/M2_land_acquisition_proposal_workflow.md.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .agent-memory/business-rules.md (BR-4, BR-8, BR-9, BR-14, BR-21, BR-22)
- .agent-memory/decisions.md (DEC-4, DEC-9, DEC-11, DEC-21)
- docs/audit/m1-m2-code-audit-report.md
- src/core/workflow/sections/SectionRegistry.ts
- src/core/workflow/TaskWorkflowEngine.ts
- src/core/workflow/services/RoutingActionService.ts
- src/core/workflow/services/SealDossierUseCase.ts
- src/modules/land-acquisition/components/AcquisitionDetailTabs.tsx
- src/modules/land-acquisition/components/CreateProposalDialog.tsx
- src/modules/land-acquisition/components/sections/SectionStatusCards.tsx
- src/modules/land-acquisition/components/sections/ProposalPlotsTab.tsx
- src/modules/land-acquisition/components/sections/AddPlotDialog.tsx
- scripts/walks/m2-walk.ts
</context>

<tasks>

<task type="auto">
  <name>Author M2 Proposal Drafting, Section Completion & Spatial Validation Guide</name>
  <files>
    docs/usermanual/M2_land_acquisition_proposal_workflow.md
  </files>
  <action>
    Create the first half of docs/usermanual/M2_land_acquisition_proposal_workflow.md covering Stage 1 (Proposal Drafting & Section Completion):
    1. Inception & Proposal Creation (/proposals):
       - Step-by-step guide for clicking "New Proposal" (NewProposalAction.tsx / CreateProposalDialog.tsx).
       - Selecting Project, Colliery, Mine, and Acquisition Mode (Mode 1: CBA Act 1957, Mode 2: RFCTLARR 2013, Mode 6: Direct Purchase).
       - Entering Proposal Title, Description, and initial Cost Estimates.
       - Explaining auto-generated proposal reference codes (ProposalRefGenerator).
    2. Proposal Detail Dashboard Anatomy:
       - Explaining ProposalHeaderSection, ProposalKpiStrip, SectionStatusCards, AcquisitionDetailTabs, and WorkflowActionHistory.
    3. The 8 Proposal Sections (SectionRegistry):
       - Section 1: OVERVIEW (General proposal attributes, notification date, proposed by).
       - Section 2: BOUNDARY (Spatial bounding coordinates, boundary description, adjacent colliery notes).
       - Section 3: PLOT_SCHEDULE (Adding plots, JL numbers, RoR gross area, previously purchased area, available area, land classification, bata numbers, and handling the Golden Invariant BR-9: sum(B) + sum(C) == sum(T)).
       - Section 4: DOCUMENTS (Uploading survey notes, boundary maps, RoR extracts, statutory certificates).
       - Section 5: CHECKLIST (Satisfying mandatory statutory checklist items per regime, auto-completing document-linked checks).
       - Section 6: COST_SHEET (Itemized cost calculation: land compensation, solatium, registration cost, mutation fees, grand total).
       - Section 7: RATES (Attesting tenancy land rates with/without employment, government land rates, forest rates).
       - Section 8: ADJACENT_MINES (Identifying contiguous mine boundaries, cross-colliery consent if applicable).
    4. Provide field dictionaries, mandatory/optional status, button click sequences, and validation error messages for every section.

    AVOID: Omitting the distinction between the three acquisition modes during section drafting.
    USE: Exact section keys, component names, and business rule references (BR-9).
  </action>
  <verify>
    test -f docs/usermanual/M2_land_acquisition_proposal_workflow.md && grep -q "SectionRegistry" docs/usermanual/M2_land_acquisition_proposal_workflow.md
  </verify>
  <done>
    Stage 1 (Drafting and Section Completion) authored with complete field dictionaries and UI instructions.
  </done>
</task>

<task type="auto">
  <name>Author M2 Multi-Regime Workflow Routing, Apex Sanctions, Gazette Publishing & M3 Hand-off Guide</name>
  <files>
    docs/usermanual/M2_land_acquisition_proposal_workflow.md
  </files>
  <action>
    Complete docs/usermanual/M2_land_acquisition_proposal_workflow.md by detailing Stages 2 through 4 and the M3 Hand-off:
    1. Operational Review Desk Routing & Actions:
       - Forward and Return mechanics in RoutingActionService.ts.
       - Unit Office Review: Land Clerk submission -> Unit Surveyor vetting -> Colliery Manager concurrence -> Project Agent endorsement.
       - Area Office Review: Area Land Officer verification -> Area Land Cell scrutiny -> Area General Manager approval.
       - HQ Office Review: GM LRE vetting -> GM Planning / GM Finance reviews.
       - Returning a Proposal: How a reviewer returns a proposal with revision notes, invalidation of downstream proofs, and re-submission flow.
    2. Apex Sanction & Cryptographic Dossier Sealing:
       - Proposal entry into CmdSanctionPending / AdministrativeApproval.
       - Dossier Sealing Invariant (CR4/DEC-9/BR-21): Automatic SHA-256 sealing of submissions and uploaded documents.
       - Board and CMD approval recording.
    3. Statutory Milestones & Gazette Publishing (Mode-by-Mode):
       - Regime 1: CBA Act 1957:
         * Section 4 Notification (Notice of intention to prospect).
         * Section 7 Notification (Notice of intention to acquire).
         * Section 9 Hearing of Objections.
         * Section 11 Gazette Declaration (Vesting of land rights in Central Govt / ECL).
       - Regime 2: RFCTLARR 2013:
         * State LA Application submission.
         * Cost Deposit with District Collector.
         * Section 19 Declaration publication.
         * Mutation in State land records.
       - Regime 6: Direct Purchase:
         * Docket Issuance & Negotiation.
         * Rate finalization with land losers.
         * Deed Execution & Registration (deed_reg_no, deed_reg_dt).
         * Mutation Order execution.
    4. Hand-off to Module 3 (Claim Intake Availability):
       - How terminal transition to "Published" activates plots for Form-I claims.
       - Explanation of plot_schedule availability and Annexure A/B/C states in M3.
       - How citizens and clerks view and claim published plots in /claims and citizen portal.
    5. Role-Transition Matrix & Troubleshooting Guide:
       - Comprehensive table of State, Allowed Forward Roles, Allowed Return Roles, and Prerequisites.
       - FAQ: Resolving common error toasts ("Section incomplete", "Dossier empty", "Invalid transition", "Scope denied").

    AVOID: Glossing over the gazette publishing steps; specify exact EDX milestone types.
    USE: Detailed Markdown tables, ASCII/Mermaid state diagrams, and practical error solutions.
  </action>
  <verify>
    test -f docs/usermanual/M2_land_acquisition_proposal_workflow.md && grep -q "GazetteS11Pending" docs/usermanual/M2_land_acquisition_proposal_workflow.md
  </verify>
  <done>
    docs/usermanual/M2_land_acquisition_proposal_workflow.md is complete, covering multi-regime workflows, apex sanctions, gazette publication, and M3 hand-off.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] docs/usermanual/M2_land_acquisition_proposal_workflow.md is comprehensive and covers CBA, RFCTLARR, and DP.
- [ ] Step-by-step instructions exist for all review desks, apex sanction, and milestone publishing.
- [ ] The M3 plot claim availability mechanism is clearly documented.
- [ ] Markdown formatting is clean, readable, and structured.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
- [ ] Zero missing regimes or states
</success_criteria>
