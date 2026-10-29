---
phase: 6
plan: "02"
status: completed
tasks_completed: 2
tests_passed: 17
tests_failed: 0
files_created:
  - tests/unit/audit/m1-m2-audit-m2-workflow.test.ts
  - docs/audit/m1-m2-code-audit-report.md
  - .gsd/phases/6/02-SUMMARY.md
---

# Plan 6.2 Execution Summary: M2 Workflow FSM, Gating, Apex Sanction & M3 Claim Availability Audit

## 1. Executive Summary

An exhaustive zero-trust code inspection of Module 2 workflow state transitions, desk task routing, apex sanctions, dossier sealing, and statutory gazette/milestone publishing across CBA Act 1957, RFCTLARR 2013, and Direct Purchase regimes was executed. Additionally, the Module 2 to Module 3 hand-off—where published proposals release plots for Form-I claims intake—was audited down to the exact SQL/Prisma query and triage gate.

All findings have been codified into an automated audit test suite (`tests/unit/audit/m1-m2-audit-m2-workflow.test.ts` with 17 passing assertions, bringing total phase audit coverage to 34 unit tests) and documented in `docs/audit/m1-m2-code-audit-report.md`.

---

## 2. Key Audit Discoveries & Verified Invariants

### 2.1 Multi-Regime Finite State Machine Topology
1. **Regime Topologies Formally Audited**:
   - **Mode 1: CBA Act 1957 (`LAND_SCHEDULE_CBA`)** — 24 states across governance, statutory gazette staircase (Sec 4 $\rightarrow$ Sec 7 $\rightarrow$ Census $\rightarrow$ Sec 9 $\rightarrow$ Sec 11), mutation, and terminals (`Published`, `Rejected`, `LimitBreached`, `BoardEscalation`).
   - **Mode 6: Direct Purchase (`LAND_SCHEDULE_DP`)** — 20 states across governance, negotiation docket, rate finalization, deed execution, compensation RTGS, mutation, and terminals.
   - **Mode 2: RFCTLARR 2013 (`LAND_SCHEDULE_RFCTLARR`)** — 18 states across governance, State LA Application to Collector, Cost Deposit, Section 19 declaration, mutation, and terminals.
2. **Authority & Role Hierarchy (`CR1` / `BR-23` / `BR-26`)**:
   - `TaskWorkflowEngine.transitionPhase` enforces that digital transition authority is derived strictly from held permissions (`fsmTransition.required_permission` or `fsmTransition.required_role`). Assignment does not grant authority.
   - Apex executive roles (`director`, `cmd`, `board`) are blocked from direct digital workflow API execution (`/api/workflow/transition`). External paper sanctions must be recorded in the system by authorized vetting/nodal officers (`gm_lre`).
3. **Desk Routing & Downstream Return Invalidation**:
   - `TransitionRouter` resolves desk assignments across `SAME_TIER` (unit), `LEVEL_UP` (area/HQ), `MULTI_TARGET` (cross-colliery parallel desks), and `RETURN` (last forward-INTO actor from timeline). Vacant desks are flagged with `WAITING_ON_ASSIGNEE` without aborting.
   - `WorkflowReturnInvalidationService` cleanly invalidates downstream checklist submissions (`status = 'PENDING'`) and document instances (`status = 'DRAFT'`, `pdf_status = 'STALE'`) upon return without permanently locking or deleting proposal dossiers.

### 2.2 Apex Sanction & Dossier Sealing (`SealDossierUseCase` — `CR4` / `DEC-9`)
1. **Dossier Sealing Invariants**:
   - Seals trigger on entry to `CmdSanctionPending`, `DirectorConsentPending`, `BoardEscalation`, and `AdministrativeApproval`.
   - Freezes submissions, vault documents, and attachments into a canonical JSON manifest with SHA-256 hash and byte-carrying ZIP.
   - `assertMutationAllowed` strictly blocks changes while an active seal exists.
2. **Critical Dossier Gaps Cataloged**:
   - **GAP-M2-04 (HIGH)**: `SealDossierUseCase.ts` (lines 331–333) enforces `if (artifacts.length === 0) return Fail('refusing to seal an empty dossier (BR-21)')`. Proposals without uploaded documents or submitted checklist items are blocked from entering `CmdSanctionPending` / `AdministrativeApproval`.
   - **GAP-M2-05 (HIGH)**: `POST /api/workflow/routing-action` calls `taskEngine.transitionPhase` directly, bypassing `sealDossierUseCase.seal(...)`, creating an inconsistency with `POST /api/workflow/transition`.

