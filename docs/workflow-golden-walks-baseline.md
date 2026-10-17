# COALRR M2 Workflow Golden Walks — Baseline Snapshot

> **Status**: RATIFIED CURRENT-HEAD BASELINE (Phase 0 Artifact)  
> **Date**: 2026-10-14  
> **Author**: Lead Workflow Architect  
> **Regimes**: Coal Bearing Areas (Acquisition and Development) Act 1957, Direct Purchase, RFCTLARR 2013

---

## 1. Architectural Baseline Overview

In COALRR, land acquisition proposals navigate through statutory state machines configured in PostgreSQL (`public.workflow_states` and `public.workflow_transitions`). At the current codebase HEAD (`3c64def`), workflow lifecycle tracking is split across dual spines:
1. Primary state machine spine: `public.process_instance.current_phase` (polymorphically linked to `acquisition.acq_proposal` via `entity_type = 'acq_land_schedule'`).
2. Secondary proposal row spine: `acquisition.acq_proposal.overall_status` and `acquisition.acq_proposal.current_stage_cd`.
3. Ad-hoc plot locking mechanism: `public.entity_flag` (`flag_code = 'plots_locked'`) and fallback property `(proposal as any).plots_locked`.

This document records the exact step-by-step transition routes, task spawn events, mutability gates, 409 Conflict triggers, and lock timings for the three principal statutory acquisition regimes.

---

## 2. Walk 1: Coal Bearing Areas (Acquisition & Development) Act 1957 (Mode 1)

### 2.1 Initial Creation & Proposal Bootstrapping
- **API Entrypoint**: `POST /api/proposals` (or `POST /api/schedules`)
- **Payload Validation**: `CreateProposalSchema` (`src/shared/schemas/proposal.schema.ts`)
- **Use Case**: `CreateProposalUseCase.execute` (`src/application/use-cases/proposal/CreateProposalUseCase.ts`)
- **Project Boundary Gate**:
  - `projectRepository.findById(request.project_id)`: Project must exist and must be locked (`project.isLocked() === true`), otherwise returns failure (`"Project must be locked"`).
- **Initial Entity State**:
  - `Proposal.create(...)` initializes domain state with `state = 'Drafting'`.
  - Proposal row written to `acquisition.acq_proposal` via `PrismaAcqProposalRepository.save()`:
    - `overall_status = 'Drafting'`
    - `current_stage_cd = 'Drafting'`
    - `is_within_pr_limit = true`
  - Action history recorded in `public.workflow_action_history`:
    - `entity_type = 'acq_land_schedule'`, `workflow_code = 'LAND_SCHEDULE'`, `action = 'PROPOSAL_INITIATED'`, `from_state = 'DRAFT'`, `to_state = 'Drafting'`.
  - Default flags created in `public.entity_flag`: `requires_board_approval` (true), `has_debottar_land` (false), `has_tribal_land` (false), `has_formal_negotiation` (false).
- **Workflow Initialization**:
  - Executed via `LandAcqWorkflowService.initProposalWorkflow(proposal.id, acqModeId = 1, userId)`:
    - Resolves initial phase template: `CBA_SECTION_4`.
    - Creates `public.process_instance` with `current_phase = 'CBA_SECTION_4'`, `status = 'ACTIVE'`.
    - Spawns initial tasks via `TaskWorkflowEngine.spawnPhaseTasks()`:
      1. Upload Plot Schedule (`step_order = 1`, `is_blocking = true`, assigned to initiating officer)
      2. Land Classification & Valuation (`step_order = 2`, `is_blocking = true`)
    - Syncs proposal row:
      - `current_stage_cd = 'Drafting'`
      - `overall_status = 'Drafting'`

### 2.2 Hop-by-Hop Transition Path (CBA Act Mode 1)

