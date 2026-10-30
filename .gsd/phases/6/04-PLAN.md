---
phase: 6
plan: "04"
wave: 3
depends_on: ["03"]
files_modified:
  - docs/usermanual/README.md
  - docs/usermanual/M1_master_data_and_setup.md
autonomous: true
user_setup: []

must_haves:
  truths:
    - "A comprehensive, enterprise-grade software user manual hub exists at docs/usermanual/README.md."
    - "docs/usermanual/README.md explains platform architecture, user roles, permission matrices, navigation hierarchies, and the 5-module end-to-end lifecycle."
    - "docs/usermanual/M1_master_data_and_setup.md provides exhaustive, step-by-step instructions for all Module 1 master data setup operations."
    - "All instructions reflect exact codebase reality (actual UI fields, buttons, route URLs, validation rules, and error states)."
  artifacts:
    - "docs/usermanual/README.md authored with clear architecture diagrams, persona maps, and navigation guides."
    - "docs/usermanual/M1_master_data_and_setup.md authored with detailed field dictionaries, step-by-step clicks, and validation rules."
---

# Plan 6.4: Comprehensive Software User Manual — Overview & M1 Master Data Setup

<objective>
Author an enterprise-grade, authoritative software user manual for COALRR, starting with the master documentation hub (docs/usermanual/README.md) and the comprehensive step-by-step guide for Module 1 (Master Data and Hierarchy Setup in docs/usermanual/M1_master_data_and_setup.md).

Purpose: Empower operational users (Land Clerks, Surveyors, Colliery Managers, Area Land Officers, Administrators) to configure and operate the platform with zero ambiguity, providing exact UI layouts, required inputs, validation boundaries, and troubleshooting tips.
Output: docs/usermanual/README.md and docs/usermanual/M1_master_data_and_setup.md.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .agent-memory/business-rules.md
- .agent-memory/decisions.md
- docs/audit/m1-m2-code-audit-report.md
- src/app/(dashboard)/admin/master-data/MasterDataView.tsx
- src/app/(dashboard)/admin/master-data/MasterFormDialog.tsx
- src/modules/project-master/components/ProjectMasterView.tsx
- src/modules/project-master/components/ProjectFormDialog.tsx
- src/modules/project-master/components/LockBaselineDialog.tsx
- src/modules/project-master/components/ProjectBoardApprovals.tsx
- src/core/authorization/utils/auth-user-guards.ts
- prisma/schema.prisma
</context>

<tasks>

<task type="auto">
  <name>Author Software User Manual Hub & Architecture Guide (docs/usermanual/README.md)</name>
  <files>
    docs/usermanual/README.md
  </files>
  <action>
    Create the central entry point and master guide at docs/usermanual/README.md:
    1. System Overview: Purpose of COALRR (Coal Land Records & Rehabilitation), legal frameworks supported (Coal Bearing Areas Act 1957, RFCTLARR 2013, Direct Purchase).
    2. End-to-End Workflow Lifecycle: High-level overview of the 5 modules:
       - M1: Master Data, Spatial Cadastral Hierarchy & Project Setup.
       - M2: Land Acquisition Proposal Management (Drafting to Published).
       - M3: Claim Intake, Scrutiny & Share Register (Form-I to Form-V).
       - M4: Compensation & R&R Payroll Generation.
       - M5: Physical Possession & Financial Disbursement.
    3. User Roles & Persona Directory: Detailed profiles for all operational actors:
       - Super Administrator / ECL Admin
       - Land Clerk (Unit Office)
       - Unit Surveyor (Unit Office)
       - Colliery Manager (Unit Office)
       - Project Agent (Unit Office)
       - Area Land Officer / Area Land Cell Member (Area Office)
       - Area General Manager (Area Office)
       - GM LRE / Land Officer LRE (HQ)
       - GM Planning / GM Finance / GM Safety (HQ)
       - Director / CMD (Apex Board)
       - Citizen / Landowner (Public Portal)
    4. UI/UX Navigation & Design Language: Navigation bar, sidebar, breadcrumbs, status badge color semantics, KPI strips, action menus, and modal dialog patterns.
    5. Table of Contents linking to module-specific guides.

    AVOID: Generic placeholder text or assumed features that do not exist in code.
    USE: Markdown formatting with clear tables, Mermaid workflow flowcharts, and exact UI terms.
  </action>
  <verify>
    test -f docs/usermanual/README.md && grep -q "COALRR" docs/usermanual/README.md
  </verify>
  <done>
    docs/usermanual/README.md exists, fully formatted with personas, module overviews, and navigation diagrams.
  </done>
</task>

<task type="auto">
  <name>Author Step-by-Step M1 Master Data & Setup Guide (docs/usermanual/M1_master_data_and_setup.md)</name>
  <files>
    docs/usermanual/M1_master_data_and_setup.md
  </files>
  <action>
    Create the comprehensive step-by-step user manual for Module 1 in docs/usermanual/M1_master_data_and_setup.md:
    1. Introduction to Module 1: Master data prerequisites required before any acquisition proposal can be initiated.
    2. Administrative & Revenue Hierarchy Setup:
       - Step 1: Managing States, Districts, Blocks, and Police Stations (/admin/master-data/district, block, etc.).
       - Step 2: Configuring Collieries and Mines (/admin/master-data/mine, area) with parent Area assignment.
       - Step 3: Setting up Mouzas (revenue village units with LGD codes, JL numbers, jurisdiction mapping).
       - Step 4: Maintaining Khatians (RoR ledger records, ownership types) and Land Plots (plot numbers, bata numbers, land classification).
    3. Project Master Setup & Baseline Governance (/projects):
       - Step 1: Creating a Mining Project (Project code, name, subsidiary, total estimated area, budget).
       - Step 2: Defining Project Baselines (Baseline area in acres, baseline financial allocation).
       - Step 3: Locking Project Baselines (LockBaselineDialog, immutability rules, approval requirements).
       - Step 4: Recording Board Approvals (Resolution numbers, approval dates, attaching sanction papers).
    4. Compensation Rate Catalog Configuration (/admin/master-data/comp_rate_config):
       - Configuring tenancy rates with and without employment entitlement.
       - Configuring government land rates, forest land rates, and solatium multipliers.
    5. User Scope Assignment (/admin/users):
       - How administrators assign Area and Colliery scopes to users.
       - Impact of scoping on data visibility.
    6. For each section, provide:
       - Navigation path & required role permissions.
       - Detailed field dictionary (Field name, Data type, Required/Optional, Description, Validation rules).
       - Exact step-by-step UI actions (Button clicks, dialog confirmations, toasts).
       - Common validation errors and resolutions.

    AVOID: Fabricating fields not found in prisma/schema.prisma or the actual UI components.
    USE: Ground truth from ProjectMasterView.tsx, MasterDataView.tsx, and schema models.
  </action>
  <verify>
    test -f docs/usermanual/M1_master_data_and_setup.md && grep -q "Project Master" docs/usermanual/M1_master_data_and_setup.md
  </verify>
  <done>
    docs/usermanual/M1_master_data_and_setup.md authored with complete step-by-step click streams, field dictionaries, and troubleshooting guides.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] docs/usermanual/README.md and docs/usermanual/M1_master_data_and_setup.md exist and are non-empty.
- [ ] All field definitions and UI paths accurately match the implementation in src/.
- [ ] Markdown formatting renders cleanly with tables and code blocks.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
- [ ] Zero missing sections
</success_criteria>
