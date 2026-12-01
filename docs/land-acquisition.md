# Land Acquisition & Proposal Module

Manages the full lifecycle of Land Acquisition Proposals (LAPs) under CIL colliery projects, from initiation through plot scheduling, checklist compliance, and submission for approval.

## Architecture

- **Use Cases:** See `src/application/use-cases/proposal/`
- **Repository:** `PrismaAcqProposalRepository` (`src/infrastructure/persistence/repositories/`) — single source of truth for all `acq_proposal` and `plot_schedule` DB access
- **DI Wiring:** `src/infrastructure/di/modules/proposal.di.ts`
- **API Routes:** `src/app/api/proposals/`, `src/app/api/schedules/`
- **UI Modules:** `src/modules/land-acquisition/`, `src/modules/proposal/`
- **Validation Schemas:** `src/core/validation/schemas/proposal.schema.ts`

## Proposal Initiation Modal (`CreateProposalDialog.tsx`)

- **High-Speed 2-Step Wizard**:
  - **Step 1: Mode & Basic Parameters**: Workflow Type (Standard vs Draft PR Stage 1.4), Target Mining Project (`<ProjectSelect lockedOnly />`), Primary Acquisition Mode (`STANDARD_ACQ_MODES`: Direct Purchase, CBA Act, RFCTLARR Act), Proposal Reference No, and Notification/Proposal Date.
  - **Step 2: Techno-Economic Rates & Justification**: Per-acre compensation rates (Tenancy with emp, Tenancy without emp, Govt land, Forest land) + Form-XXII Item 8 inevitable justification.
- **Auto-Selected Proposal Date**: The "Notification / Proposal Date" field automatically pre-selects the current date (`format(new Date(), 'yyyy-MM-dd')`) upon form initialization and whenever the modal opens, eliminating manual date picking while preserving calendar picker adjustment capability.
- **Redundancy Cleanup**: Primary Acquisition Mode options render strictly `STANDARD_ACQ_MODES` (Direct Purchase, CBA Act, RFCTLARR Act). The "Draft Project Expansion / Checklist 1.4" option is removed from the primary mode picker because Draft PR Stage is already selected at the top level as `DRAFT_PR_CHECKLIST_1_4`.
- **UI Conditional Hiding**: When "Draft PR Stage (Checklist 1.4)" is selected, the Primary Acquisition Mode picker is automatically hidden.
- **Dynamic Master Mapping**: Primary Acquisition Mode maps directly to `master.acqu_mode.acq_mode_id` (`1` = CBA, `2` = RFCTLARR, `6` = Direct Purchase).
- **SOP Exceptional Cases**: Exceptional case declarations (Debottar Land, Tribal Land, Formal Negotiations) are managed inside the proposal workspace tabs after creation.

## API Endpoints

| Method | Route | Permission | Description |
|--------|-------|------------|-------------|
| GET | `/api/schedules` | `acquisition.view` | List all proposals |
| POST | `/api/schedules` | `acquisition.create` | Create a new proposal |
| GET | `/api/schedules/[id]` | `acquisition.view` | Get proposal details |
| PATCH | `/api/schedules/[id]` | `acquisition.edit` | Update proposal |
| POST | `/api/proposals` | `PROPOSAL_CREATE` | Initiate enterprise proposal |
| POST | `/api/proposals/generate-ref` | `proposal.create` | Generate statutory reference numbers |
| POST | `/api/proposals/[id]/plots` | `acquisition.edit` | Add plots to proposal (returns 409 Conflict if locked/not Drafting) |
| GET | `/api/proposals/[id]/plots/[plot_no]` | `acquisition.view` | Get plot details |
| PUT | `/api/proposals/[id]/plots/[plot_no]` | `acquisition.edit` | Edit a plot (returns 409 Conflict if locked/not Drafting) |
| PATCH | `/api/proposals/[id]/plots/[plot_no]/status` | `proposal.edit` | Update acquisition status and net area balances (returns 409 Conflict if locked/not Drafting) |
| DELETE | `/api/proposals/[id]/plots/[plot_no]` | `acquisition.edit` | Delete a plot (returns 409 Conflict if locked/not Drafting) |
| PUT | `/api/proposals/[id]/cost-sheet` | `proposal.edit` | Update calculation cost sheet (returns 409 Conflict if locked/not Drafting) |
| GET | `/api/proposals/[id]/rates` | `proposal.view` | Fetch per-acre valuation rates |
| PATCH | `/api/proposals/[id]/rates` | `proposal.edit` | Update per-acre valuation rates (allowed in Drafting or LimitBreached) |
| POST | `/api/proposals/[id]/plots/[plot_no]/prior-purchase` | `proposal.edit` | Attest prior purchase; derives Annexure A/B/C and marks plot DROPPED if P >= T |
| GET | `/api/proposals/[id]/limits` | `proposal.view` | Project limit compliance check |
| GET | `/api/proposals/[id]/milestones` | `proposal.view` | Fetch proposal milestones |
| POST | `/api/proposals/[id]/milestones` | `proposal.view` | Record a new proposal milestone |
| GET | `/api/claims` | `claim.view` | List Form-I land claims |
| POST | `/api/claims` | `claim.create`, `citizen.formA.submit` | Submit Form-I claim (Wizard Journey B) |
| PATCH | `/api/claims/[id]` | `claim.edit`, `citizen.formA.submit` | Update draft Form-I claim step |
| POST | `/api/claims/[id]/adjudicate` | `claim.adjudicate` | Adjudicate an UNVERIFIED claim against an existing register slice |
| POST | `/api/claims/[id]/reject` | `claim.reject` | Reject a claim with reason + remarks (enables re-file) |