### 2.3 Module 2 $\rightarrow$ Module 3 Claim Availability Hand-off
1. **Golden Invariant BR-9 in M3**:
   - `POST /api/claims/share-register` with `action: 'populate'` queries `plot_schedule` with `NOT: { annexure_state: 'B' }`.
   - Annexure B plots (prior purchases already owned by ECL) are **strictly excluded** from citizen share register intake.
2. **Critical M2 $\rightarrow$ M3 Operational Blockers Cataloged**:
   - **GAP-M3-01 (CRITICAL - Hard Blocker)**: **Missing Automated M2 $\rightarrow$ M3 Claim Availability Trigger**:
     There is **no automated trigger or EventBus handler** in `TaskWorkflowEngine` that executes share register population or locking when a proposal reaches its published/statutory milestone.
     Without manual administrative calls to `POST /api/claims/share-register` with `populate` and `lock`, all plots in published proposals remain **claim-blocked** in Module 3 with `claims.share_register_not_locked`.
   - **GAP-M3-02 (HIGH)**: **Direct Purchase Intake Discrepancy**:
     In `SubmitClaimUseCase`, Direct Purchase (Mode 6) does not check `isProposalShareRegisterLocked`. However, if `share_register` was never populated, `findCandidateSharesForSchedule` returns an empty array, forcing every Direct Purchase claim into `MISMATCH` status (Tier 3, 0% score) rather than matching title holders.

---

## 3. Verification & Test Evidence

- **Test Suite**: `tests/unit/audit/m1-m2-audit-m2-workflow.test.ts`
- **Results**: 17 tests passed (100% pass rate) in 40ms.
  - Multi-Regime FSM Topology (CBA 24 states, DP 20 states, RFCTLARR 18 states, Mode mapping): Passed.
  - Authority & Role Hierarchy Guarding (assignment $\neq$ authority, executive role blocking): Passed.
  - Desk Routing & Invalidation Mechanics (downstream submission/doc invalidation on return, justification invariant): Passed.
  - Apex Sanction, Dossier Sealing & Milestones (SEAL_TRIGGER_STATES, EDX paper outcome guards, empty dossier gap test, assertMutationAllowed): Passed.
  - Module 2 $\rightarrow$ Module 3 Claim Availability Hand-off (proposal notification gate, Annexure B exclusion, share register lock gate GAP-M3-01, ShareMatchService 3-tier triage, DP unpopulated share register gap GAP-M3-02): Passed.
- **Combined Phase 6 Audit Suite**: 34 tests passed across `m1-m2-audit-m1.test.ts` (17) and `m1-m2-audit-m2-workflow.test.ts` (17).
- **TypeScript Compilation**: `npx tsc --noEmit` clean with 0 errors.

---

## 4. Remediation Plan for Plan 6.3 (Wave 2)

1. **Remediate SectionRegistry Gates (GAP-M2-01, GAP-M2-02, GAP-M2-03)**:
   - Fix `CL_CHECKLIST` evaluator to verify that all mandatory checklist requirements for the proposal's current phase are satisfied, rather than checking non-existent synthetic code `CL-1` / `CL-4`.
   - Update `RATES` evaluator so that `rate_govt_land` and `rate_forest_land` are only mandated if plots of those respective land types exist in the proposal's plot schedule.
   - Update `ADJACENT_MINES` evaluator to support isolated mines where `cross_colliery_cds = []`.
2. **Remediate Empty Dossier Apex Seal Gate (GAP-M2-04, GAP-M2-05)**:
   - In `SealDossierUseCase.ts`, generate an empty manifest or permit sealing when no mandatory checklist items were defined, rather than hard-blocking apex progression.
   - Wire `sealDossierUseCase.seal(...)` into `RoutingActionService.ts` before advancing to apex trigger states.
3. **Remediate Automated M2 $\rightarrow$ M3 Claim Hand-off (GAP-M3-01, GAP-M3-02)**:
   - Implement an automated reaction (via EventBus `WORKFLOW_UPDATED` or background job) when a proposal reaches `Published` (or `GazetteS9Published` / `Sec19Published` / `DeedExecuted`) to automatically populate and lock `claims.share_register`.
   - Ensure Direct Purchase proposals properly populate candidate shares so legitimate landowners match in Tier 1 / Tier 2 without defaulting to 0% MISMATCH.