```mermaid
flowchart TD
    S0["Drafting (CBA_SECTION_4)"] -->|submit_to_unit| S1["UnitSubmitted"]
    S1 -->|verify_cross_colliery| S2["CrossCollieryVerification"]
    S2 -->|reconcile_plots| S3["Reconciled"]
    S3 -->|forward_to_area| S4["AreaVetting"]
    S4 -->|forward_to_hq| S5["HqVetting"]
    S5 -->|request_director_consent| S6["DirectorConsentPending"]
    S6 -->|submit_for_cmd_sanction| S7["CmdSanctionPending"]
    S7 -->|record_admin_approval| S8["AdministrativeApproval (Dossier Sealed)"]
    S8 -->|issue_s4_gazette| S9["GazetteS4Pending"]
    S9 -->|publish_s4_gazette| S10["GazetteS4Published"]
    S10 -->|prepare_s7_survey| S11["Sec7Preparation"]
    S11 -->|issue_s7_gazette| S12["GazetteS7Pending"]
    S12 -->|publish_s7_gazette| S13["GazetteS7Published"]
    S13 -->|conduct_paf_census| S14["CensusInProgress"]
    S14 -->|issue_s9_gazette| S15["GazetteS9Pending"]
    S15 -->|publish_s9_gazette| S16["GazetteS9Published"]
    S16 -->|issue_s11_vesting| S17["GazetteS11Pending"]
    S17 -->|publish_s11_vesting| S18["GazetteS11Published"]
    S18 -->|apply_revenue_mutation| S19["MutationPending"]
    S19 -->|complete_acquisition| S20["Published (Terminal)"]
```

1. **Hop 1: `Drafting` → `UnitSubmitted`**
   - Trigger: `POST /api/workflow/transition` with `targetPhase = 'UnitSubmitted'`.
   - Authorization: Required permission `acquisition.submit`.
   - Justification: Required comment (BR-29, non-empty string).
   - Gate: All blocking tasks in `CBA_SECTION_4` must have `status = 'COMPLETED'`.
   - Effect:
     - `process_instance.current_phase` advances to `'UnitSubmitted'`.
     - `acq_proposal.current_stage_cd` set to `'UnitSubmitted'`.
     - `acq_proposal.overall_status` set to `'InApproval'`.
     - Mutability: `allows_edit` becomes `false` in `public.workflow_states`. Plots locked.
2. **Hop 2: `UnitSubmitted` → `CrossCollieryVerification` → `Reconciled`**
   - Intra-phase & cross-colliery overlap verification.
   - Tasks: Check adjacent colliery boundary coordinates against master GIS / colliery boundaries.
3. **Hop 3: `Reconciled` → `AreaVetting`**
   - Role: Area Survey Officer / Staff Officer (Land).
   - Tasks: Review plot classification, land rates, tenanted vs government vs forest land.
4. **Hop 4: `AreaVetting` → `HqVetting`**
   - Role: General Manager (Land & Revenue) HQ.
   - Tasks: Corporate scrutiny and alignment with coal production targets.
5. **Hop 5: `HqVetting` → `DirectorConsentPending` → `CmdSanctionPending`**
   - Consent from Director Technical / Director Planning & Projects.
   - Submission to Chairman-cum-Managing Director (CMD) for sanction.
6. **Hop 6: `CmdSanctionPending` → `AdministrativeApproval` (Apex Gate & Sealing)**
   - Gate Entry: Proposal enters apex approval stage.
   - Automatic Trigger: `SealDossierUseCase` compiles immutable case docket (`dossier-seal-<id>.zip`) into `file_record` with SHA-256 manifest (BR-21).
   - Post-seal: Whitelist-only mutation; unauthorized tampering recorded as `BROKEN`.
   - Board Escalation Fork: If `tot_acq_area > 500` acres or `grand_total_cost_est > 200,000,000` (or `requires_board_approval = true`), branches to `BoardEscalation` before proceeding.
7. **Hop 7 to 11: Statutory Gazette Notifications (Central Government / Ministry of Coal)**:
   - Section 4 (Intention to acquire): `GazetteS4Pending` → `GazetteS4Published`.
   - Section 7 (Objections & power to enter/survey): `Sec7Preparation` → `GazetteS7Pending` → `GazetteS7Published`.
   - Section 9 (Subordinate survey & PAF hearing): `CensusInProgress` → `GazetteS9Pending` → `GazetteS9Published`.
   - Section 11 (Vesting of land in Central Government / CIL subsidiary): `GazetteS11Pending` → `GazetteS11Published`.