## Form-I Claim Tracks — Recorded Owner vs UNVERIFIED (Adjudication)

Form-I intake resolves the claimant against the ROR-derived share register and branches:

| Track | `ownership_source` | `match_status` | Path to payment |
| :--- | :--- | :--- | :--- |
| Recorded owner | `RECORDED_OWNER` / `INHERITED` / … | `MATCH` (slice linked at intake) | Title clearance → `PaymentEligible` |
| Unregistered claimant | `UNREGISTERED_CLAIMANT` | `UNVERIFIED` (no slice) | Officer adjudication links an existing slice and flips to `MATCH`, then title clearance |

- UNVERIFIED intake requires the false-claim declaration (Q16), a title-proof document, and occupies one of `CLAIM_UNVERIFIED_OPEN_QUOTA` (3) open slots per PAN per proposal.
- Adjudication (`POST /api/claims/[id]/adjudicate`) may only link an `UNCLAIMED` slice on the same plot whose owner matches the claimant PAN, and never more acres than the slice carries. The link, `match_status = 'MATCH'` and the `TitleCleared` transition commit in one transaction.
- No slice available ⇒ `claims.share_register_amendment_required`; the system never fabricates register rows from a citizen declaration.
- Rejection (`POST /api/claims/[id]/reject`) records reason + remarks, releases the linked slice, and sets `Rejected` / `match_status = 'REJECTED'`. A rejected citizen may re-file a fresh Form-I that supersedes the prior claim (`supersedes_claim_id`, validated by id + citizen + plot + inactive state).
- Payment lockout: payroll line creation and the 4-way convergence gate both refuse UNVERIFIED claims (`claims.adjudication_required`, Pillar 2 `CLAIM_NOT_PAYMENT_ELIGIBLE`).
- Full walkthrough: [`docs/form-i-claim-flow.md`](form-i-claim-flow.md) §6.

## Modular Section UI Architecture (`src/modules/land-acquisition/components/sections/`)

The proposal workspace page is structured into focused, single-responsibility child section components:
- **`ProposalHeaderSection.tsx`**: Top-level header hosting the **`<ProposalActionCenterBanner />`** Command Center.
- **`ProposalOverviewSection.tsx`**: Key metrics stat tiles, land category breakdown, and colliery metadata.
- **`ProposalChecklistSection.tsx`**: Wraps `GenericChecklistWorkspace` with dynamic `show_if` rules and Document Engine replace/resubmit workflow.
- **`ProposalMilestonesSection.tsx`**: Wraps `ManualMilestonePanel` for mode-specific statutory milestone dependencies.
- **`ProposalPlotsSection.tsx`**: Wraps `PlotScheduleManager` for plot selection and Annexure A/B/C breakdown.
- **`ProposalWorkflowSidebarSection.tsx`**: Right 4-column sidebar assembling `<ApprovalPanel />`, `<WorkflowTimelineFeed />`, and `<LimitCheckPanel />`.

## Lazy Loading & Performance Optimization Strategy

- **Dynamic Lazy Imports**: Heavy tab sections (`ProposalChecklistSection`, `ProposalPlotsSection`, `ProposalMilestonesSection`, `ProposalWorkflowSidebarSection`) are loaded dynamically using Next.js `next/dynamic` with `ssr: false` and custom skeleton fallbacks (`SectionSkeleton.tsx`).
- **Initial Render Optimization**: Initial page load completes in **<100ms** by deferring heavy child section bundle evaluation until tab activation, eliminating layout shifts.

## Proposal Page Layout (12-Column Responsive Grid)

