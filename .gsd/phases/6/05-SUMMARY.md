# Phase 6 Plan 05 Summary: Module 2 Comprehensive Software User Manual (Land Acquisition Proposal Workflow)

## Executive Summary
Executed Plan 6.5 to author the definitive, exhaustive software user manual for **Module 2 (Land Acquisition Proposal Workflow & Statutory Publishing)** at `docs/usermanual/M2_land_acquisition_proposal_workflow.md`. 
The manual spans 813 lines (~58 KB) and provides an end-to-end, zero-assumption operational guide for land acquisition officers, surveyors, colliery managers, area executives, headquarters directors, and apex administrators. It comprehensively details the entire acquisition lifecycle across all three statutory regimes (Coal Bearing Areas Act 1957, RFCTLARR Act 2013, and Direct Purchase).

---

## Tasks Completed & Verification Evidence

| Task | Description | Status | Verification Evidence |
|:---|:---|:---:|:---|
| **Task 1** | Author M2 Proposal Drafting, Section Completion & Spatial Validation Guide | **Complete** | `docs/usermanual/M2_land_acquisition_proposal_workflow.md` authored covering Stage 1, Creation Wizard, Dashboard Anatomy, and the 8 `SectionRegistry` evaluators. Verified via `Test-Path` & `Select-String -Pattern 'SectionRegistry'`. |
| **Task 2** | Author M2 Multi-Regime Workflow Routing, Apex Sanctions, Gazette Publishing & M3 Hand-off Guide | **Complete** | Sections 4 through 9 added covering Stage 2 (Desk Routing & Invalidation), Stage 3 (Apex Sealing & Decision Recording), Stage 4 (Gazette Staircases & Statutory Milestones), Stage 5 (M3 Hand-off & Share Register Pre-Locking), Role Matrix, and Troubleshooting. Verified via `Test-Path` & `Select-String -Pattern 'GazetteS11Pending'`. |

---

## Key Content & Invariants Documented

### 1. Stage 1: Proposal Inception & Proposal Drafting
- **Project Baseline Gate:** Strict prerequisite check for locked project baselines (`project.isLocked() === true`) before proposal initiation.
- **2-Step Creation Wizard (`CreateProposalDialog.tsx`):**
  - Step 1: Mode selection (Mode 1 CBA, Mode 2 RFCTLARR, Mode 6 Direct Purchase), Workflow Type (`STANDARD_LAP` vs `DRAFT_PR_CHECKLIST_1_4`), auto-generated proposal reference numbering (`ACQ/<PROJ>/<MODE>/<YEAR>/<SEQ>`).
  - Step 2: Form-XXII Techno-Economic Parameters (Tenancy rates with/without employment, government land rates, forest land rates, employment package norms).
- **Proposal Detail Dashboard Anatomy:** ProposalHeaderSection, ProposalKpiStrip, SectionStatusCards (SSE realtime updates), AcquisitionDetailTabs (Checklist, Plots, Milestones), and Right Command Column (PendingActionBanner, ProposalMetaBreakdownCard, LimitsTab).
- **The 8 Proposal Sections (`SectionRegistry`):**
  1. `OVERVIEW`: Reference codes, notification dates, operational mining justifications.
  2. `BOUNDARY`: Demarcation limits, bounding coordinates, perimeter closure tolerance ($\le 0.50$ m per BR-45).
  3. `PLOT_SCHEDULE`: Cadastral plots, Mouza LGD, JL numbers, Khatian ledgers, Bata subdivisions, and the **Golden Invariant BR-9** ($\sum \text{Annexure B} + \sum \text{Annexure C} \equiv \sum \text{Gross RoR Area } T$ with $0.0000$ acre tolerance).
  4. `DOCUMENTS`: Survey notes, certified cadastral trace maps, jamabandi extracts, and forest clearances.
  5. `CHECKLIST`: Statutory compliance gating (`CL-1`, `CL-2`, `CL-4`) across harmonized requirement rules (`REVENUE_PLAN`, `APPROVED_PR_SCHEME`).
  6. `COST_SHEET`: Itemized land compensation, regime-specific solatium (CBA 30%, RFCTLARR 100%, DP 0%), statutory 12% escalation, and grand total.
  7. `RATES`: Per-acre compensation attestation with conditional requirements for partial land types.
  8. `ADJACENT_MINES`: Contiguous colliery tagging and isolated colliery handling (`cross_colliery_cds = []`).
- **Stage Gate Evaluation:** Fail-closed gate (`evaluateProposalGate`) preventing forward movement if any section is incomplete.