8. **Hop 12: Mutation & Terminal Completion**:
   - `MutationPending`: RoR mutation executed with State Revenue Tahsildar.
   - Terminal: `Published` (`process_instance.status = 'COMPLETED'`, `overall_status = 'APPROVED'`).

---

## 3. Walk 2: Direct Purchase (Mode 6)

### 3.1 Initial Creation & Bootstrapping
- **Workflow Code**: `MODULE_CODES.LAND_SCHEDULE_DP` (`'LAND_SCHEDULE_DP'`).
- **Initial Phase**: `DP_PREPARATION`. Initial State: `Drafting`.
- **Initial Tasks Spawned**:
  1. Entry of Mouza & Plot Schedule details.
  2. Owner title verification (Khatian check).
  3. Pre-negotiation rate benchmark estimation.

### 3.2 Hop-by-Hop Transition Path (Direct Purchase Mode 6)

```mermaid
flowchart TD
    D0["Drafting (DP_PREPARATION)"] -->|submit_unit| D1["UnitSubmitted"]
    D1 -->|vet_area| D2["AreaVetting"]
    D2 -->|vet_hq| D3["HqVetting"]
    D3 -->|consent_director| D4["DirectorConsentPending"]
    D4 -->|sanction_cmd| D5["CmdSanctionPending"]
    D5 -->|admin_approval| D6["AdministrativeApproval (Dossier Sealed)"]
    D6 -->|issue_docket| D7["DocketIssued"]
    D7 -->|commence_negotiation| D8["NegotiationInProgress"]
    D8 -->|finalize_rates| D9["RateFinalized"]
    D9 -->|prepare_deed| D10["DeedExecutionPending"]
    D10 -->|execute_deed| D11["DeedExecuted"]
    D11 -->|release_compensation| D12["CompensationPending"]
    D12 -->|apply_mutation| D13["MutationPending"]
    D13 -->|complete_dp| D14["Published (Terminal)"]
```

1. **Vetting & Sanction**:
   - Standard administrative hierarchy (`UnitSubmitted` → `AreaVetting` → `HqVetting` → `CmdSanctionPending` → `AdministrativeApproval`).
   - Apex sanction seals the docket (BR-21).
2. **Commercial Negotiation Cycle**:
   - `DocketIssued`: Direct Purchase Committee formally constituted.
   - `NegotiationInProgress`: Bilateral negotiation with landholders. Rate agreements entered.
   - `RateFinalized`: Formal consensus on per-decimal / per-acre purchase price.
3. **Deed Registration & Statutory Bypass**:
   - `DeedExecutionPending` → `DeedExecuted`: Registered sale deed executed before District Sub-Registrar (`deed_reg_no` populated).
   - **BR-4 Invariant Bypass**: Because Mode 6 uses registered sale deeds, the physical possession pre-condition (`SIGNED_LOCKED`) is bypassed for compensation release (`CheckConvergenceUseCase`).
4. **Compensation & Mutation**:
   - `CompensationPending`: Financial payout processed through disbursement module.
   - `MutationPending` → `Published`: Mutation completed, acquisition closed.

---

## 4. Walk 3: RFCTLARR 2013 (Mode 2)

### 4.1 Initial Creation & Bootstrapping
- **Workflow Code**: `MODULE_CODES.LAND_SCHEDULE_RFCTLARR` (`'LAND_SCHEDULE_RFCTLARR'`).
- **Initial Phase**: `RFCTLARR_SECTION_11`. Initial State: `Drafting`.
- **Initial Tasks Spawned**:
  1. Social Impact Assessment (SIA) preliminary report upload.
  2. Section 11 preliminary land schedule formulation.

### 4.2 Hop-by-Hop Transition Path (RFCTLARR Mode 2)