- **Top**: **`<ProposalHeaderSection />`** Command Center Header.
- **Left 8-Column Area (Tabbed Workspace)**:
  - **Overview Tab**: `<ProposalOverviewSection />` (Summary stat tiles, tenancy vs govt/forest land breakdown).
  - **Compliance Checklist Tab**: `<ProposalChecklistSection />` (Dynamic requirement rules, document uploads, Form VII & XXII resubmissions).
  - **Plots & Annexures Tab**: `<ProposalPlotsSection />` (Plot schedule table with Mouza, Annexure A/B/C breakdown, and Land Types).
  - **Statutory Milestones Tab**: `<ProposalMilestonesSection />` (Statutory notifications and registration milestones).
- **Right 4-Column Sidebar**:
  - `<ProposalWorkflowSidebarSection />` combining `<ApprovalPanel />`, `<WorkflowTimelineFeed />`, and `<LimitCheckPanel />`.

## Checklist Service Architecture (`master.checklist_requirement_rule` & `public.checklist_submission`)

- **Dropping of Legacy `master.checklist` (M59)**:
  - The static `master.checklist` table (226 dead rows) was permanently dropped in Migration M59.
  - Checklist compliance is dynamically resolved via `master.checklist_requirement_rule` and `public.process_step_definition`.
- **Database Model Mapping & Standard Constants**:
  - `master.checklist_requirement_rule`: Primary key is `chk_id` (`UUID`), unique requirement code is `chk_code` (`VarChar(50)`).
  - `public.checklist_submission`: `chk_id` FK references `checklist_requirement_rule.chk_id` (aligned from `requirement_id` in M52, satisfying BR-19 and ADR DEC-6). `checkable_type` MUST match `ACQ_LAND_SCHEDULE` (`'acq_land_schedule'` imported from `@/core/config/module-codes.config.ts`).
  - **Multi-Tier Caching**: Checklist rules are cached via `ConfigCacheService` (L1 Process RAM + L2 Redis) to avoid DB load.
  - **Single Source of Truth Validation**: Rule metadata is validated with `ChecklistRequirementRuleSchema` in `src/shared/schemas/checklist-rule.schema.ts`.
- **Dynamic AST Grammar & Context Fields (`show_if`)**:
  - Condition evaluation uses typed Abstract Syntax Tree (AST) expressions (`{ op, field, value }`) evaluated by `ConditionEvaluator.ts`.
  - The owning process definition (`LAND_SCHEDULE` in `public.process_definition`) explicitly declares evaluated context fields in `config_json.context_fields` (`acq_mode_id`, `acq_mode`, `workflow_code`, `has_forest_land`, `has_tenancy_land`, etc.) to prevent silent-false evaluation bugs.
- **Mode-Wise Filtering (`show_if`)**:
  - **Direct Purchase (`acq_mode_id = 6`)**: Renders 11 Universal Core items + 2 Direct Purchase items (*Landowner Title Search Report 13 Years* & *Tripartite Rate Valuation Committee Minutes*) + Form VII & Form XXII. Suppresses all CBA statutory forms (Form II, III, VIII, XVI, XXIV, 1A/1B) and RFCTLARR Board copies.
  - **CBA Act (`acq_mode_id = 1`)**: Renders Sec 4, Sec 7 Gazette Notifications, Form XVI 5-Point Certificate, Form II, Form III, Form VIII, Form XXIV, Form 1A/1B.

## Document Engine Single Instance File Replacement

- **Single File Record Rule**: Regenerating a form (Form-VII, Form-XXII) for a `document_instance` automatically deletes the previous file record and physical file (`deleteFileUseCase`) before saving the new buffer.
- Prevents file record duplication and orphaned storage files.

## Proposal Lifecycle — Single-Writer State Spine Architecture (M2 Release)

Following the M2 Workflow Simplification-by-Deletion, the proposal lifecycle operates strictly on a **Single-Writer State Machine Spine**:
1. **Single Operational State (`public.process_instance.current_phase`)**: Reflects the active workflow phase, written exclusively by `TaskWorkflowEngine`. Granular stage column `current_stage_cd` has been dropped in Migration M72.
2. **Synchronized Macro Status (`acquisition.acq_proposal.overall_status`)**: Updated atomically by `TaskWorkflowEngine` during phase transitions to reflect coarse domain states (`Drafting`, `LimitBreached`, `InApproval`, `Approved`, `Published`, `Rejected`).
3. **Dynamic Mutability (`workflowStateService.allowsEdit`)**: Capability is queried on-demand from `public.workflow_states.allows_edit`. Legacy entity flag `plots_locked` has been dropped in Migration M73.
4. **Canonical Workflow Namespaces**: Every proposal resolves its canonical machine via `resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, acqModeId)` to one of `LAND_SCHEDULE_CBA` (mode 1), `LAND_SCHEDULE_RFCTLARR` (mode 2), or `LAND_SCHEDULE_DP` (modes 3–6). Initial state is `Drafting` across all modes.