### 2. Stage 2: Operational Review Desk Routing & Actions
- **4-Tier Review Desk Pipeline:**
  - Unit Desk: Land Clerk submission $\rightarrow$ Unit Surveyor Form-XVI vetting $\rightarrow$ Colliery Manager concurrence $\rightarrow$ Project Agent executive clearance.
  - Cross-Colliery Review: Parallel multi-target routing for contiguous collieries.
  - Area Desk: Area Land Officer title search $\rightarrow$ Area Land Cell scrutiny $\rightarrow$ Area GM endorsement.
  - HQ Desk: Land Officer / GM LRE statutory review $\rightarrow$ GM Planning, Finance, and Safety concurrent vetting.
- **Mandatory Justification Gate (BR-29 / BR-35):** Unconditional requirement for $\ge 20$ non-whitespace characters on every forward/return action.
- **Consultative Advisory Reviews (BR-40):** Non-blocking advisory reviews that never advance the statutory workflow state.
- **Return Protocol & Proof Invalidation (`WorkflowReturnInvalidationService.ts`):** Automated reset of downstream checklist submissions to `PENDING` and reversion of generated documents to `DRAFT` / `STALE`, while preserving domain plot schedules and financial data.

### 3. Stage 3: Apex Sanctions & Cryptographic Dossier Sealing
- **Apex Entry Gate:** Entry into `CmdSanctionPending` / `AdministrativeApproval`.
- **Dossier Sealing Invariant (CR4 / DEC-9 / BR-21):** Automatic compilation of whitelist artifacts into `dossier-seal-<id>.zip` with canonical SHA-256 manifest. Fail-loud empty docket blocker. Whitelist-only mutation blocking (`assertMutationAllowed`), broken seal detection (`DOSSIER_SEAL_BROKEN`), and re-sealing protocol.
- **External Decision Recording (`EdxOutcomeGuard`):** Recording official CMD Sanction and Board Resolutions with reference numbers and scanned order PDFs.

### 4. Stage 4: Statutory Milestones & Gazette Publishing
- **CBA Act 1957:** Section 4 Notification (`MOC_GAZETTE_S4`) $\rightarrow$ Section 7 Notification (`MOC_GAZETTE_S7`) $\rightarrow$ Section 8 Objections & Section 9 Declaration (`MOC_GAZETTE_S9`) $\rightarrow$ Section 11 Vesting Order (`MOC_GAZETTE_S11`) $\rightarrow$ Terminal `Published` (`APPROVED`).
- **RFCTLARR 2013:** State LA Application (`STATE_LA_APPLICATION`) $\rightarrow$ Cost Deposit (`STATE_COST_DEPOSIT`) $\rightarrow$ Section 19 Declaration (`STATE_RFCTLARR_19`) $\rightarrow$ Mutation $\rightarrow$ Terminal `Published`.
- **Direct Purchase:** Docket Issuance $\rightarrow$ Negotiation $\rightarrow$ Rate Finalization $\rightarrow$ Deed Execution & Registration (`deed_reg_no`, `deed_reg_dt`) $\rightarrow$ Compensation $\rightarrow$ Mutation $\rightarrow$ Terminal `Published`.

### 5. Stage 5: Hand-off to Module 3 (Claim Intake Availability)
- **Automated Trigger on Terminal State:** In `TaskWorkflowEngine`, transitioning to `Published` / `APPROVED` automatically updates `acquisition.plot_schedule` to `acq_status = 'PUBLISHED'`.
- **Strict Exclusion of Annexure B Plots (BR-9):** Historical company-owned land is excluded from claim intake.
- **Automated Share Register Population & Locking:** Automated execution of `populateShareRegisterUseCase` and `lockShareRegisterUseCase` pre-locking the share register for Form-I claims.
- **Domain Event Dispatch:** Publishing `PROPOSAL_PUBLISHED_FOR_CLAIMS` to `EventBus`.

### 6. Role-Transition Matrix & Troubleshooting Guide
- Comprehensive 20-row state matrix defining states, modes, authorized desk roles, permissions, forward/return paths, and prerequisites.
- Detailed troubleshooting steps for common error messages: section incompleteness, BR-21 empty dossier rejection, HTTP 403 scope/permission denials, HTTP 400 short justification comments, locked share register blocks, and baseline limit breaches.

---

## File Artifacts Produced / Modified
1. `docs/usermanual/M2_land_acquisition_proposal_workflow.md` (Created, 813 lines, 58,020 bytes).
2. `docs/usermanual/README.md` (Updated link to point to Module 2 user manual).
3. `.gsd/phases/6/05-SUMMARY.md` (Created).

---

## Note on Git Commits
In accordance with Directive 5, git operations were attempted in standard sandbox mode:
- Standard sandbox restricts write access to `.git/index.lock` without `BypassSandbox: true` (`Permission denied`).
- All worktree files are cleanly saved, intact on disk, verified, and ready for commit once sandbox bypass is granted.