```mermaid
flowchart TD
    R0["Drafting (RFCTLARR_SECTION_11)"] -->|submit_unit| R1["UnitSubmitted"]
    R1 -->|vet_area| R2["AreaVetting"]
    R2 -->|vet_hq| R3["HqVetting"]
    R3 -->|consent_director| R4["DirectorConsentPending"]
    R4 -->|sanction_cmd| R5["CmdSanctionPending"]
    R5 -->|admin_approval| R6["AdministrativeApproval (Dossier Sealed)"]
    R6 -->|submit_state_la| R7["StateLaApplicationPending"]
    R7 -->|deposit_80pct_cost| R8["CostDepositPending"]
    R8 -->|issue_sec19| R9["Sec19Pending"]
    R9 -->|publish_sec19| R10["Sec19Published"]
    R10 -->|apply_mutation| R11["MutationPending"]
    R11 -->|complete_rfctlarr| R12["Published (Terminal)"]
```

1. **State Requisition & SLAO Handover**:
   - After apex sanction (`AdministrativeApproval`), CIL submits formal acquisition application to State District Collector: `StateLaApplicationPending`.
2. **Statutory 80% Cost Deposit**:
   - `CostDepositPending`: 80% estimated compensation deposited in treasury with Special Land Acquisition Officer (SLAO) before taking possession.
3. **Declaration & Vesting**:
   - Section 19 declaration published in State Gazette: `Sec19Pending` → `Sec19Published`.
4. **Possession Handover & Closure**:
   - Physical possession taken under Section 38/40 (triggers M5 `possession.record.status = 'SIGNED_LOCKED'` and trigger sets `poss_status = 'TAKEN'`).
   - `MutationPending` → `Published`: Final vesting.

---

## 5. Mutability, Locking & 409 Conflict Matrix

### 5.1 Mutability Evaluation Formula (Current HEAD)
At HEAD, mutability is calculated via composite heuristic:
```typescript
const isEditable = (
  isDbEditable ||
  isDraftingState(proposal.overall_status) ||
  isDraftingState(proposal.current_stage_cd) ||
  isLimitBreached
) && (
  !proposal.plots_locked || isLimitBreached
);
```

### 5.2 409 Conflict Conditions by Endpoint

| API Endpoint | HTTP Method | Condition Triggering 409 Conflict | Error Message |
|---|---|---|---|
| `/api/proposals/[id]/plots` | `POST` | `!isDrafting \|\| (isPlotsLocked && !isLimitBreached)` | `Cannot add plots to proposal in stage: ${stage} (plots locked: ${locked})` |
| `/api/proposals/[id]/plots/[plot_no]` | `PUT` | `!isDrafting \|\| (isPlotsLocked && !isLimitBreached)` | `Cannot update plot: proposal is locked in stage: ${stage}` |
| `/api/proposals/[id]/plots/[plot_no]` | `DELETE` | `!isDrafting \|\| (isPlotsLocked && !isLimitBreached)` | `Cannot delete plot: proposal is locked in stage: ${stage}` |
| `/api/proposals/[id]/plots/lock` | `POST` | `proposal.plots_locked === true` | `Plots already locked` (returns 400 or idempotent 200) |
| `/api/proposals/[id]/cost-sheet` | `PATCH` | `!isDrafting && !isLimitBreached` | `Cost sheet cannot be modified once proposal is in approval` |
| `/api/proposals/[id]/rates` | `PATCH` | `!isDrafting && !isLimitBreached` | `Rates cannot be modified once proposal is in approval` |

### 5.3 Limit Breach Carve-Out Behavior
- If `ProjectLimitService` detects that the proposal breaches project master baseline area or financial limits, the proposal state transitions to `LimitBreached` (`overall_status = 'LimitBreached'`).
- In this state, `isLimitBreached` evaluates to `true`.
- **Deliberate Mutability Bypass**: The system deliberately bypasses `plots_locked = true` and `allows_edit = false` to allow project officers to modify plot schedules and adjust rate estimates directly without database administrator intervention.
- Once plots or rates are adjusted so that the proposal is within project limits, the proposal returns to `Drafting` and normal mutability rules resume.