### Unified Forward / Return & Review Dialog UX
- **`<UnifiedRoutingActionDialog />`**: Unified modal for all forward transitions, supervisor returns, and escalation paths.
  - Dynamically queries `TransitionRouter` to compute eligible desks, scoped assignees, and suggestions.
  - Enforces mandatory minimum 20-character justification (BR-29) and optional recommendation directives.
  - Evaluates blocking task clearance, mandatory checklist rules, and `SectionRegistry` readiness.
- **`<SectionStatusCards />`**: Interactive status banner displayed directly in the proposal workspace showing real-time completeness across Plot Schedule, Valuation Rates, Compliance Checklist, and Documents. Forwarding is blocked with descriptive errors if any mandatory section is incomplete.
- **Review-Only Advisory Consultation Flow (BR-33)**:
  - Officers can route proposals for legal, finance, or survey consultation using action `REVIEW_REQUEST`.
  - Review-only actions do NOT advance the state machine or alter `allows_edit`.
  - Spawns a non-blocking advisory task rendered via `<ReviewAdvisoryTaskCard />`.
  - Reviewers respond via `REVIEW_RESPONSE`, satisfying the consultation without mutating the macro phase.
- **`<ReExecuteRouteDialog />`**: Supports atomic re-execution to correct misrouted actions before downstream tasks commence (BR-30).

### `LimitBreached` Self-Remediation Path
When a proposal exceeds project land limits or budget ceilings during plot schedule generation or rate valuation:
1. `ProjectLimitService` flags the breach, and the proposal transitions into macro state `LimitBreached`.
2. Unlike static lock patterns, `public.workflow_states` explicitly sets `allows_edit = true` for `LimitBreached`.
3. Unit and Area officers retain permission to add/remove plots, update per-acre rates, or adjust mouzas to bring the proposal back within approved project bounds.
4. Once metrics are remediated, the proposal forwards back to `Drafting` or `UnitSubmitted` without administrative database intervention.

### CBA (A&D) Act 1957 — `acq_mode_id = 1` (`LAND_SCHEDULE_CBA`, 23 States)

```
CBA_PREPARATION (Drafting)
  → CBA_UNIT_VERIFICATION (UnitSubmitted)
  → CBA_CROSS_COLLIERY (CrossCollieryVerification)
  → CBA_AREA_VERIFICATION (AreaVetting)
  → CBA_HQ_VERIFICATION (HqVetting)
  → CBA_BOARD_ESCALATION (BoardEscalation)
  → CBA_FINAL_APPROVAL (AdministrativeApproval)
  → Section4Unit → Section4Area → Section4Hq (GazetteS4Pending)
  → Section7Unit (Sec7Preparation) → Section7Area → Section7Hq (GazetteS7Pending)
  → Section9Unit → Section9Area → Section9Hq (GazetteS9Pending - FORK & Satellite Freeze)
  → Section11Unit → Section11Area → Section11Hq (GazetteS11Pending)
  → Published / Rejected (Terminal)
```

### Direct Purchase — `acq_mode_id = 6` (`LAND_SCHEDULE_DP`, 19 States)
*Post-sanction divergence: Direct Purchase replaces CBA gazette notifications with private docket negotiation, deed execution, and mutation:*

```
DP_PREPARATION (Drafting)
  → DP_AREA_REVIEW (AreaVetting)
  → DP_HQ_REVIEW (HqVetting)
  → DP_CMD_APPROVAL (CmdSanctionPending)
  → AdministrativeApproval
  → DP_DOCKET_ISSUED (DocketIssued)
  → DP_NEGOTIATION (NegotiationInProgress)
  → DP_RATE_FINALIZATION (RateFinalized)
  → DP_DEED_EXECUTION (DeedExecutionPending)
  → DP_COMPENSATION (CompensationPending)
  → DP_MUTATION (MutationPending)
  → Published / Rejected (Terminal)
```

### RFCTLARR Act 2013 — `acq_mode_id = 2` (`LAND_SCHEDULE_RFCTLARR`, 17 States)
*Post-sanction divergence: RFCTLARR replaces CBA gazette notifications with State Collector requisition, estimated cost deposit, Section 19 declaration, and mutation:*

```
RFCTLARR_PREPARATION (Drafting)
  → RFCTLARR_AREA_REVIEW (AreaVetting)
  → RFCTLARR_HQ_REVIEW (HqVetting)
  → RFCTLARR_CMD_APPROVAL (CmdSanctionPending)
  → AdministrativeApproval
  → RFCTLARR_STATE_LA_APP (StateLaApplicationPending)
  → RFCTLARR_COST_DEPOSIT (CostDepositPending)
  → RFCTLARR_SEC19_NOTIFICATION (Sec19Pending - FORK)
  → Sec19Published
  → RFCTLARR_MUTATION (MutationPending)
  → Published / Rejected (Terminal)
```

### Task Types

| Type | Description | Blocking? |
|------|-------------|-----------|
| `CHECKLIST` | Checklist submission (e.g., CL-1.2 for DP) | Yes |
| `DATA_ENTRY` | Plot schedule, cost calculation, adjacent mines | Yes |
| `SIGNATURE` | Document signing (Form-VII, XVI, XXII) | Yes |
| `REVIEW` | HQ parallel review (GM Planning/Safety/Finance) | Yes |
| `APPROVAL` | CMD/Board approval (manual process) | Yes |
| `MILESTONE` | Statutory gazette notifications | Yes |

### Role-Based Task Assignment

Tasks are assigned by `required_role` (exact match with DB `role.name`). The snapshot service classifies tasks as:
- `ACTIONABLE_BY_ME` — current user's role matches the task's `required_role`
- `WAITING_ON_ASSIGNEE` — another role needs to act

The `nextSuggestedRecipient` field pre-populates the forwarding dialog with the next signatory's role and task.

### Form-VII Joint Reconciliation Signature Flow & Cross-Colliery Routing
Form-VII requires a 12-signature joint reconciliation across colliery boundaries:
1. **Purchasing Colliery (Steps 1–6)**: Land Clerk, Survey Officer, Project Manager, Project Agent, Area Land Officer, Area General Manager.
2. **Adjacent Colliery (Steps 7–12)**: Adjacent Land Clerk, Adjacent Survey Officer, Adjacent Project Manager, Adjacent Project Agent, Adjacent Area Land Officer, Adjacent Area General Manager.
3. Seeding rule: `document_template_signature.seed.ts` seeds all 12 signature rules. Computed dynamically in `FormVIIResolver.ts`.

#### Multi-Target Routing & Form-VII Cloning
- When a proposal is forwarded to the `CrossCollieryVerification` stage, the workflow engine uses `MULTI_TARGET` routing, sending action assignments to all mines listed in the `cross_colliery_cds` array.
- The **Checklist Service** dynamically spawns "virtual" rules for Form-VII by reading the same array (e.g., generating 3 virtual Form-VII slots if 3 adjacent mines are involved).
- If an adjacent mine rejects the proposal, the system automatically voids all associated target-specific Form-VII instances via the `PROPOSAL_RETURNED` domain event, ensuring a complete reset of the joint measurement process.

## Business Logic Rules & Categorization

### Dynamic Land Type Categorization (`buildLandCategoryMap`)
Land classification is driven dynamically by `master.landtype_master` hierarchy traversal rather than hardcoded IDs or static string names:
- **`TENANCY`**: Private tenancy land (Rayati, etc.)
- **`PATTA`**: Patta land / Forest Patta land
- **`GOVT`**: Government / PSU / Prior Govt land
- **`FOREST`**: Revenue Forest / Protected Forest / Notified Forest land

### Job Count Calculation Rule
- **Employment Quota**: Only `TENANCY` and `PATTA` land types contribute to the calculated employment quota (`Math.floor((tenancyLand + pattaLand) / 2)`).
- **Zero Jobs**: Government and Forest land types strictly yield **0 jobs**.

### Acquisition Mode Master Mapping (`master.acqu_mode`)
- `1`: CBA (A&D) Act 1957 (`cba_act`)
- `2`: RFCTLARR Act 2013 (`rfctlarr`)
- `3`: LTS / Transfer of Government Land (`govt_transfer`)
- `4`: Lease Government Land (`lease_govt`)
- `5`: Diversion of Forest Land (`forest_diversion`)
- `6`: Direct Purchase (`direct_purchase`)

---

## 3-Layer Lock Points Enforcement (See `docs/m2.md` §6 for Full Details)

Plot schedule additions, edits, deletions, per-acre valuation rate updates, and calculation cost sheet modifications are strictly restricted to editable drafting states (`allows_edit = true` via `WorkflowStateService` or `overall_status === 'Drafting'`) and the `LimitBreached` state:

1. **Layer 1: API Route Guards (HTTP 409 Conflict)**:
   - `POST/PUT/DELETE /api/proposals/[id]/plots...`, `PUT /api/proposals/[id]/cost-sheet`, and `PATCH /api/proposals/[id]/rates` verify that the proposal is in an editable drafting state or `LimitBreached`.
   - If forwarded past drafting (e.g. `UnitSubmitted` onward) and not in `LimitBreached`, endpoints immediately return `409 Conflict` with `{ error: 'Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.' }` or `{ error: 'Calculation sheet is locked. Cost calculations can only be edited during the Drafting state.' }`.
2. **Layer 2: Domain Layer & Use Case Enforcement (Result<T, E> Fail)**:
   - `AddPlotsToProposalUseCase`, `UpdatePlotUseCase`, `DeletePlotUseCase`, `UpdateProposalCostSheetUseCase`, and `UpdateProposalRatesUseCase` evaluate:
     ```typescript
     const isLimitBreached = proposal.overall_status === 'LimitBreached' || proposal.current_stage_cd === 'LimitBreached' || proposal.is_limit_breached === true;
     const isDbEditable = await workflowStateService.allowsEdit(wfCode, proposal.current_stage_cd || proposal.overall_status);
     const isEditable = (isDbEditable || isDraftingState(proposal.overall_status) || isDraftingState(proposal.current_stage_cd) || isLimitBreached) && (!proposal.plots_locked || isLimitBreached);
     ```
   - If `!isEditable`, use cases return typed `Fail` results without throwing uncaught exceptions.
3. **Layer 3: UI Presentation & Tooltips**:
   - `PlotScheduleManager.tsx` renders a disabled "Add Plot" button with tooltip *"Plot schedule is locked after forward from Drafting."* when `!isDrafting && !isLimitBreached`. Inline table actions are disabled/hidden.
   - `ProposalCostSheetSection.tsx` and rate inputs are disabled and read-only once forwarded past Drafting (`UnitSubmitted` onward), unless in `LimitBreached`.
4. **`LimitBreached` Self-Remediation Mutability**:
   - When a proposal exceeds project boundary limits (area or budget), its status shifts to `LimitBreached`.
   - Proposals in `LimitBreached` explicitly retain mutability (`allows_edit = true`) for plot additions, plot trimming, plot deletions, and per-acre rate adjustments (`PATCH /api/proposals/[id]/rates`) so that colliery officers can self-remediate the breach and bring the proposal back within baseline thresholds.
5. **Plot `DROPPED` Status**:
   - When prior purchases $P \ge T$ (or `annexure_state === 'B'`), `acq_status` transitions to `'DROPPED'`, `to_be_acquired_area = 0.00`, and `possession_status = 'N/A'`.
   - `ProjectLimitService` filters out `DROPPED` plots (`acq_status: { notIn: ['CANCELLED', 'DROPPED'] }`), consuming 0 acres and ₹0 budget.
   - Downstream M4 compensation payroll `AddPayrollLineUseCase` blocks award lines on `DROPPED` plots via the `PAY-ALREADY-PURCHASED` guard.
6. **Automated Test Coverage**:
   - `tests/unit/proposal/plot-locks.test.ts` (API 409 + UseCase failures), `tests/unit/modules/land-acquisition/AnnexureClassification.test.ts` (A, B, C derivation), and `tests/unit/payrolls/AddPayrollLineUseCase.test.ts` (`PAY-ALREADY-PURCHASED` on `DROPPED` plots).

---

## Database Schema & Audit Standards

- `acquisition.acq_proposal` — master proposal record with `overall_status VARCHAR(50)` tracking macro FSM state
- `acquisition.plot_schedule` — per-plot schedule rows linked to a proposal (stores plot annexure state: `A`, `B`, or `C`)
- `acquisition.plot_schedule_land_type` — land type breakup per plot (`landt_id` and `sub_landt_id` mandatory), including `use_purpose` (e.g., EXCAVATION, SAFETY_ZONE, OB_DUMP, INFRASTRUCTURE, DIVERSION, REHABILITATION, OTHER) used for land-use allocation and Form XXII baseline deviation calculations.
- `master.checklist_requirement_rule` & `public.checklist_submission` — dynamic Checklist Service rules (`chk_id` PK, `chk_code` unique) and user submissions (`public.checklist_submission` with `chk_id` FK).
- `public.milestone_definition` & `public.milestone_dependency` — canonical milestone definitions partitioned by machine (`LAND_SCHEDULE_CBA` [23], `LAND_SCHEDULE_DP` [5], `LAND_SCHEDULE_RFCTLARR` [8]). Generic `LAND_SCHEDULE` milestone definitions and legacy synonyms (`CBA_SECTION_4_NOTIFICATION`, etc.) are permanently purged. Canonical milestone codes: `SECTION_4_NOTIFICATION`, `SECTION_7_NOTIFICATION`, `SECTION_9_NOTIFICATION`, `SECTION_11_NOTIFICATION`, and `MUTATION_COMPLETED`.
- `public.manual_milestone` — manual legal and government milestone entries linked via `entity_type = 'acq_land_schedule'`.
- `public.file_record` & `public.file_attachment` — central File Manager polymorphic file linking (`public.file_attachment` with `entity_type = 'workflow_action_history'` or `'acq_proposal'`).
- **Audit Field Standard**: `entry_by` & `updt_by` store ONLY authenticated User ID (`String(auth.user.id)`). `entry_ts` & `updt_ts` store Epoch BigInt seconds (`nowEpoch()`, ADR DEC-7).
- **Database Catalog Baseline**: 13 schemas, 133 base tables, 8 views, 95 foreign keys (verified in CI via `schema-memory-fresh.test.ts`).

### Baseline Active Proposals & Production Status (Post-M76)

Following Migration `M76_m1_m2_production_data_cleanup.sql`, all active proposals are harmonized to the canonical `Drafting` phase (`overall_status = 'Drafting'` and `process_instance.current_phase = 'Drafting'`) with sanitized statutory purpose justifications:

| Proposal ID | Proposal Number | Project Code & Name | Mode | Status / Phase | Sanitized Statutory Justification |
|---|---|---|---|---|---|
| `b9ce31ac-0d8c-40ad-95de-bd849f918aa2` | `ECL/4301/4301/0001/ACQ/0001` | `19430143010001` (Kenda Area) | RFCTLARR Act 2013 | `Drafting` | Acquisition of agricultural land parcels for Kenda Area colliery infrastructure and overburden dump under RFCTLARR Act 2013. |
| `4507c604-5534-45f5-a2e1-1b00edd387a6` | `ECL/4601/4624/0001/ACQ/0001` | `20460146240001` (Mugma OCP Phase-I) | Direct Purchase | `Drafting` | Acquisition of tenancy and private land parcels for Mugma Colliery expansion and haul-road connectivity under direct purchase negotiation. |
| `62598e98-c723-436a-8b23-d149d24112a8` | `ECL/4101/4103/0001/ACQ/0001` | `19410141030001` (CBA Colliery) | CBA Act 1957 | `Drafting` | for the Mining operation (Statutory CBA mining expansion). |

All placeholder UI instructional text (e.g. *"Techno-Economic Parameters"*, *"Enter proposed..."*) has been permanently replaced with authentic statutory justifications. Baseline project parameters for Mugma OCP (`20460146240001`) have also been calibrated to `total_emp_sanctioned = 140`, `land_budget = ₹4.20 Crore`, and `rr_budget = ₹1.80 Crore`.

## Annexure A/B/C Classification & Golden Invariant (M53 / Binding Specification §3)

### Core Classification Definitions
Let $T$ be the plot's gross RoR area (`total_ror_area`), and $P$ be ECL's prior purchases on that plot (`previously_purchased_area`).

- **Annexure A — Fresh / Unencumbered ($P = 0$)**:
  Plots completely clear of prior ECL purchases. Available for 100% acquisition.
  - Acreage in Statement A: $T$.
  - Plot also appears in Annexure C for net acquisition.

- **Annexure B — Prior Purchases Excluded ($P > 0$)**:
  All land already owned/vested by ECL or adjacent collieries. Strictly excluded from acquisition.
  - Includes fully purchased plots ($P = T$, state 'B', `acq_status = 'DROPPED'`, `to_be_acquired_area = 0`).
  - Includes purchased portions $P$ of partially purchased plots ($0 < P < T$).
  - Acreage in Statement B: $P$.

- **Annexure C — Operative Net Acquisition Schedule ($T - P > 0$)**:
  The actual operative schedule for legal notifications, gazette publications, and compensation awards.
  - Includes fully clear plots ($T$).
  - Includes unencumbered balance ($T - P$) of partially purchased plots.
  - Acreage in Statement C: Available Net Area ($T - P$).

### Dual-Listing Rule
- Partially purchased plots ($0 < P < T$) appear in **both** Annexure B (for portion $P$) and Annexure C (for balance $T - P$).
- Fully clear plots ($P = 0$) appear in **both** Annexure A and Annexure C.

### Statutory Golden Invariant
$$\sum \text{Annexure B Area} + \sum \text{Annexure C Area} \equiv \sum \text{Gross RoR Area } (T)$$
This invariant is enforced and displayed fail-visible in real-time across the platform with 0.0000 Δ tolerance.

### Prior Purchase Resolution & Two Server-Mediated Write Paths
$P$ has exactly two server-mediated write paths — it is never arbitrary user input:
1. **Automated Land-Records Resolution**: Precedence-based query via `PriorPurchaseResolutionService.resolvePurchasedAcres`:
   - Precedence 1: Active ECL khatian shares + pending mutations (`status IN ('APPLIED', 'PROCESSED')`, strictly excluding `'RECORDED'` to eliminate double-counting).
   - Precedence 2: Attested `master.plot_purchase_status` records.
   - Precedence 3: Existing proposal schedule data.
2. **Adjacent Colliery Tagging Attestation (SOP Phase 3)**:
   - Route: `PATCH /api/proposals/[id]/plots/[plot_no]/prior-purchase`.
   - Authorized role: Adjacent colliery surveyor / Area land officer during `CrossCollieryVerification` (or `Drafting`).
   - Validated: $0 < P \le T$. Writes attested $P$ to `master.plot_purchase_status` and `plot_schedule`, triggering instantaneous reclassification.

### Database Architecture & Ownership
- `available_area` (`NUMERIC(12,4)`): `GENERATED ALWAYS AS (total_ror_area - previously_purchased_area) STORED`.
- `annexure_state` (`VARCHAR(1)`): `GENERATED ALWAYS AS (CASE WHEN previously_purchased_area = 0 THEN 'A' WHEN previously_purchased_area = total_ror_area THEN 'B' ELSE 'C' END) STORED`.
- Database ownership of `to_be_acquired_area`: Assigned by repository as $T$ for A, $T - P$ for C, and $0$ (+ `DROPPED`) for B.
- Downstream Guards:
  - **M4 Compensation**: `PAY-ALREADY-PURCHASED` blocks creating compensation lines for Annexure B plots.
  - **M1 Project Limits**: Only Annexure C net area ($T - P$) is considered in land limit checks and employment quota calculation (`floor((net_tenancy + net_patta) / 2)`).

## Plot Schedule Entry — Mouza Lookup Scope

The **Add Plot Schedule Entry** dialog (`src/modules/proposal/components/AddPlotDialog.tsx`) restricts the Mouza picker to the project's master-mapped mouzas, supplied as `schedule.projectMouzas` (derived from `master.proj_aprv_location` in `GetProposalDetailsUseCase`).

Lookup contract (`GET /api/master-data/lookup/mouza`):

- A mouza lookup is **scoped** when it carries `q`/`search`, `values`, or one of `block_lgd`, `district_lgd`, `state_lgd`, `mouza_lgd`. Scoped queries are served; an unscoped mouza lookup returns `{ options: [] }` by design so the ~10k-row master is never streamed.
- `mouza_lgd` accepts a comma-separated LGD list and is applied as an `IN` filter — this is the project-scope path used by the plot scheduler.
- `take` follows the scope: explicit `limit`/`take` wins (cap 2000), a search returns 50, a scoped mouza list returns as many rows as requested LGDs (cap 2000).
- A project locked without mapped mouzas yields an empty list; the dialog renders the field disabled with `land_acquisition.plots.no_mapped_mouza` guidance rather than searching outside the approved baseline.

## Universal Dossier Docket Download

Reviewing officers across all verification stages (Unit, Cross-Colliery, Area, HQ, Apex Sanction) can download the complete case file archive at any point:

- **UI Component**: `<DownloadDossierButton entityType={ACQ_LAND_SCHEDULE} entityId={schedule.id} scheduleCodeOrRef={schedule.schedule_code} state={schedule.state} hideWhenDrafting />`
- **Behavior**:
  - Gated to display once verification starts (`schedule.state !== 'Drafting'`).
  - Pre-apex sanction: compiles a live **Working Docket** (`dossier-working-<code/ref>.zip`) with all current submissions, generated forms, and attachments.
  - Apex sanction & beyond: streams the certified **Sealed Docket** (`dossier-seal-<id>.zip`) with cryptographic manifests.
- **API Endpoints**:
  - `GET /api/dossier/[entityType]/[entityId]/download` (polymorphic route for all modules)
  - `GET /api/proposals/[id]/dossier/download` (proposal-specific route)

## Translations

All user-facing strings use the `land_acquisition` namespace:

```tsx
const t = useAppTranslation('land_acquisition');
// Usage:
<DialogTitle>{t('dialog_title')}</DialogTitle>
<Button>{t('create_proposal')}</Button>
toast.success(t('plot_saved'));
```
