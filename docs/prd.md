# COALRR — Product Requirements Document

## Land Acquisition & Rehabilitation Management System

---

## Document Control

| | |
|---|---|
| **Product Name** | COALRR (Coal Rehabilitation & Resettlement) |
| **Version** | 2.1 |
| **Date** | 2026-09-24 |
| **Owner** | Eastern Coalfields Limited (ECL) |
| **Status** | Approved |
| **Classification** | Internal |
| **Supersedes** | Phase-I Process Flow v1.0, PRD v2.0 |

---

## Table of Contents

1. Executive Summary
2. Vision & Objectives
3. Stakeholders & User Personas
4. System Architecture
5. Functional Requirements — Module M1 (Project Master)
6. Functional Requirements — Module M2 (Land Acquisition)
7. Functional Requirements — Module M3 (Citizen Claims)
8. Functional Requirements — Module M4 (Land Compensation)
9. Functional Requirements — Module M5 (Physical Possession)
10. Functional Requirements — Module M6 (PAF Census)
11. Functional Requirements — Module M7 (R&R Payroll)
12. Functional Requirements — Module M8 (Disbursement & Ledger)
13. Functional Requirements — Module M9 (Nominee Pool)
14. Functional Requirements — Module M10 (Employment Verification)
15. Cross-Module Requirements
16. External Integration Requirements
17. Non-Functional Requirements
18. Database Design Standards
19. Security Requirements
20. UI/UX Requirements
21. Testing Requirements
22. Compliance & Statutory Requirements
23. Glossary
24. Appendices

---

## 1. Executive Summary

### 1.1 What COALRR Is

COALRR is a comprehensive, enterprise-grade web application that manages the **complete lifecycle of coal mine land acquisition** for Eastern Coalfields Limited (ECL), a subsidiary of Coal India Limited. It handles everything from initial project setup through citizen claim intake, compensation calculation, physical possession, payment execution, and employment verification.

### 1.2 The Core Architecture: Fork-Join

The system's defining architectural pattern is **fork-join with per-payee convergence**:

```
M1 (Baseline Lock)
  → M2 (Acquisition Proposal)
     ├── M3 (Citizen Claims) ──── M4 (Land Payroll)  ─┐
     ├── M6 (PAF Census) ───── M7 (R&R Payroll)    ├── M8 (Payment)
     ├── M5 (Possession) ─────────────────────────────┘
     └── M9 (Nominee Pool) → M10 (Employment)
```

The **fork** occurs at acquisition notification (S-9/S-19/Deed execution), spawning the Land Track (M3→M4) and R&R Track (M6→M7) in parallel. The **join** occurs at payment (M8), where both tracks converge per-payee. The employment tail (M9→M10) is strictly post-payment.

### 1.3 The Core Invariants

| # | Invariant | Enforcement |
|---|---|---|
| 1 | One job per PAN, ever, across all projects and years | Append-only entitlement ledger + DB trigger (BR-1) |
| 2 | Money OR job per share (XOR) | Entitlement ledger + revocation reactions (BR-2) |
| 3 | One payment per payroll line, ever | UNIQUE idempotency key on Form-D (BR-3) |
| 4 | Possession before payment (except DP) | Convergence guard checks (BR-4) |
| 5 | Per-payee convergence | Per-order, per-line evaluation, never global (BR-5) |
| 6 | Append-only financial ledger | Three enforcement layers: no update/delete use cases, no edit permission, DB REVOKE UPDATE/DELETE (BR-6) |
| 7 | Permanent job serial | Atomic sequence allocation inside row-lock (BR-7) |
| 8 | Statutory publication windows | workflow_freeze + background sweeps (BR-8) |
| 9 | FK column name identity | Column Name(FK) ≡ Column Name(Target PK) across all 95 foreign keys (BR-19, DEC-6) |
| 10 | Configuration consistency & DB purge | Step groups anchored to FSM states, zero synonym milestones, AST condition evaluation, zero dead legacy rows (BR-26) |

> [!NOTE]
> **Catalog Verification Baseline (M59 / Phase 2 Remediation & DEC-13 Baseline)**:
> The PostgreSQL database catalog comprises exactly **13 schemas, 131 base tables, 8 views, and 100 foreign keys** (post-M68 dropping `paf.paf_id_sequence` and M62/M63 FK identity alignment, verified in `.agent-memory/schema-map.md`). The legacy table `master.checklist` (226 rows) has been permanently dropped and purged in favor of the dynamic process platform (`master.checklist_requirement_rule` and `public.process_step_definition`).

---

## 2. Vision & Objectives

### 2.1 Vision

> "One PAN, one account, one payment, one job — permanently recorded, provable forever."

### 2.2 Objectives

| # | Objective | Success Metric |
|---|---|---|
| 1 | Digitize the complete land acquisition lifecycle | 100% of new acquisitions processed digitally |
| 2 | Eliminate manual errors in compensation calculation | Zero arithmetic errors in payroll output |
| 3 | Prevent duplicate payments across all modules | Unique constraint violations = 0 |
| 4 | Statutory transparency | 100% of publications within statutory deadlines |
| 5 | Per-payee isolation | No blocked payments due to unrelated disputes |
| 6 | Employment guarantee tracking | 100% of eligible families receive employment |
| 7 | Anti-fraud prevention | Zero post-freeze structure claims |

---

## 3. Stakeholders & User Personas

### 3.1 Enterprise Roles (20 Canonical Roles across 4 Tiers & External)

The system defines 20 canonical statutory roles configured in `prisma/seed/role.seed.ts` across 4 organizational tiers and external claimants:

| Tier | Role (Title Case) | Identity Key | Primary Responsibilities |
|---|---|---|---|
| **Unit** | Land Clerk | `'Land Clerk'` | Plot entry, tenancy certificates, Form-VII initial preparation & signing |
| **Unit** | Surveyor | `'Surveyor'` | Demarcation, boundary checks, Form-XVI & Form-VII survey certifications |
| **Unit** | Colliery Manager | `'Colliery Manager'` | Form-XVI 5-point compliance, Form-VII colliery reconciliation, possession signing |
| **Unit** | Project Agent | `'Project Agent'` | Unit-level executive authority; endorses Form-XVI/Form-VII for transmission to Area |
| **Unit** | Unit Officer | `'Unit Officer'` | Legacy composite unit officer role (surveyor/clerk/submission capabilities) |
| **Unit** | Deo | `'Deo'` | Data Entry Operator; view-only operational access across modules |
| **Area** | Area Land Officer | `'Area Land Officer'` | 13-year title search vetting, Form-VII review, Form-XXII title clearance |
| **Area** | Area Land Cell Member | `'Area Land Cell Member'` | Multi-disciplinary committee clearance on Form-XXII (statutory/valuation) |
| **Area** | Area General Manager | `'Area General Manager'` | Area head; approves Form-VII cross-colliery reconciliation and Form-XXII vetting |
| **Area** | Area Finance Manager | `'Area Finance Manager'` | Reviews/approves disbursement orders, reconciles RTGS scrolls, manages annuity/ledger |
| **Area** | Area Officer | `'Area Officer'` | Legacy composite area officer role (area land vetting & recommendation) |
| **HQ** | Land Officer LRE | `'Land Officer LRE'` | HQ technical verification of acquisition proposals, compensation, gazette drafts |
| **HQ** | GM LRE | `'GM LRE'` | HQ head of Land & Revenue; sanctions land proposals, Form-XXII, and compensation |
| **HQ** | GM Planning | `'GM Planning'` | Production programme check, PR schemes, baseline limits, GIS bounds |
| **HQ** | GM Finance | `'GM Finance'` | Financial concurrence (Form-XXIII), budget ceilings, disbursement sanction |
| **HQ** | GM Safety | `'GM Safety'` | Safety zone compliance, mine boundary clearances, DGMS compliance |
| **Board / Apex** | Director | `'Director'` | Apex corporate authority (CMD / Director); sanctions board deviations & S.11 gazettes |
| **Board / Apex** | Super Administrator | `'Super Administrator'` | Full system administrative control over users, roles, workflows, and configurations |
| **External** | Citizen | `'Citizen'` | Public portal access for Form-I claims, Form-A pooling, Form-V employment tracking |

> [!IMPORTANT]
> **RBAC Invariant A2 (Wildcard Privilege Separation)**:
> `Super Administrator` is the **SOLE** role in the entire platform holding the `'*'` wildcard permission. `Director` holds comprehensive operational and executive authority across all business modules, but does NOT hold the `'*'` wildcard or `'role.manage'` administrative permissions, strictly preserving the separation of duty between business governance and system RBAC security administration.

### 3.2 External Actors (Never Log In)

| Actor | Interaction Mode |
|---|---|
| CMD / Directors / Board | Paper sanction, recorded by nodal officer |
| Ministry of Coal | Paper gazette exchange |
| State Revenue / LA | Paper exchange |
| Empanelled Lawyer | Paper dossier out, certificate in |
| Forest/PWD Valuers | Paper valuation certificates |
| Independent Census Agency | Paper dataset return |
| Bank | Manual RTGS by Finance Officer |
| Legal Tribunal | Court deposit |

### 3.3 Citizen Personas

| Persona | Description | Portal Access |
|---|---|---|
| Landowner | Owns tenancy/patta land | Form-I filing, bank details, claim tracking |
| Legal Heir | Inherits from deceased owner | Form-I with genealogy, BL&LRO auth |
| Nominee | Nominated for employment | Form-V submission, pool tracking |
| Grievance Filer | Any citizen | Objection during publication window |

---

## 4. System Architecture

### 4.1 Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16.1.1 (App Router), React 19, TypeScript, Tailwind CSS, shadcn/ui, TanStack Table |
| Backend | Node.js, Clean Architecture (Domain → Application → Infrastructure) |
| Database | PostgreSQL 15+ with 13 schemas (acquisition, audit, claims, citizen, disbursement, edx, employment, master, paf, payroll, possession, public, rnr) |
| ORM | Prisma 7.10.0 with multi-schema support (using `@prisma/adapter-pg` driver adapter, no Rust engine) |
| Caching | Redis + L1 in-process (ConfigCacheService) |
| Background Jobs | BullMQ (prod) / in-process (dev) via JobDispatcherService |
| Authentication | Session cookies (enterprise) + OTP (citizen) with separate realms |
| GIS | PostGIS is NOT installed in PostgreSQL; in-memory TypeScript / Turf.js ray-casting in `PrismaPossessionRepository` and spatial services is canonical |
| Document Generation | Custom DocxEngine (28+ templates) |
| Encryption | AES-256-GCM for bank details, HMAC-SHA256 for PAN |

### 4.2 Schema Architecture

The database catalog is partitioned across 13 PostgreSQL schemas containing 131 base tables, 8 views, and 100 foreign keys (post-M68 / DEC-13 baseline, `.agent-memory/schema-map.md`):

| Schema | Purpose | Key Tables |
|---|---|---|
| `public` | Core RBAC, platform state machines, process definitions, checklist engine, document template signatures | user, role, permission, workflow_states, workflow_transitions, process_definition, process_step_group, process_step_definition, milestone_definition, document_template_signature |
| `master` | Reference data, persons, plots, rates, parties | project, land_owner, khatian, land_plot, comp_rate_config, bank_account, mutation |
| `acquisition` | Land acquisition proposals and plot schedules | acq_proposal, plot_schedule, mode_fork_reaction |
| `claims` | Citizen claims and share register | share_register, form_i_claim, notification_publication, grievance |
| `citizen` | Citizen identity (separate from enterprise) | account, session, consent |
| `payroll` | Land compensation payroll | compensation, compensation_line, award_sequence |
| `rnr` | R&R asset payroll | payroll, payroll_line, vulnerability_rate |
| `paf` | PAF census | paf_family, paf_family_member, paf_asset, paf_card |
| `possession` | Physical possession records | record, mobile_device, sync_outbox |
| `disbursement` | Payment, ledger, entitlement | order, order_line, form_d_ledger, entitlement_ledger, workflow_freeze, annuity_schedule |
| `employment` | Nominee pool and employment applications | nominee_pool, nominee_pool_contribution, application, application_sequence, job_serial_sequence |
| `edx` | External paper-world exchanges | exchange |
| `audit` | System audit | activity_log, application_log |

> [!IMPORTANT]
> **Dynamic Process Platform vs. Legacy Checklist**:
> The legacy static table `master.checklist` (226 rows) has been **permanently dropped** (Migration M59). Dynamic checklist requirements and operational execution steps are managed exclusively through the dynamic process platform: rules in `master.checklist_requirement_rule` evaluated via standard AST condition syntax, and task definitions in `public.process_step_definition` mapped to operational step groups (`public.process_step_group`).

---

## 5. Module M1 — Project Master

### 5.1 Purpose

Establish the Single Source of Truth (SSOT) by locking project baselines (land limits, budget, employment quota). No proposals can be created until a project's baseline is locked.

### 5.2 Lifecycle

```
Draft → Form-XXII Submitted → Form-XXII Approved → Baseline Locked (irreversible)
```

### 5.3 Core Features

| Feature | Requirement |
|---|---|
| Baseline configuration | Enter approved land limit, budget ceiling, employment quota |
| Document vaulting | Upload PR PDF, DGMS clearances |
| Baseline lock | Irreversible; post-lock changes via new proj_aprv rows (append-only) |
| GIS boundary | Store GeoJSON polygon; renders on map |
| Limit enforcement | `WithinProjectBaseline` guard on every proposal, payroll, and dashboard tile via `ProjectLimitService.check()` |
| Form-XXII | Land cell → ALDO → Area GM signatures (3 digital) |
| Real-time consumption | `project_quota_status` view queries live data |
| Deviation path | Limit breach → Board escalation → paper resolution → new limits via new `proj_aprv` record |
| Department registry | Maps state/district/block → department handles that jurisdiction (Unbuilt roadmap item — Phase 2) |
| State config | Per-state officer titles, forms, language (Unbuilt roadmap item — Phase 2) |
| Project merging | Append-only merge records (future) |

### 5.4 Business Rules

| # | Rule |
|---|---|
| 1 | Only locked projects can have proposals |
| 2 | Deviations require Board approval via EDX |
| 3 | Quota = `total_emp_sanctioned - COUNT(entitlement_ledger WHERE delta_type = 'JOB_CONSUMED')` — never stored |
| 4 | Post-lock changes = append-only proj_aprv records |
| 5 | Statutory clearances (DGMS, EC, FC) stored in JSONB on project |
| 6 | Department auto-populates by geographic jurisdiction |
| 7 | Per-project khatian numbers for ECL per mouza |
| 8 | Multi-state support via state_config |

### 5.5 EDX Exchanges

| Exchange | Description | SLA |
|---|---|---|
| `BOARD_DEVIATION` | Board resolution for limit changes | 30 days |
| `HEADQUARTERS_CLEARANCE` | HQ departmental clearance | 15 days |
| `DIST_COLLECTOR_SIGNATURE` | District Collector signature on Form-IV | 5 days |
| `VALUATION_FOREST/PWD` | Expert valuation certificates | 15 days |
| `COURT_TRIBUNAL_DEPOSIT` | Court deposit receipts | 90 days |
| `BANK_RTGS_ACK` | RTGS acknowledgment | 2 days |
| `EMPLOYMENT_NOTICE_PUB` | Employment website notice | 21 days |
| `COLLECTOR_SIGNATURE` | Collector signature on Form-IV | 5 days |
| `PWD_RATE_CHART_UPLOAD` | PWD rate chart | 5 days |

### 5.6 (M1.9) Data Availability Contract (what downstream modules may rely on)

Module M1 (Project Master) establishes the immovable baseline parameters—total approved acreage, land budget, and employment quota—under which all acquisition operations take place. It is "done enough" for downstream consumption when administrative approvals (Form-XXII) are completed and the baseline is formally locked. The single load-bearing status is `master.project.status = 1` (`locked_at IS NOT NULL`). Downstream modules (specifically M2 Proposal creation) can only initialize and submit proposals against a locked project baseline.

| # | What downstream needs | Source table.column | Required value(s) | Set by (writer / trigger / use-case) | Mode exceptions | Grade + Evidence |
|---|---|---|---|---|---|---|
| 1 | Create proposal under project | `master.project.status` (and `locked_at`) | `status = 1` (`locked_at IS NOT NULL`) | `BaselineLockUseCase` (`PROJECT_BASELINE_LOCKED` event) | none | VERIFIED — `CreateProposalUseCase.ts:61-63`, `Project.ts:434-436`, `BaselineLockUseCase.ts:107-108` |
| 2 | Validate proposal area against baseline limit | `master.project.totalApprovedArea` (and budget, quota) | Cumulative proposal acres $\le$ `totalApprovedArea` | `BaselineLockUseCase` / `ApproveBoardDeviationUseCase` (EDX `BOARD_DEVIATION`) | Limit breach requires Board approval via `BoardEscalation` | VERIFIED — `SubmitProposalUseCase.ts:50-56`, `ProjectLimitService.ts:23-80` |

*Explanation*: A project baseline must be locked before any acquisition proposal can be initiated against it, guaranteeing that all proposals, compensation budgets, and employment promises are bounded by sanctioned Project Feasibility Report (PFR) ceilings.

---

## 6. Module M2 — Land Acquisition Proposal

### 6.1 Purpose

Manage the complete land acquisition lifecycle from drafting to publication, with mode-aware workflows and four mode-specific endings.

### 6.2 The 9 Canonical Workflow State Machines (101 States in Database)

The platform's unified state engine manages **9 discrete workflow state machines** encompassing **101 states** seeded in `public.workflow_states` and governed by `public.workflow_transitions` (BR-20, BR-26, DEC-4). Hardcoded transition arrays in frontend or service code are strictly prohibited; `TaskWorkflowEngine` dynamically resolves states and transitions directly from the database catalog (cached via `ConfigCacheService`):

| Machine Code | Module & Regime | State Count | Terminal States |
|---|---|---|---|
| `PROJECT` | M1: Project Baseline Master | 4 | `Locked` |
| `LAND_SCHEDULE_CBA` | M2: Land Acquisition (CBA Act 1957) | 23 | `Published`, `Rejected` |
| `LAND_SCHEDULE_DP` | M2: Land Acquisition (Direct Purchase) | 19 | `Published`, `Rejected` |
| `LAND_SCHEDULE_RFCTLARR` | M2: Land Acquisition (RFCTLARR 2013) | 17 | `Published`, `Rejected` |
| `CLAIM` | M3: Citizen Land Claims | 8 | `PaymentEligible`, `TribunalDeposited`, `Rejected` |
| `COMPENSATION` | M4: Land Compensation Awards | 8 | `AwardPublished`, `Rejected` |
| `PAF` | M6: Project Affected Family Census | 6 | `PAF_LOCKED` |
| `POSSESSION` | M5: Physical Possession | 8 | `SIGNED_LOCKED`, `POSSESSION_REVOKED` |
| `PAYROLL` | M7: R&R Asset Payroll | 8 | `Approved`, `Rejected` |

Within Module M2 (Land Acquisition Proposal), 3 mode-specific workflow state machines (comprising 59 states) govern proposal progression from initial drafting through statutory approvals to gazette publication or registered deed execution:

#### 1. LAND_SCHEDULE_CBA (23 states)
Statutory Coal Bearing Areas (Acquisition and Development) Act 1957 lifecycle:
```
Drafting → UnitSubmitted → CrossCollieryVerification → Reconciled → AreaVetting
→ HqVetting → DirectorConsentPending → CmdSanctionPending → AdministrativeApproval
→ GazetteS4Pending → GazetteS4Published → Sec7Preparation → GazetteS7Pending
→ GazetteS7Published → CensusInProgress → GazetteS9Pending → GazetteS9Published
→ GazetteS11Pending → GazetteS11Published → MutationPending → Published★
[Branch: BoardEscalation | Rejection: Rejected★]
```

#### 2. LAND_SCHEDULE_DP (19 states)
Consensual Direct Purchase private negotiation lifecycle:
```
Drafting → UnitSubmitted → CrossCollieryVerification → Reconciled → AreaVetting
→ HqVetting → DirectorConsentPending → CmdSanctionPending → AdministrativeApproval
→ DocketIssued → NegotiationInProgress → RateFinalized → DeedExecutionPending
→ DeedExecuted⚡ → CompensationPending → MutationPending → Published★
[Branch: BoardEscalation | Rejection: Rejected★]
```

#### 3. LAND_SCHEDULE_RFCTLARR (17 states)
Right to Fair Compensation and Transparency in Land Acquisition, Rehabilitation and Resettlement Act 2013 lifecycle:
```
Drafting → UnitSubmitted → CrossCollieryVerification → Reconciled → AreaVetting
→ HqVetting → DirectorConsentPending → CmdSanctionPending → AdministrativeApproval
→ StateLaApplicationPending → CostDepositPending → Sec19Pending → Sec19Published⚡
→ MutationPending → Published★
[Branch: BoardEscalation | Rejection: Rejected★]
```

### 6.3 The 2-Level Hierarchical State/Phase Architecture & Mode Resolution

#### 6.3.1 Three-Level Operational Hierarchy
The platform decouples macro-level legal status from operational workflow tasks across three architectural tiers:

1. **Level 1 (Macro): Canonical FSM State (`public.workflow_states`)**:
   Tracks the statutory legal status in `acquisition.acq_proposal.overall_status` (widened to `VARCHAR(50)` in Migration M59 to prevent runtime string truncation of long state codes such as `CrossCollieryVerification` or `StateLaApplicationPending`). Macro state transitions are governed strictly by `public.workflow_transitions`.
2. **Level 2 (Micro): Operational Step Groups (`public.process_step_group`)**:
   Represents desk work packages and operational stages (e.g. `CBA_INITIATION`, `DP_NEGOTIATION`, `RFCTLARR_COST_DEPOSIT`), mapped $N:1$ to canonical FSM states via `workflow_state_code`. `TaskWorkflowEngine` tracks operational progress in `process_instance.current_phase`. Operational transitions advance freely across step groups belonging to the same macro state. `acq_proposal.overall_status` advances to the next FSM state only upon the completion and exhaustion of all mandatory step groups mapped to the active state.
3. **Level 3 (Tasks): Actionable Task Definitions (`public.process_step_definition`)**:
   Defines individual operational checklist items, signature ceremonies, and upload requirements under each step group, assigned to specific roles (`required_role`) and conditionally spawned based on AST `show_if` rules.

#### 6.3.2 Two-Level Authority Model
Authorization is strictly bifurcated between macro statutory transitions and micro desk movements:
- **Macro FSM Transitions**: Require statutory permissions explicitly defined on `public.workflow_transitions.required_permission` (e.g. `proposal.approve`, `proposal.submit`, `proposal.escalate`, `proposal.reject`, `payroll.forward`).
- **Micro Step-Group Hops**: Handled by `TaskWorkflowEngine`, requiring the destination group's office tier permissions (evaluated via `RoleHierarchyResolver` against `unit_office`, `area_office`, `hq_office`, `board`) PLUS zero pending blocking tasks (`workflow_task.is_blocking = true`).

#### 6.3.3 Post-Sanction Operational Divergence
Prior to Administrative Sanction (`AdministrativeApproval`), all three acquisition modes share common internal vetting stages (Drafting, Unit Submission, Form-VII Cross-Colliery Verification, Area Vetting, HQ Vetting, and Board/CMD Approvals). 

Upon achieving `AdministrativeApproval`, the operational pipelines diverge completely to match their statutory regimes, permanently remediating the legacy architectural defect where DP and RFCTLARR copied CBA's Section 4/7/9/11 notification chain:
- **Direct Purchase (DP)**: Proceeds through dedicated operational groups anchored to FSM states:
  - `DP_DOCKET_ISSUED` (`DocketIssued`)
  - `DP_NEGOTIATION` (`NegotiationInProgress`)
  - `DP_RATE_FINALIZATION` (`RateFinalized`)
  - `DP_DEED_EXECUTION` (`DeedExecutionPending` $\to$ `DeedExecuted`)
  - `DP_COMPENSATION` (`CompensationPending`)
  - `DP_MUTATION` (`MutationPending` $\to$ `Published`)
- **RFCTLARR Act**: Proceeds through dedicated statutory application and deposit groups:
  - `RFCTLARR_STATE_LA_APP` (`StateLaApplicationPending`)
  - `RFCTLARR_COST_DEPOSIT` (`CostDepositPending`)
  - `RFCTLARR_SEC19_NOTIFICATION` (`Sec19Pending` $\to$ `Sec19Published`)
  - `RFCTLARR_MUTATION` (`MutationPending` $\to$ `Published`)
- **CBA Act**: Executes the full statutory Central Government gazette chain (`Section4Unit/Area/Hq`, `Section7Unit/Area/Hq`, `Section9Unit/Area/Hq`, `Section11Unit/Area/Hq`, `MutationPending` $\to$ `Published`).

#### 6.3.4 Acquisition Mode Resolution
Proposal creation dynamically determines the governing workflow machine code via `resolveWorkflowCode()`:

```typescript
resolveWorkflowCode('LAND_SCHEDULE', acqModeId) →
  mode 1 (CBA Act 1957)          → 'LAND_SCHEDULE_CBA'
  mode 2 (RFCTLARR Act 2013)      → 'LAND_SCHEDULE_RFCTLARR'
  modes 3, 4, 5, 6 (Direct/Govt) → 'LAND_SCHEDULE_DP'
```

All three modes initialize uniformly in canonical state `'Drafting'` (`step_order = 1`), with initial step group mapped to `workflow_state_code = 'Drafting'`.

### 6.4 Fork Event

The **ACQUISITION_NOTIFIED** event fires on:
- CBA: S-9 Gazette recorded
- RFCTLARR: S-19 recorded
- DP: Deed executed

**Fork reactions:** satellite freeze, claim intake opens, PAF census spawns, deadlines scheduled.

### 6.5 Annexure A/B/C Classification & Golden Invariant (Binding Spec §3)

Let $T$ be the plot's gross RoR area (`total_ror_area`), and $P$ be ECL's prior purchases on that plot (`previously_purchased_area`).

| Annexure | Meaning | Area Included | Action / Rules |
|---|---|---|---|
| **A** | Fresh / Unencumbered ($P = 0$) | Full RoR area $T$ | Included in Statement A; also appears in Statement C for 100% net acquisition. |
| **B** | Prior ECL Purchases Excluded ($P > 0$) | Prior purchased area $P$ | Strictly excluded from acquisition. Includes fully purchased plots ($P = T$, state 'B', `to_be_acquired_area = 0`, `acq_status = 'DROPPED'`) AND purchased portions $P$ of partial plots ($0 < P < T$). |
| **C** | Operative Net Acquisition Schedule ($T - P > 0$) | Available balance $T - P$ | The operative acquisition schedule. Includes fresh plots ($T$) and unencumbered balance ($T - P$) of partial plots. Forms basis for legal notices, limit checks, and awards. |

#### Dual-Listing Rule
- **Partially purchased plots** ($0 < P < T$) appear in **both** Annexure B (for excluded portion $P$) and Annexure C (for net balance $T - P$).
- **Fully clear plots** ($P = 0$) appear in **both** Annexure A and Annexure C.

#### Golden Invariant
$$\sum \text{Annexure B Area} + \sum \text{Annexure C Area} \equiv \sum \text{Gross RoR Area } (T) \quad (B + C \equiv T)$$
Enforced and displayed with 0.0000 Δ tolerance across statement cards and API responses.

#### PostgreSQL M53 Generated Columns
Under Migration **M53**, database-level consistency is permanently guaranteed via `GENERATED ALWAYS AS (...) STORED` columns on `acquisition.plot_schedule`:
- **`available_area`**: Defined as `GREATEST(0, total_ror_area - previously_purchased_area)`, eliminating drift between gross area and unencumbered balance.
- **`annexure_state`**: Evaluated directly in PostgreSQL storage:
  - `'A'` when $P = 0$ (Fresh / 100% unencumbered)
  - `'B'` when $P \ge T$ (Fully acquired / Dropped)
  - `'C'` when $0 < P < T$ (Partial prior purchase with operative net balance)
This database-level invariant ensures that no application bug or stale cache can violate $B + C \equiv T$.

#### Server-Mediated Write Paths for $P$
1. **Automated Land Records Resolution**: `PriorPurchaseResolutionService` uses precedence-based resolution (active ECL khatian share + pending mutations in `APPLIED`/`PROCESSED`, excluding `RECORDED` $\to$ legacy `plot_purchase_status` $\to$ `plot_schedule`).
2. **Adjacent Colliery Tagging Attestation (SOP Phase 3)**:
   `PATCH /api/proposals/[id]/plots/[plot_no]/prior-purchase` allows adjacent colliery surveyors during `CrossCollieryVerification` (or `Drafting`) to attest exhausted acreage ($0 < P \le T$), writing to `master.plot_purchase_status` and updating `plot_schedule`.

### 6.6 Form-VII Cross-Colliery Verification

12 signatures (6 purchasing + 6 adjacent per mine). Any adjacent mine returning → all voided → reset to Drafting. Virtual rules cloned per `cross_colliery_cds` array. `context_id = mine_cd`.

### 6.7 Plot Schedule & Land Types

| Land Type | Employment Quota | Revenue Color |
|---|---|---|
| TENANCY | Yes (floor((T+P)/2) jobs) | Green |
| PATTA | Yes | Blue |
| GOVT | No (0 jobs) | Red |
| FOREST | No (0 jobs) | Red |

### 6.8 Canonical Milestone Code Family & Machine Partitioning

Milestones track critical statutory achievements across the land acquisition lifecycle. Under Migration M59 and BR-26, the milestone platform enforces a strict canonical reference canon and machine partitioning:

#### 6.8.1 Milestone Reference Canon
The platform standardizes on an authoritative canonical code family, having permanently purged legacy synonym codes:
- **Canonical Code Family**: `SECTION_4_NOTIFICATION`, `SECTION_7_NOTIFICATION`, `SECTION_9_NOTIFICATION`, `SECTION_11_NOTIFICATION`, and `MUTATION_COMPLETED`.
- **Permanent Purge of Legacy Synonyms**: All historical synonym variants (`CBA_SECTION_4_NOTIFICATION`, `CBA_SECTION_7_NOTIFICATION`, `CBA_SECTION_9_NOTIFICATION`, `CBA_SECTION_11_DECLARATION`, `MUTATION_COMPLETE`) along with their dependent edges in `public.milestone_dependency` have been completely purged from the database.

#### 6.8.2 Machine Partitioning
Milestone definitions are strictly partitioned by canonical workflow machine codes in `public.milestone_definition(module_code)`, prohibiting generic, un-prefixed `LAND_SCHEDULE` definitions:
- **`LAND_SCHEDULE_CBA` (23 milestones)**: Covers the full statutory CBA Act 1957 lifecycle, anchoring the canonical notification sequence (`SECTION_4_NOTIFICATION`, `SECTION_7_NOTIFICATION`, `SECTION_9_NOTIFICATION`, `SECTION_11_NOTIFICATION`, and `MUTATION_COMPLETED`) alongside colliery verification, committee vetting, and gazette publication milestones.
- **`LAND_SCHEDULE_RFCTLARR` (8 milestones)**: Dedicated to RFCTLARR 2013 statutory proceedings (`RFCTLARR_SIA_NOTIFICATION`, `RFCTLARR_SECTION_11_PRELIMINARY`, `RFT_STATE_LA_APPLIED`, `RFT_COST_DEPOSITED`, `RFCTLARR_SECTION_19_DECLARATION`, `RFT_S19_NOTIFIED`, `RFCTLARR_SECTION_23_AWARD`, `RFT_MUTATION_COMPLETE`).
- **`LAND_SCHEDULE_DP` (5 milestones)**: Dedicated to consensual private purchase milestones (`DP_DOCKET_ISSUED`, `DP_DEED_EXECUTED`, `SALE_DEED_REGISTRATION`, `DP_COMPENSATION_PAID`, `DP_MUTATION_COMPLETE`).

### 6.9 EDX Exchange Types (M2)

| Exchange | Description | SLA |
|---|---|---|
| `MOC_GAZETTE_S4/S7/S9/S11` | Gazette notifications | 60/60/90/90 days |
| `STATE_LA_APPLICATION` | State LA application | 60 days |
| `STATE_COST_DEPOSIT` | Cost of Acquisition deposit | 5 days |
| `STATE_RFCTLARR_19` | Section 19 notification | 60 days |
| `NEWSPAPER_PUB` | Newspaper publication | 3 days |
| `PANCHAYAT_PROCLAMATION` | Village notice | 2 days |
| `MUTATION_APPLICATION` | Mutation | 60 days |
| `AGENCY_CENSUS` | Independent census dataset | 60 days |

### 6.10 (M2.9) Data Availability Contract (what downstream modules may rely on)

Module M2 (Land Acquisition Proposal) produces the definitive acquisition schedule and shepherds proposals through statutory notifications (CBA Section 4/7/9/11, RFCTLARR Section 11/19, or Direct Purchase deed execution). It is "done enough" for downstream claim intake (M3) and PAF census (M6) when the statutory acquisition notification fork event (`ACQUISITION_NOTIFIED`) fires. The single load-bearing statuses are the macro workflow notification states (`GazetteS9Published` for CBA, `Sec19Published` for RFCTLARR, `DeedExecuted` for DP), alongside plot schedule validity (`acq_status NOT IN ('DROPPED')` and `annexure_state != 'B'`). Plots classified under Annexure B ($P \ge T$) or marked DROPPED are permanently barred from downstream claims and awards.

| # | What downstream needs | Source table.column | Required value(s) | Set by (writer / trigger / use-case) | Mode exceptions | Grade + Evidence |
|---|---|---|---|---|---|---|
| 1 | Proposal past statutory notification fork | `acquisition.acq_proposal.overall_status` (or `manual_milestone`) | CBA: `GazetteS9Published`<br>RFCTLARR: `Sec19Published`<br>DP: `DeedExecuted` | Macro FSM Transition / `ManualMilestoneService.ts:121-134`; emits `ACQUISITION_NOTIFIED` | CBA: S.9 Gazette.<br>RFCTLARR: S.19 Notice.<br>DP: Registered Deed.<br>Govt: Transfer Order. | VERIFIED — `ManualMilestoneService.ts:122-133`, `processDomainEvent.job.ts:34-75` |
| 2 | Schedule plots eligible for share register population | `acquisition.plot_schedule.acq_status`, `annexure_state`, `available_area` | `acq_status NOT IN ('DROPPED')` $\wedge$ `annexure_state != 'B'` $\wedge$ `available_area > 0` | Plot Schedule creation / `PrismaAcqProposalRepository.savePlots` / SOP Attestation | Register-first (CBA/RF): RoR pre-population.<br>Claim-first (DP/Govt): born `CLAIMED` on submit. | VERIFIED — `src/app/api/claims/share-register/route.ts:258-266`, `plot-usability-gate-matrix.md:37`, BR-31 |
| 3 | Statutory escalation anchors & plot capacity for awards | `acquisition.plot_schedule.available_area` joined with `acq_proposal` dates | `annexure_state != 'B'` $\wedge$ `acq_status != 'DROPPED'`; `gazette_s9_dt` / `s19_notified_dt` NOT NULL | Stored generated column `(T - P)` + proposal notification date recording | CBA: 30% solatium, 12% p.a. from S.9.<br>RFCTLARR: 100% solatium, 12% p.a. from S.19.<br>DP: 0% solatium/escalation. | VERIFIED — `AddPayrollLineUseCase.ts:46-72` (`PAY-ALREADY-PURCHASED`, `PAY-EXCEEDS-AVAILABLE-AREA`), `M42_compensation_payroll_m4_remediation.sql:180-192` |

*Explanation*: The statutory notification fork event is the load-bearing gate that spawns the Land Track (claims/payroll) and R&R Track (census/payroll) in parallel. Annexure B plots ($P \ge T$) and DROPPED plots represent already-vested ECL property and are strictly walled off from share register creation and compensation awards.

---

## 7. Module M3 — Citizen Claims

### 7.1 Purpose

Manage the citizen's land claim from Form-I through verification to payment eligibility.

### 7.2 Share Register (The Bridge)

The share register is the **internal pre-populated bridge between M2 and M4.** It connects the acquisition proposal to the payroll module. It is populated by the surveyor from government records (RoR or deed parties) before the portal opens.

| Column | Purpose |
|---|---|
| `share_reg_id` | Unique ID |
| `proposal_id` | FK to acquisition |
| `khatian_id` | FK to khatian (RoR reference) |
| `owner_id` | FK to land_owner (nullable for departments) |
| `owner_type` | CITIZEN/PATTA_HOLDER/GOVT_DEPARTMENT/FOREST_DEPARTMENT |
| `share_status` | UNCLAIMED→CLAIMED/AUTO_CLAIMED→CONFIRMED→PAID/EXHAUSTED/TRIBUNAL |
| `pan_hash` | Person identity |

### 7.3 Auto-Population (Bidirectional)

| Direction | Mechanism |
|---|---|
| Form-I verified → Register created | When claim reaches PaymentEligible, share register entry is populated from RoR |
| Census verified → Register created | When census locks, PAF records enable future claims |
| Auto-fetch on Form-I wizard | Saved bank accounts from previous claims |

### 7.4 Form-I Wizard (5 Steps)

| Step | Fields | Validation |
|---|---|---|
| 1: Identity | PAN (masked display) | PanVerificationService, KYC |
| 2: Plot & Share | Auto-fetch or manual search | Share register validation |
| 3: Bank Details | Account, IFSC, passbook | AES-256-GCM encryption |
| 4: Documents | Affidavit, deeds, Field 15 | File manager |
| 5: Review | Summary | Submit |

### 7.5 Claim Workflow

```
Drafting → Submitted → TitleScrutiny (lawyer EDX) → TitleCleared → Published
→ PublicWindow (21 days, frozen) → [GrievanceHold → CAPA 14d] → PaymentEligible
```

### 7.6 Share Register Population Paths

| Mode | Source | Auto-Claim |
|---|---|---|
| CBA/RFCTLARR | Surveyor from State RoR | No auto-claims for citizens; GOVT shares auto-claim |
| Direct Purchase | Surveyor from Deed parties | No |
| Govt Transfer (3/4) | Surveyor from land records | Yes (GOVT_DEPARTMENT) |
| Forest (5) | Surveyor from forest records | Yes (FOREST_DEPARTMENT) |

### 7.7 Tribunal Transformation

When grievance resolution type = DISPUTED:
- `payee_type` → 'TRIBUNAL'
- `bank_details_enc` → NULL (stripped)
- `court_id` set
- Order proceeds with court payee (money to court, ECL absolved, possession unfrozen)

### 7.8 Khatian Model

| Table | Purpose |
|---|---|
| `master.khatian` | The DOCUMENT (per mouza, per person) |
| `master.khatian_share` | The OWNERSHIP (per plot, per owner) |
| `master.mutation` | The mutation EVENT (SINGLE_OWNER/BULK/PARTIAL) |
| `master.mutation_share` | Which shares moved to which ECL khatian |

### 7.9 (M3.9) Data Availability Contract (what downstream modules may rely on)

Module M3 (Citizen Claims) produces the verified citizen share register connecting land plots to identified beneficiaries, encrypted bank details, and statutory employment choices. It is "done enough" for compensation payroll (M4) when the share register is locked (register-first modes) and individual claims achieve title clearance and pass the 21-day statutory notice window. The load-bearing status is `claims.form_i_claim.state = 'PaymentEligible'`, alongside `claims.share_register.share_status IN ('CLAIMED', 'CONFIRMED')` and `claims.share_register.register_locked_ts IS NOT NULL`.

| # | What downstream needs | Source table.column | Required value(s) | Set by (writer / trigger / use-case) | Mode exceptions | Grade + Evidence |
|---|---|---|---|---|---|---|
| 1 | Share register locked before claim window / award | `claims.share_register.register_locked_ts` | `register_locked_ts IS NOT NULL` (register-first modes) | Surveyor / Land Officer via `POST /api/claims/share-register?action=lock` | Register-first modes mandate locked register. DP/Govt materialize directly on claim submission. | VERIFIED — `src/app/api/claims/share-register/route.ts:430-456` |
| 2 | Share register status eligible for payroll award | `claims.share_register.share_status` and `claims.form_i_claim_plot.opted_monetary_in_lieu` | CBA/RFCTLARR: `share_status IN ('UNCLAIMED', 'CLAIMED', 'CONFIRMED')`<br>DP: `share_status = 'CLAIMED'` | Share Register population / `SubmitClaimUseCase.ts:333-360` | CBA/RFCTLARR allow awarding unclaimed shares into court escrow; DP requires verified seller claim. | VERIFIED — `AddPayrollLineUseCase.ts:35-43` (`PAY-ALREADY-AWARDED`), `PrismaPayrollsRepository.ts:302-343`, `M42_compensation_payroll_m4_remediation.sql:194-230` |
| 3 | Claim statutory payment eligibility | `claims.form_i_claim.state` | `state = 'PaymentEligible'` (or `Paid`, `TribunalDeposited`) | Legal Scrutiny + 21-day public notice window expiration + 0 grievances | Disputed claims transform to `TribunalDeposited` (court escrow) rather than blocking acquisition. | VERIFIED — `M44_disbursement_p0_remediation.sql:124-144`, `CheckConvergenceUseCase.ts` |

*Explanation*: Locking the share register prevents post-intake tampering, while `PaymentEligible` guarantees that claimant identity, bank details, and legal title are verified and unencumbered before disbursement convergence.

---

## 8. Module M4 — Land Compensation Payroll

### 8.1 Purpose

Calculate and approve statutory land compensation awards per claimant share.

### 8.2 Calculation Engine

| Mode | Land Value | Solatium | Escalation |
|---|---|---|---|
| CBA | Market value @ S-9 date | 30% × (Land + Assets) | 12% p.a. × Land only, from S-9 |
| RFCTLARR | Circle × MF | 100% × (Land + Assets) | 12% p.a. × Land only, from S-19 |
| DP | Negotiated × Acres | 0% | 0% |
| Govt | Demand amount | 0% | 0% |
| Forest | NPV + CA (two payees) | 0% | 0% |

### 8.3 4 Compliance Gates

| Gate | Enforcement |
|---|---|
| 1: Anti-double-award | UNIQUE(share_reg_id) + checkDoubleAward + PAY-ALREADY-AWARDED |
| 2: 4-signature anti-dup | Sequential: Surveyor→Land→Manager→PO/Agent |
| 3: ₹0.00 tolerance | Entered amount must match certificate exactly |
| 4: Permanent award number | AWD/<proj>/<FY>/<seq>, atomic allocation |

### 8.4 Share Register Integration

- **CBA/RFCTLARR:** Register-first (payroll includes UNCLAIMED shares — award-first sequence)
- **DP:** Claim-first (payroll only includes CLAIMED shares)

### 8.5 Workflow

```
Drafting → UnitSubmitted → AreaVetting → HqVetting → DirectorConsent
→ CmdSanction → AwardPublished
```

### 8.6 Payee Verification & Statutory Export

- **Payee Bank Proof:** AES-256-GCM encrypted bank account persistence with SHA-256 PAN hashing (`/api/bank-accounts`), masked UI display (`••••••••1234`), and passbook/cheque scan integration via `<EntityFileManagerTrigger />`.
- **Statutory Outputs:** Official export route (`/api/payrolls/[id]/export`) generates formal Statutory Award Schedules (`?doc=award-schedule`) and Form-XI Public Notices (`?doc=form-xi`) with print-optimized styling and direct binary PDF streaming (`&format=pdf` via `pdf-lib`).
- **Bilingual Localization:** Fully localized across 276 keys in `payroll_builder` namespace (English + Hindi), alongside navigation and metadata.

### 8.7 (M4.9) Data Availability Contract (what downstream modules may rely on)

Module M4 (Land Compensation Payroll) computes and approves statutory compensation awards (land value, solatium, and escalation) per claimant share. It is "done enough" for downstream physical possession dispatch (M5) and payment disbursement (M8) when the payroll batch achieves apex sanction and publishes statutory awards. The single load-bearing status is `payroll.compensation.state = 'AwardPublished'`.

| # | What downstream needs | Source table.column | Required value(s) | Set by (writer / trigger / use-case) | Mode exceptions | Grade + Evidence |
|---|---|---|---|---|---|---|
| 1 | Statutory compensation award published | `payroll.compensation.state` (or `public.compensation_payroll.state`) | `state = 'AwardPublished'` | `PublishAwardUseCase` (`POST /api/payrolls/[id]/publish`) | Mode-specific calculation: CBA 30% solatium, RFCTLARR 100% solatium, DP negotiated lump sum. | VERIFIED — `PrismaPossessionRepository.ts:108-141`, `M45_possession_immutability_and_gate_remediation.sql:250-254`, `M44_disbursement_p0_remediation.sql:102-107` |
| 2 | Statutory 21-day public notice window clearance | `claims.notification_publication.is_window_clear` | `is_window_clear = TRUE` (where `publication_type = 'FORM_III'`) | Background sweep job `compensationWindowSweep.job.ts` (BR-8) | Mandatory for statutory CBA and RFCTLARR regimes; bypassed in consensual Direct Purchase. | VERIFIED — `M45_possession_immutability_and_gate_remediation.sql:256-274`, `M44_disbursement_p0_remediation.sql:120-145` |

*Explanation*: Publication of Form-XI / statutory award schedule establishes the legal quantum of compensation and starts the 21-day notice window required before taking possession or executing payments.

---

## 9. Module M5 — Physical Possession

### 9.1 Purpose

Prove ECL has physical control of land before payment.

### 9.2 Mode-Aware Unlock Gate

| Mode | Unlock Condition |
|---|---|
| CBA/RFCTLARR | Award published + 21-day window expired + 0 open grievances |
| DP | Deed executed + payment recorded |
| Govt/Forest | Conveyance/Stage-II executed |

### 9.3 Form-II/Form-III Verification (M3 Owns Them)

| Form | Owner | M5's Role |
|---|---|---|
| Form-II | M3 (TitleCleared state) | Verify only — never generate |
| Form-III | M3 (Published state) | Verify window expired — never generate |
| Form-IV | M5 (this module) | Generate & sign — M5's ONLY form |

### 9.4 Geofence Validation

- PostGIS `ST_Contains` OR JavaScript ray-casting fallback
- Fail-closed on missing boundary
- GPS trace → `geofence_valid` must be TRUE to advance

### 9.5 Form-IV Signatures

| Mode | Manager | Collector |
|---|---|---|
| CBA/RFCTLARR | Digital | Paper (EXTERNAL_OFFLINE) |
| DP | Digital | NOT required (seller acknowledgment instead) |
| Govt/Forest | Digital | NOT required |

### 9.6 Trigger

`SIGNED_LOCKED` → `plot_schedule.poss_status = 'TAKEN'` + `pg_notify('possession_verified')`

### 9.7 (M5.9) Data Availability Contract (what downstream modules may rely on)

Module M5 (Physical Possession) provides verifiable legal and geographic proof that Eastern Coalfields Limited has taken physical custody of the acquired land. It is "done enough" for payment convergence (M8) and nominee pooling (M9) when the dual-signed Form-IV certificate transitions to `SIGNED_LOCKED`. The single load-bearing status is `acquisition.plot_schedule.poss_status = 'TAKEN'`, written **EXCLUSIVELY** by PostgreSQL trigger `possession.on_possession_locked()` upon `possession.record.status = 'SIGNED_LOCKED'`.

| # | What downstream needs | Source table.column | Required value(s) | Set by (writer / trigger / use-case) | Mode exceptions | Grade + Evidence |
|---|---|---|---|---|---|---|
| 1 | Physical possession taken (The Master Unlock) | `acquisition.plot_schedule.poss_status` | `poss_status = 'TAKEN'` | PostgreSQL Trigger `possession.on_possession_locked()` (**SOLE LEGITIMATE WRITER**) | Direct Purchase requires Colliery Manager + Seller receipt (no Collector). Annexure B plots carry `'N/A'`. | VERIFIED — `M45_possession_immutability_and_gate_remediation.sql:57-93`, `docs/m2-plot-usability-matrix.md:61-73`, BR-31, `plot-usability-gate-matrix.test.ts` |
| 2 | Possession handover record locked & immutable | `possession.record.status` | `status = 'SIGNED_LOCKED'` | `LockPossessionUseCase` (Dual sign: Colliery Manager + District Collector) | Direct Purchase checks registered deed (`deed_reg_no IS NOT NULL`) for payment release. | VERIFIED — `M45_possession_immutability_and_gate_remediation.sql:58-62`, `M44_disbursement_p0_remediation.sql:155-225` |

*Explanation*: `poss_status = 'TAKEN'` is the load-bearing unlock for the entire downstream financial and employment pipeline. Before it, claims may be filed and awards calculated, but NO compensation money may be released (BR-4) and NO land may be contributed toward employment pools (BR-31).

---

## 10. Module M6 — PAF Census

### 10.1 Purpose

Register every family living on or depending on the acquired land.

### 10.2 Two Creation Paths

| Path | Trigger | Source |
|---|---|---|
| Form-I Verified (Path 1) | Claim reaches PaymentEligible | Auto-created from claim data, PAF Card identity version |
| Census-First (Path 2) | Field survey visits family | New PAF, full 5-step stepper |

### 10.3 Bidirectional Auto-Population

When census survey encounters a PAN that already has a PAF (from Form-I), it **merges** (adds members, assets, socio-economic data). When Form-I is later verified for a census-identified family, the existing PAF is **updated** (owner_id set, category upgraded).

### 10.4 5-Step Census Stepper

| Step | Data Collected |
|---|---|
| 1: Family Head | PAN (mandatory), category, dependency years ≥3 (non-landowners) |
| 2: Members | Name, relation, age, gender, PAN (optional), owner_id (nullable) |
| 3: Assets | Per-asset rows with GPS, quantity, unit, photos |
| 4: Socio-economic | CL-3 questionnaire, vulnerability flags |
| 5: Review | Summary, submit |

### 10.5 PAF Card & 16-Digit Identity Code (DEC-11, BR-36)

| Version | Generated At | Content & Formatting |
|---|---|---|
| Identity | Form-I promotion | Name, PAN, category, project, 16-digit Aadhaar-style PAF ID |
| Full | Census lock | + Members, assets, QR code, 16-digit spaced security identifier |

- **PAF Identifier Specification (DEC-11):**
  - **Structure (`4-11-1`)**: Digits 1–4: `area_cd` (zero-padded 4-digit ECL Area Code), Digits 5–15: 11 CSPRNG decimal digits, Digit 16: Verhoeff check digit computed over digits 1–15.
  - **Stored Form**: Pure 16-digit numeric string (`'4101847293051647'`) — the ONE true form in DB, URLs, timeline events, and QR codes.
  - **Display Form**: `'4101 8472 9305 1647'` (4-4-4-4 Aadhaar spacing) rendered strictly via `PafCardFormatter.formatDisplay()`.
  - **Validation & Route Contract**: Validated at system boundary via `PafCodeSchema` (Zod), detecting 100% of single substitutions and adjacent transpositions. Legacy slash formats (`PAF/<PROJ>/<SEQ>`) and all `decodeURIComponent` URL workarounds are permanently decommissioned.

### 10.6 Census Lock Prerequisites

- All families pan_verified = true
- All FLAGGED assets have justification
- PAF Cards finalized
- `pg_notify('census_locked')` fires → M7 unlocks

### 10.7 Agency Import

EDX `AGENCY_CENSUS` exchange returns dataset. Bulk import validates, deduplicates, creates PAFs with source='AGENCY_IMPORT'. Area verification required before lock.

### 10.8 (M6.9) Data Availability Contract (what downstream modules may rely on)

Module M6 (PAF Census) registers and verifies every family residing on or dependent on the acquired land, compiling socio-economic profiles and asset inventories (houses, trees, wells). It is "done enough" for R&R payroll (M7) when the family census achieves final administrative lock with verified identity and unencumbered asset valuations. The single load-bearing status is `paf.paf_family.census_state = 'LOCKED'` with `paf.paf_family.pan_verified = TRUE`.

| # | What downstream needs | Source table.column | Required value(s) | Set by (writer / trigger / use-case) | Mode exceptions | Grade + Evidence |
|---|---|---|---|---|---|---|
| 1 | PAF family census locked & identity verified | `paf.paf_family.census_state` and `pan_verified` | `census_state = 'LOCKED'` $\wedge$ `pan_verified = TRUE` $\wedge$ `superseded_by IS NULL` | `LockPafCensusUseCase` (`POST /api/paf/family/[id]/lock`); emits `PafCensusLockedEvent` | All families displaced require locked census. Unresolved FLAGGED assets block lock. | VERIFIED — `LockPafCensusUseCase.ts:53-73`, `PrismaRnrPayrollRepository.ts:234-245`, `M37_rnr_asset_payroll.sql:648-650` |
| 2 | Finalized PAF Card generated | `paf.paf_card.status` | `status = 'ACTIVE'` (Card Version: `FULL`) | `GeneratePafCardUseCase` (invoked inside `LockPafCensusUseCase`) | Identity card issued on claim; Full Card with QR issued on census lock. | VERIFIED — `LockPafCensusUseCase.ts:75-82`, `paf_card` schema model |

*Explanation*: R&R compensation and vulnerability packages cannot be calculated on in-flight or unverified census surveys; the family head must have a verified PAN and the census record must be locked with finalized asset valuations.

---

## 11. Module M7 — R&R Asset Payroll

### 11.1 Purpose

Compensate PAF families for their homes, trees, crops, and statutory vulnerability benefits.

### 11.2 Four Line Kinds

| Kind | Description | paf_asset_id |
|---|---|---|
| ASSET | Individual asset (house, tree, crop) | Required |
| SHIFTING | Flat per-family | NULL |
| VULNERABLE | Auto-computed from census flags | NULL |
| ANNUITY_CONVERSION | Opt-in for monthly pension | NULL |

### 11.3 Calculation

**Amount = Quantity × Rate.** No solatium, no escalation, no MF.

### 11.4 Vulnerability Auto-Generation

| Flag | Rate |
|---|---|
| FEMALE_HEADED | ₹25,000 |
| DISABLED_MEMBER | ₹30,000 |
| SC_ST | ₹20,000 |
| BPL | ₹15,000 |

Officers CANNOT manually create VULNERABLE lines.

### 11.5 Parallelism Guarantee

M7 NEVER waits for M4. Zero references to M4 tables/states.

### 11.6 UNIQUE Constraint

UNIQUE(paf_asset_id) = one asset, one payment, ever.

### 11.7 (M7.9) Data Availability Contract (what downstream modules may rely on)

Module M7 (R&R Asset Payroll) computes statutory rehabilitation, shifting, vulnerability, and asset compensation packages for Project Affected Families. Operating on an independent track with zero dependencies on land compensation (M4), M7's package is "done enough" for disbursement (M8) when the R&R payroll line achieves final administrative and financial award approval. The single load-bearing status is `rnr.rnr_award_payroll.state = 'RnRAwardApproved'`.

| # | What downstream needs | Source table.column | Required value(s) | Set by (writer / trigger / use-case) | Mode exceptions | Grade + Evidence |
|---|---|---|---|---|---|---|
| 1 | R&R award approved for disbursement convergence | `rnr.rnr_award_payroll.state` | `state = 'RnRAwardApproved'` | `ApproveRnrAwardPayrollUseCase` (`POST /api/rnr/payroll/[id]/approve`) | Applies uniformly across all modes displacing PAFs. Unaffected by land mode. | VERIFIED — `M44_disbursement_m8_remediation.sql:240-250`, `PrismaDisbursementRepository.ts:240-270` |
| 2 | Statutory one-line-per-asset idempotency guarantee | `rnr.rnr_payroll_line.paf_asset_id` | `UNIQUE(paf_asset_id)` enforced in DB | `GenerateRnrPayrollLinesUseCase` | Individual asset lines strictly 1:1; shifting and vulnerability lines have `paf_asset_id IS NULL`. | VERIFIED — `schema.prisma:rnr_payroll_line`, `M37_rnr_asset_payroll.sql:280-310` |

*Explanation*: Disbursement cannot bundle or pay R&R compensation on in-flight, unvetted, or unapproved R&R payroll sheets; the award state must be `RnRAwardApproved` before `check_convergence` unlocks the payment order.

---

## 12. Module M8 — Disbursement & Permanent Ledger

### 12.1 Purpose

Execute payments and record them permanently.

### 12.2 Per-Payeе Convergence Guard

**Per-order, per-line — NEVER global.**

| Line Type | Checks |
|---|---|
| Land | M4 approved + 21-day window + possession + claim eligible + 0 disputes |
| R&R | M7 approved + census locked |

### 12.3 Payment Scenarios

| Type | Payee | Convergence |
|---|---|---|
| COMBINED | INDIVIDUAL (PAN) | Land + R&R checks |
| LAND only | INDIVIDUAL | Land checks only |
| R&R only | INDIVIDUAL | R&R checks only |
| ANNUITY | INDIVIDUAL | R&R checks |
| TRIBUNAL | TRIBUNAL | TRANSFORM (not block) |
| GOVERNMENT | GOVERNMENT | Conveyance done |

### 12.4 Form-D Permanent Ledger

Three enforcement layers:
1. No update/delete use cases
2. No `ledger.edit` permission
3. DB `REVOKE UPDATE, DELETE`

Hash-chained with `UNIQUE(idempotency_key = payroll_line_id)`.

### 12.5 XOR Burn

On payment completion + `monetary_in_liue = true`:
- `entitlement_ledger` += AREA_EXHAUSTED_MONETARY
- Pool contributions → REVOKED
- Share → EXHAUSTED_MONETARY

### 12.6 Post-Payment Reactions

- Claim → PAID / TRIBUNAL_DEPOSITED
- Employment eligibility unlock (if not exhausted)
- S-11 vesting unlock (CBA)
- Possession unfreeze (tribunal)
- Citizen notification

### 12.7 (M8.9) Data Availability Contract (what downstream modules may rely on)

Module M8 (Disbursement & Permanent Ledger) executes multi-party financial settlement across banking rails and seals every transaction into the append-only Form-D statutory ledger. It is "done enough" for downstream nomination pooling (M9) and CBA Section 11 vesting when the disbursement order achieves bank-reconciled execution and the monetary XOR gate is definitively resolved. The single load-bearing status is `disbursement.disbursement_order.status IN ('EXECUTED', 'RECONCILED')` with corresponding sealed Form-D ledger records.

| # | What downstream needs | Source table.column | Required value(s) | Set by (writer / trigger / use-case) | Mode exceptions | Grade + Evidence |
|---|---|---|---|---|---|---|
| 1 | Payment order bank execution for pool contribution & vesting | `disbursement.disbursement_order.status` | `status IN ('EXECUTED', 'RECONCILED')` | `ExecuteDisbursementPaymentUseCase` (`POST /api/disbursement/order/[id]/execute`) | Direct Purchase (Mode 6) requires executed payment before possession can be taken. | VERIFIED — `ExecuteDisbursementPaymentUseCase.ts:73-106`, `M45_possession_m5_remediation.sql:280-305` |
| 2 | Permanent Form-D ledger row written (idempotency key sealed) | `disbursement.disbursement_ledger.idempotency_key` | `NOT NULL` $\wedge$ `entry_type = 'DISBURSEMENT'` | `ExecuteDisbursementPaymentUseCase` via `IDisbursementLedgerRepository` | Hash-chained ledger row written atomically inside payment transaction. | VERIFIED — `ExecuteDisbursementPaymentUseCase.ts:85-92`, `disbursement_ledger` model |
| 3 | Monetary in-lieu XOR exhaustion registered | `claims.share_register.share_status` and `employment.entitlement_ledger` | If `opted_monetary_in_lieu = TRUE`: `share_status = 'EXHAUSTED_MONETARY'` $\wedge$ `event_type = 'AREA_EXHAUSTED_MONETARY'` in ledger | `ExecuteDisbursementPaymentUseCase` (`exhaust_for_monetary` branch) | Only triggered if claimant opted for monetary compensation in lieu of employment in Form-I claim. | VERIFIED — `ExecuteDisbursementPaymentUseCase.ts:98-106`, `M44_disbursement_m8_remediation.sql:120-145` |

*Explanation*: Land losers cannot contribute uncompensated or unpaid land parcels to an employment pool; money must have physically moved or been reconciled, and any claimant opting for cash-in-lieu must be permanently burned from the employment ledger.

---

## 13. Module M9 — Nominee Pool

### 13.1 Purpose

Family members pool paid, non-exhausted land shares until 2.00 acres → nominee eligible for employment.

### 13.2 Three Nomination Paths

| Path | Actor | nomination_source |
|---|---|---|
| PORTAL | Citizen self-service | 'PORTAL' |
| ASSISTED | Clerk on behalf | 'ASSISTED' |
| INTERNAL | ECL officer from share register | 'INTERNAL' |

### 13.3 Eligibility Checks

| Check | Source |
|---|---|
| Share status | share_register.share_status IN (CONFIRMED, PAID) |
| XOR | No AREA_EXHAUSTED_MONETARY in ledger |
| PAN employment | No JOB_CONSUMED for nominee PAN |
| Possession | plot_schedule.poss_status = 'TAKEN' |
| Field 15 | opted_monetary_in_lieu = false |

### 13.4 Pool Lifecycle

```
FORMING → THRESHOLD_MET → CONSUMED (permanent)
```

**Indefinite** — never deleted, families accumulate across acquisitions over years.

### 13.5 Temporal Evolution

Nominee becomes a land loser → owner_id linked via `findLandOwnerByPanHash()`.

### 13.6 Database Foreign Key Topology

Contributions in `employment.nominee_pool_contribution` enforce physical foreign keys exclusively to:
- `pool_id` $\rightarrow$ `employment.nominee_pool(pool_id)`
- `share_reg_id` $\rightarrow$ `claims.share_register(share_reg_id)`

*(Note: There is no direct physical foreign key constraint to `claims.form_i_claim`. Any claim linkage is via scalar `form_i_claim_id` or resolved via `claims.share_register`. Prisma cannot provide a relation `form_i_claim` on `employment_nominee_pool_contribution`. Canonical read (Option i, 2026-10-01): `include: { share_register: true }` + one batched `form_i_claim.findMany({ where: { id: { in: ids } } })` keyed by `form_i_claim_id ?? share_register.claim_id`; `npx tsc --noEmit` clean.)*

### 13.7 (M9.9) Data Availability Contract (what downstream modules may rely on)

Module M9 (Nominee Pool) aggregates confirmed, paid, and non-exhausted land shares from displaced families until the statutory threshold ($\ge 2.0000$ acres) is achieved for an employment appointment. It is "done enough" for employment application processing (M10) when the pool accumulates sufficient acreage and is locked in threshold-met state. The single load-bearing status is `employment.nominee_pool.status = 'THRESHOLD_MET'` with `pooled_acreage >= 2.0000`.

| # | What downstream needs | Source table.column | Required value(s) | Set by (writer / trigger / use-case) | Mode exceptions | Grade + Evidence |
|---|---|---|---|---|---|---|
| 1 | Nominee pool statutory acreage threshold achieved | `employment.nominee_pool.status` and `pooled_acreage` | `status = 'THRESHOLD_MET'` $\wedge$ `pooled_acreage >= 2.0000` | DB Trigger `trg_pool_progress` / `chk_threshold_met` on `nominee_pool` | Direct purchase / CBA / RFCTLARR all require 2.0000 acres per job quota under Coal India R&R Policy. | VERIFIED — `CheckApplicationGatesUseCase.ts:51-78`, `schema.prisma:nominee_pool` |
| 2 | Pool contributions fully active and unrevoked | `employment.nominee_pool_contribution.status` | `status = 'ACTIVE'` (all contributing rows) | `AddNomineePoolContributionUseCase` | Revoked or burned contributions (`REVOKED`, `EXHAUSTED_MONETARY`) invalidate threshold. | VERIFIED — `CheckApplicationGatesUseCase.ts:79-98`, `schema.prisma:nominee_pool_contribution` |

*Explanation*: Employment cannot be processed or offered to a candidate whose family pool is still forming or below 2.0000 acres; the database trigger enforces mathematical sufficiency and locks pool status to `THRESHOLD_MET`.

---

## 14. Module M10 — Employment Verification

### 14.1 Purpose

Verify nominee eligibility and appoint them for one job from the project quota.

### 14.2 The 8 Fail-Closed Gates

| # | Gate | Source |
|---|---|---|
| 1 | Pool ≥ 2.00 acres, status = THRESHOLD_MET | nominee_pool |
| 2 | All contributions ACTIVE | nominee_pool_contribution |
| 3 | Application state = WEBSITE_PUBLICATION | application |
| 4 | 21-day window cleared | publication_data |
| 5 | Female counselling (if gender = 'F') | female_counselling_data |
| 6 | PAN not already employed (cross-project) | entitlement_ledger |
| 7 | Quota available | project + entitlement_ledger |
| 8 | Patta possession (if applicable) | plot_schedule |

### 14.3 THE Appointment Transaction

Atomic, row-locked on `master.project FOR UPDATE` (NOT proj_aprv):

1. All 8 gates re-verified inside lock
2. Job serial allocated: `JOB/<projCd>/<LPAD(seq,4,'0')`
3. AREA_CONSUMED + JOB_CONSUMED → entitlement_ledger
4. Pool → CONSUMED, contributions → CONSUMED
5. Application → APPOINTED (serial, quota_position)
6. Event: `employmentAppointed`

### 14.4 Job Serial

Permanent, never reused. Displayed as "15 of 50".

### 14.5 Form-IX and Form-X

Temporal queries against entitlement_ledger (not stored snapshots).

### 14.6 (M10.9) Data Availability Contract (what downstream modules may rely on)

Module M10 (Employment Verification) validates statutory eligibility, conducts mandatory 21-day public website objection windows and female counselling, and allocates permanent job serials from the project employment quota. It is "done enough" for mutation loop closure (M2/M3) and statutory HR appointment when the application achieves formal appointment and ledger burning. The single load-bearing status is `employment.application.status = 'APPOINTED'` with `quota_serial_no IS NOT NULL`.

| # | What downstream needs | Source table.column | Required value(s) | Set by (writer / trigger / use-case) | Mode exceptions | Grade + Evidence |
|---|---|---|---|---|---|---|
| 1 | Employment appointment completed & job serial assigned | `employment.application.status` and `quota_serial_no` | `status = 'APPOINTED'` $\wedge$ `quota_serial_no IS NOT NULL` | `AppointNomineeUseCase` (invokes stored procedure `appoint_nominee` inside `master.project FOR UPDATE`) | Apex Director / HQ Personnel approval. Fail-closed against all 8 statutory gates. | VERIFIED — `CheckApplicationGatesUseCase.ts:180-215`, `M46_employment_m10_remediation.sql:120-185` |
| 2 | Permanent ledger consumption registered (BR-1 / BR-2) | `employment.entitlement_ledger.event_type` | `JOB_CONSUMED` (for nominee PAN) $\wedge$ `AREA_CONSUMED` (for pooled acreage) | Stored procedure `appoint_nominee` | Permanent ledger write prevents double-job issuance per PAN across all ECL projects. | VERIFIED — `M46_employment_m10_remediation.sql:190-230`, `entitlement_ledger` model |
| 3 | Mutation of acquired land parcels to ECL ownership (Loop Closure) | `master.khatian_share.status` and `acquisition.plot_schedule.previously_purchased_area` | `khatian_share.status = 'MUTATED_TO_ECL'` $\wedge$ `plot_schedule.previously_purchased_area += mutated_area` | `PriorPurchaseResolutionService` reading `mutation_share` in `APPLIED`/`PROCESSED` and `khatian_share.status = 'ACTIVE'` (ECL) | Completes cradle-to-grave loop: mutated land feeds Annexure-B $P$ calculation in future proposals. | PARTIAL (DESIGNED LOOP) — `PriorPurchaseResolutionService.ts:86-114`, `PriorPurchaseResolutionService.ts:145-182` |

*Explanation*: Job appointment permanently burns the candidate's PAN from ever receiving another mining job (BR-1) and burns the pooled acreage (BR-2); once finalized, land mutation completes the cycle by recording the parcel as ECL-owned prior purchase in future acquisition proposals.

---

## 15. Cross-Module Requirements

### 15.1 Event Bus (EventBus)

> [!NOTE]
> **Event Bus Resolution (Step 4)**:
> Cross-module domain event wiring and asynchronous event reactions are fully resolved via `EventBus` (`src/core/notifications/EventBus.ts`) and background job handlers in `src/core/jobs/handlers/` executed through `JobDispatcherService`. See canonical architecture documentation in [`docs/event-bus.md`](./event-bus.md).

| Event | Publisher | Consumers |
|---|---|---|
| PROJECT_LOCKED | M1 | M2 |
| ACQUISITION_NOTIFIED | M2 | M3, M5, M6 |
| CLAIM_WINDOW_CLEARED | M3 | M4, M5 |
| CENSUS_LOCKED | M6 | M7 |
| AWARD_PUBLISHED | M4 | M5, M8 |
| RNR_PAYROLL_APPROVED | M7 | M8 |
| POSSESSION_VERIFIED | M5 | M8, M2, M9/M10 |
| DISBURSEMENT_COMPLETED | M8 | M3, M9 |
| POOL_THRESHOLD_MET | M9 | M10 |
| EMPLOYMENT_APPOINTED | M10 | entitlement ledger |

### 15.2 Pan-VerificationService

| Provider | Status |
|---|---|
| SANDBOX | ✅ Built (format check only) |
| INTERNAL | ✅ Ready (check land_owner) |
| NSDL | 📋 Future |
| UIDAI | 📋 Future |

### 15.3 Entitlement Math Service

```typescript
getQuotaSnapshot(projCd) → {sanctioned, consumed, remaining, statutory, effective}
isNominationBlocked(shareRegId) → {blocked, reason}
exhaustForMonetary(shareRegId, payrollLineId, panHash, actor)
consumeForEmployment(projCd, appId, poolId, acres, jobs, actor)
checkPoolThreshold(poolId) → {pooledAcres, thresholdMet}
```

### 15.4 Canonical Milestone Specifications & Cross-Module Progression Engine

Milestones provide cross-module synchronization points connecting proposal notifications, claims intake, compensation awards, and possession handover.

#### 15.4.1 Official Canonical Milestone Code Family
All milestone triggers, timeline renders, and event publications strictly adhere to the canonical milestone code family:
- `SECTION_4_NOTIFICATION`: Central Government preliminary notification under CBA Act Section 4(1).
- `SECTION_7_NOTIFICATION`: Central Government notification under CBA Act Section 7(1) declaring intention to prospect.
- `SECTION_9_NOTIFICATION`: Central Government declaration of substantial acquisition under CBA Act Section 9(1).
- `SECTION_11_NOTIFICATION`: Central Government statutory vesting declaration under CBA Act Section 11(1).
- `MUTATION_COMPLETED`: Final record of rights mutation in favor of Eastern Coalfields Limited (ECL).

All legacy synonym variants (`CBA_SECTION_4_NOTIFICATION`, `CBA_SECTION_7_NOTIFICATION`, `CBA_SECTION_9_NOTIFICATION`, `CBA_SECTION_11_DECLARATION`, `MUTATION_COMPLETE`) are permanently purged from database tables and application logic (BR-26).

#### 15.4.2 Canonical Machine Partitioning
Milestone definitions are strictly partitioned by canonical machine codes in `public.milestone_definition(module_code)`:
- `LAND_SCHEDULE_CBA` (23 milestones)
- `LAND_SCHEDULE_RFCTLARR` (8 milestones)
- `LAND_SCHEDULE_DP` (5 milestones)

Generic un-prefixed `LAND_SCHEDULE` milestone definitions are strictly prohibited.

---

## 16. External Integration (EDX)

### 16.1 Design Principle

All external actors interact via paper. The system compiles dossiers, tracks SLAs, records outcomes, and advances workflow — but never expects external logins.

### 16.2 Exchange Types (Complete)

| Type | Description | SLA | Used By |
|---|---|---|---|
| MOC_GAZETTE_S4 | MoC S-4 notification | 60d | M2 |
| MOC_GAZETTE_S7 | MoC S-7 notification | 60d | M2 |
| MOC_GAZETTE_S9 | MoC S-9 declaration | 90d | M2 |
| MOC_GAZETTE_S11 | MoC S-11 vesting | 90d | M2 |
| STATE_LA_APPLICATION | State LA application | 60d | M2 |
| STATE_COST_DEPOSIT | Cost of Acquisition | 5d | M2 |
| STATE_RFCTLARR_19 | State S-19 notification | 60d | M2 |
| HQ_DEPT_CLEARANCE | HQ departmental clearance | 15d | M2 |
| DIRECTOR_CONSENT | Directors consent (paper) | 15d | M2 |
| CMD_SANCTION | CMD sanction (paper) | 15d | M2 |
| BOARD_DEVIATION | Board resolution | 30d | M2 |
| LAWYER_TITLE_SEARCH | Lawyer title search | 15d | M3 |
| BLRO_HEIR_AUTH | BL&LRO heir auth | 15d | M3 |
| DISTRICT_TRIBAL_PERMISSION | CNT/SPT permission | 45d | M2 |
| DISTRICT_JUDGE_DEBOTTAR | Debottar permission | 45d | M2 |
| NEWSPAPER_PUB | Newspaper publication | 3d | M2 |
| PANCHAYAT_PROCLAMATION | Village notice | 2d | M2 |
| MUTATION_APPLICATION | Mutation | 60d | M2 |
| AGENCY_CENSUS | Census dataset return | 60d | M6 |
| VALUATION_FOREST | Forest valuer certificate | 15d | M4 |
| VALUATION_PWD | PWD valuer certificate | 15d | M4 |
| COLLECTOR_SIGNATURE | Collector signature | 5d | M5 |
| BANK_RTGS_ACK | Bank acknowledgment | 2d | M8 |
| COURT_TRIBUNAL_DEPOSIT | Court deposit | 90d | M8 |
| EMPLOYMENT_NOTICE_PUB | Employment notice | 21d | M10 |
| PWD_RATE_CHART_UPLOAD | PWD rate chart | 5d | M7 |
| FOREST_STAGE1/2 | FCA Stage I/II | 45d | M2 |
| SDO_PATTA_CANCELLATION | Patta cancellation | 45d | M2 |

### 16.3 External Parties

| Party Code | Name | Type |
|---|---|---|
| MOC | Ministry of Coal | MINISTRY |
| STATE_LA_AUTH | State LA Authority | STATE_AUTHORITY |
| ECL_CMD | CMD, ECL | INTERNAL_EXECUTIVE |
| ECL_DIR_TECH/FIN | Directors | INTERNAL_EXECUTIVE |
| ECL_GM_PLANNING/SAFETY/FINANCE/LRE | HQ Departments | INTERNAL_DEPARTMENT |
| ECL_BOARD | Board of Directors | BOARD |
| NEWSPAPER_EN/LOCAL | Newspapers | MEDIA |
| GRAMPANCHAYAT | Gram Panchayat | STATE_AUTHORITY |
| DIST_COLLECTOR | District Collector | STATE_AUTHORITY |
| CENSUS_AGENCY | Census Agency | AGENCY |
| LAWYER_PANEL | Empanelled Lawyers | PROFESSIONAL |
| BLRO | BL&LRO | STATE_AUTHORITY |
| FOREST_DEPT_WB | WB Forest Dept | FOREST |
| CAMPA | Compensatory Afforestation | FOREST |
| FOREST/PWD_VALUER | Valuers | STATE_AUTHORITY |
| COURT_DIST | District Tribunal | COURT |
| BANK | Bank | BANK |
| ECL_WEBSITE | ECL Website | MEDIA |
| JH_CO/JH_DC | Jharkhand CO/DC | STATE_AUTHORITY |
| JH_FOREST | Jharkhand Forest Dept | FOREST |
| JH_CNT/SNT_AUTH | CNT/SPT Authority | STATE_AUTHORITY |

---

## 17. Non-Functional Requirements

### 17.1 Performance

| Requirement | Target |
|---|---|
| Portal login (capability query) | <200ms |
| Payee lines grid render | <100ms |
| Proposal workspace initial render | <100ms |
| Checklist rule evaluation | <50ms (cached) |
| Concurrent users | 100 enterprise + 1000 citizens |
| Background job dispatch | <1s |

### 17.2 Availability

| Requirement | Target |
|---|---|
| Uptime | 99.5% |
| RTO | 4 hours |
| RPO | 1 hour |
| Deployment | Zero-downtime |

### 17.3 Scalability

| Requirement | Target |
|---|---|
| Database | 131 base tables and 8 views across 13 schemas (100 foreign keys; post-M68 / DEC-13 baseline) |
| Master data volume | 10,000+ mouzas |
| Peak transactions | 5000/hour |
| Background jobs | BullMQ Redis-backed |

### 17.4 Security

| Requirement | Implementation |
|---|---|
| Authentication | Session cookies (enterprise) + OTP (citizen) |
| Authorization | Per-action `authorizeApi()` |
| PAN storage | HMAC-SHA256 hash + last4 |
| Bank details | AES-256-GCM encrypted, decrypt audit-logged |
| Virus scanning | ClamAV on all uploads |
| Path traversal | Strict filename sanitization |
| Rate limiting | Per-IP + per-endpoint |

---

## 18. Database Design Standards

### 18.1 Naming Convention & Foreign Key Identity (BR-19, DEC-6)

Every table and column in the catalog adheres strictly to `docs/database-naming-convention.md`:

| Domain | PK Pattern | FK Pattern |
|---|---|---|
| Business entities | `<entity>_id` | `<entity>_id` |
| Organizational | `<entity>_cd` | `<entity>_cd` |
| Geographic | `<entity>_lgd` | `<entity>_lgd` |
| Configuration | `<entity>_code` | `<entity>_code` |
| Identity hashes | `<entity>_hash` | N/A (never FK) |
| Temporal chains | `<entity>_id` | `superseded_by` |
| Audit actors | `<entity>_id` | `<entity>_by` (or `entry_by`/`updt_by`) |

#### Foreign Key Column Name Identity Invariant (BR-19)
Every foreign key column in PostgreSQL identically matches the column name of the target primary key:
$$\text{Column Name}(\text{FK}) \equiv \text{Column Name}(\text{Target PK})$$
Generic bare `id` primary keys are strictly prohibited. Approved exceptions are limited to self-referential hierarchies (`parent_id`, `superseded_by`) and actor tracking (`entry_by`, `updt_by`, `completed_by`). Verified at 95 foreign keys (93 compliant, 2 approved exceptions, 0 violations).

### 18.2 Column Specifications & Lifecycle Columns
- **Proposal Lifecycle State (`overall_status`)**: Formally defined as `VARCHAR(50)` on `acquisition.acq_proposal` to accommodate long canonical FSM state identifiers (e.g. `CrossCollieryVerification`, `StateLaApplicationPending`, `DirectorConsentPending`). Runtime truncation at standard string widths is prevented at the schema level.
- **Workflow State Code Linking**: `public.process_step_group.workflow_state_code` (`VARCHAR(80)`) enforces mandatory mapping of operational step groups to canonical macro states in `public.workflow_states`.
- **Workflow Transition Authority**: `public.workflow_transitions.required_permission` (`VARCHAR(100)`) mandates explicit statutory permissions for every FSM transition edge (zero NULLs permitted).

### 18.3 Dynamic Process Platform & Condition Evaluation (BR-26)
Following the permanent dropping of `master.checklist` (226 rows), process rules and checklist requirements are governed by dynamic catalog definitions:
- **Standard AST Condition Grammar**: All `show_if` rules in `master.checklist_requirement_rule` and `public.process_step_definition` must conform to standard AST grammar evaluated by `ConditionEvaluator` (`src/core/rules/ConditionEvaluator.ts`):
  - Leaf Condition: `{"field": "<fact_key>", "op": "eq"|"neq"|"gt"|"gte"|"lt"|"lte"|"in"|"notin", "value": <literal>}`
  - Logical Compositions: `{"and": [ ... ]}` and `{"or": [ ... ]}`
  - Non-standard JSON constructs (e.g. JsonLogic `{ "==": ... }`, arbitrary key-value pairs without operators) are strictly prohibited.
- **Process Context Registration (`context_fields`)**: Every process definition in `public.process_definition` must declare all fact keys evaluated in its rules within `config_json.context_fields` (e.g. `acq_mode_id`, `workflow_code`, `has_forest_land`, `has_tribal_land` for `LAND_SCHEDULE`). Fact resolvers ensure runtime hydration of declared context keys.
- **Document Template Signatures**: In `public.document_template_signature`, the column `workflow_state` strictly references canonical `workflow_states.state_code` (e.g. `Drafting`, `UnitSubmitted`, `CrossCollieryVerification`, `AreaVetting`), prohibiting obsolete process step group codes.

### 18.4 Constraints & Data Integrity

| Constraint | Purpose |
|---|---|
| CHECK(status IN...) | Lifecycle enforcement |
| UNIQUE(share_reg_id) | Anti-double-award (BR-3) |
| UNIQUE(paf_asset_id) | Anti-double-R&R (BR-3) |
| UNIQUE(idempotency_key) | Anti-double-pay on Form-D ledger (BR-3) |
| CHECK(threshold_met = pooled >= 2.0) | Nominee pool integrity (BR-10) |
| FK from share_reg_id | Referential integrity between modules |

### 18.5 Audit & Immutable Ledgers

| Standard | Rule |
|---|---|
| `entry_by` | User ID only |
| `entry_ts` | Epoch BigInt / UTC Timestamp |
| Form-D ledger | Append-only (DB `REVOKE UPDATE, DELETE ON disbursement.form_d_ledger`) (BR-6) |
| Possession records | Append-only after `SIGNED_LOCKED` (BR-16) |
| Supersession | New records with `superseded_by` chain |

---

## 19. Security Requirements & RBAC Architecture

### 19.1 Enterprise Role-Based Access Control (RBAC)

The enterprise security architecture defines **20 canonical statutory roles** structured across four administrative tiers (Unit, Area, HQ, Board/Apex) and external citizens (configured in `prisma/seed/role.seed.ts`, as detailed in §3.1).

#### 19.1.1 Zero Inline Comparison Invariant
The platform strictly prohibits any ad-hoc or inline string comparisons for authorization checks (e.g. `user.role === 'Admin'`, `user.roles.includes('...')`, or regex substring matching). Substring-based role matching is an eradicated vulnerability class.
All authorization across UI components, Server Actions, API routes, and application use cases must exclusively invoke canonical guards:
- **`hasRole(user, roleName)`**: Exact Title Case comparison (normalized for whitespace and case).
- **`hasAnyRole(user, roleNames)`**: Checks if the user holds at least one of the specified roles.
- **`hasPermission(user, permKey)`**: Checks specific granular permission key; automatically returns `true` for elevated subjects via `isPrivileged()`.
- **`hasAnyPermission(user, permKeys)`**: Checks if the user holds any of the specified permissions (with `isPrivileged()` override).
- **`isPrivileged(user)`**: Evaluates elevated administrator status; evaluates strictly to `true` iff the user holds the `'*'` wildcard permission. Role names alone NEVER grant privilege (Invariant A2, BR-15).
- **`authorizeApi(permissionKey)`**: Standard API / Server Action middleware guard validating active session, verifying user status, and asserting the target permission.

#### 19.1.2 Title Case Role Invariant (A8 Tripwire)
In compliance with the A8 tripwire rule, all role references in application code, guards, and configuration tables must identically match canonical **Title Case** `public.role.name`:
- Mandatory Examples: `'Land Clerk'`, `'Area General Manager'`, `'Area Land Officer'`, `'Surveyor'`, `'Colliery Manager'`, `'Project Agent'`, `'GM LRE'`, `'Director'`, `'Super Administrator'`.
- All legacy lowercase snake_case variants in `public.process_step_definition.required_role` (e.g. `'land_clerk'`, `'area_gm'`, `'area_land_officer'`, `'surveyor'`) have been permanently rewritten to Title Case in Migration M59 (BR-26). Automated CI tests assert that zero lowercase role keys exist in the catalog.

#### 19.1.3 Wildcard Privilege Separation (Invariant A2)
The `'*'` wildcard permission is strictly reserved for the `Super Administrator` system role. Executive authority roles (including `Director` and `GM LRE`) possess broad statutory permissions across domain modules but are strictly excluded from `'*'` and `'role.manage'`, ensuring clean separation between executive operational governance and RBAC security administration (BR-15).

### 19.2 Clean Architecture Repository Encapsulation (DEC-2)

In strict accordance with DEC-2 and Domain-Driven Design layering:
- **Direct SQL / Prisma Queries Strictly Forbidden**: Next.js route handlers (`src/app/api/`), server actions, and UI components are strictly prohibited from issuing raw SQL queries or invoking Prisma client queries directly.
- **Repository Encapsulation**: All database interactions, raw queries, and transaction management must be encapsulated within dedicated domain repository implementations (`src/infrastructure/repositories/`).
- **Dependency Inversion**: Application use cases depend solely on abstract domain repository interfaces (`src/domain/` or `src/modules/*/interfaces/`), resolved via dependency injection (`Container.ts`).
- **Cryptographic & Realm Separation (DEC-3)**: Public citizen portal routes (`/portal/`, `/api/citizen/`) operate in an isolated realm (`citizen.account`, `citizen.session`, `coalrr_citizen_session`) completely decoupled from enterprise internal staff sessions (`public.user`, `coalrr_session`).

### 19.3 PII Protection (DPDP Act 2023)

| Data Type | Protection | Enforcement Layer |
|---|---|---|
| PAN | HMAC-SHA256 deterministic hash (`pan_hash`) + masked last4 | `IdentityCryptoService`, Zod schemas (BR-14) |
| Bank Details | AES-256-GCM authenticated encryption (`bank_details_enc`) | Decrypt audit-logged, key in secure vault |
| Aadhaar | HMAC-SHA256 deterministic hash (`aadhaar_hash`) + masked last4 | `IdentityCryptoService` |
| Mobile Phone | HMAC-SHA256 hash + masked display | Citizen auth layer |

### 19.4 Data Integrity & Cryptographic Audit

| Invariant | Enforcement |
|---|---|
| FK Naming Identity | Column Name(FK) ≡ Column Name(Target PK) across all 95 foreign keys (BR-19, DEC-6) |
| Cryptographic Hash Chain | SHA-256 running hash chain on `disbursement.form_d_ledger` (`row_hash = sha256(prev_hash + ...)`) (BR-6) |
| Row Hash Verification | Immutable ledger trigger `trg_ledger_hash` computing cryptographic proof |
| Idempotency Key | `UNIQUE(idempotency_key)` on Form-D ledger preventing duplicate payments (BR-3) |

---

## 20. UI/UX Requirements

### 20.1 Enterprise Workspace (12-Column)

```
Header: ProcessActionCenter (state badge, role-filtered actions)
Left 8 cols: Tabbed workspace (Overview/Checklist/Module Data/EDX/Milestones)
Right 4 cols: ApprovalPanel + WorkflowTimeline + ModuleKPI
```

### 20.2 Component Library

| Component | Purpose |
|---|---|
| ProcessActionCenter | Command center with transitions |
| GenericChecklistWorkspace | Dynamic checklist rendering |
| DocumentWorkspaceModal | Statutory document lifecycle |
| EntityFileManagerTrigger | File management |
| ExternalExchangePanel | EDX tracking |
| PoolProgressBar | 2-acre threshold progress |
| StateBadge | Status display |
| SectionSkeleton | Lazy loading fallback |

### 20.3 Citizen Portal

| Page | Content |
|---|---|
| /portal/login | OTP + PAN registration |
| /portal/claims/new | 5-step Form-I wizard |
| /portal/claims/[id] | Status stepper |
| /portal/nominee | Pool dashboard |
| /portal/grievances | Objection form |

---

## 21. Testing Requirements

### 21.1 Test Coverage

| Level | Target |
|---|---|
| Unit tests | 70%+ |
| Integration tests | All critical paths |
| E2E (Playwright) | All user journeys |
| Concurrent tests | Quota race, idempotency |
| Security | Permission matrix (403) |

### 21.2 Critical Test Scenarios

| # | Scenario | Module |
|---|---|---|
| 1 | Golden math per mode | M4 |
| 2 | Concurrent quota=1, two parallel | M10 |
| 3 | XOR: paid→nomination blocked | M8/M9 |
| 4 | Disputed→tribunal (bank stripped) | M3/M8 |
| 5 | Land-only payee NOT blocked by R&R dispute | M8 |
| 6 | Form-D hash chain tamper detection | M8 |
| 7 | Double-pay prevention | M8 |
| 8 | Concurrent promotion (same PAN) | M6 |
| 9 | Merge preserves identity | M6 |
| 10 | Contribution revoked→pool drops | M9 |
| 11 | Geofence rejection | M5 |
| 12 | Female counselling mandatory | M10 |
| 13 | Pan-verified PAF before M7 | M6/M7 |
| 14 | Parallelism M7+M4 | M7 |

---

## 22. Compliance & Statutory Requirements

| Statute | Compliance |
|---|---|
| CBA (A&D) Act 1957 | Gazette chain S4→S7→S9→S11 |
| RFCTLARR Act 2013 | Circle×MF, 100% solatium, S-19 chain |
| CIL R&R Policy | Package deal, 2-acre threshold, job/money XOR |
| DPDP Act 2023 | PAN hash, encrypted bank details, consent records |
| PESA/CTN/SNT | Tribal permission via EDX |
| Forest Conservation Act 1980 | Stage-I/II clearances |
| Public Procurement | EDX paper audit trail |

---

## 23. Glossary

| Term | Definition |
|---|---|
| CBA | Coal Bearing Areas (Acquisition & Development) Act 1957 |
| RFCTLARR | Right to Fair Compensation and Transparency in Land Acquisition, Rehabilitation and Resettlement Act 2013 |
| DP | Direct Purchase (non-statutory negotiation) |
| PAF | Project Affected Family |
| EDX | External Dossier Exchange (paper-world tracking) |
| SSOT | Single Source of Truth |
| PAN | Permanent Account Number |
| RoR | Record of Rights (Khatian) |
| MF | Multiplication Factor |
| CL | Checklist (CL-1.1, CL-3, etc.) |
| MoC | Ministry of Coal |
| BL&LRO | Block Land & Land Reforms Officer |
| XOR | Exclusive OR (job vs money) |
| Idempotency key | Unique constraint preventing duplicate payments |
| Supersession | Append-only correction chain |
| Annexure A/B/C | Plot schedule classification: Annexure A (Fresh/Unencumbered, P = 0), Annexure B (Prior ECL Purchases Excluded, P > 0), Annexure C (Operative Net Schedule, T - P). Golden Invariant: Total B + Total C ≡ Gross RoR (T). Partial plots appear in both B and C. |
| Fork event | ACQUISITION_NOTIFIED splits the system into two tracks |
| Per-payee convergence | Each order's lines checked independently |
| PAN-keyed | PAN hash as universal person identity across all tables |
| Trigger-maintained | pooled_acreage updated automatically by DB trigger |
| Append-only | No UPDATE/DELETE on financial tables (DB REVOKE) |
| External_OFFLINE | Paper signature recorded by ECL officer |
| Row lock | FOR UPDATE on master.project during appointment |

---

## 24. Appendices

### Appendix A: Permission Matrix

All permissions in the COALRR platform are registered under the canonical `'web'` guard namespace (Single-Guard Invariant A11). Permissions are mapped to canonical Title Case roles:

| Permission | Guard | Assigned Canonical Roles |
|---|---|---|
| payroll.view | web | Surveyor, Area Land Cell Member, Area General Manager, HQ Roles |
| payroll.create | web | Surveyor, Land Clerk |
| payroll.sign_antidup | web | Surveyor, Land Clerk, Colliery Manager, Project Agent |
| payroll.area_vet | web | Area Land Officer, Area Land Cell Member, Area General Manager |
| payroll.hq_vet | web | GM Planning, GM Finance, GM LRE |
| payroll.award.publish | web | Area General Manager, GM LRE, Director |
| claim.view | web | Surveyor, Land Clerk, Area Land Officer, Area Land Cell Member, Area General Manager, HQ Roles |
| claim.certify | web | Surveyor, Land Clerk (also Area Land Officer, GM LRE, Director, Super Administrator) |
| claim.legal_scrutiny | web | Legal Officer, Area Land Officer (also Land Officer LRE, GM LRE, Director, Super Administrator) |
| claim.publish | web | Area General Manager, GM LRE |
| paf.record | web | Surveyor (field) |
| paf.lock | web | Area General Manager, GM LRE |
| possession.dispatch | web | Land Clerk, Area Land Officer, Area General Manager |
| possession.sign_manager | web | Colliery Manager |
| disbursement.execute | web | Area Finance Manager, GM Finance |
| employment.appoint | web | HQ Personnel / Director (Apex) |
| edx.dispatch | web | GM LRE, Land Officer LRE |
| edx.record | web | GM LRE, Land Officer LRE |
| ledger.view | web | All enterprise roles (read-only audit) |
| org.manage | web | Super Administrator, Director Tech (also GM LRE) |
| user.manage | web | Super Administrator, Director Tech (also GM LRE) |

### Appendix B: Statutory Rate Configuration

| Rate Code | Mode | Rate |
|---|---|---|
| SOLATIUM_PCT | RFCTLARR | 100% |
| SOLATIUM_PCT | CBA | 30% |
| ESCALATION_PCT | RFCTLARR | 12% p.a. |
| MF_DEFAULT | RFCTLARR | 1.0-2.0 |
| SOR | R&R | PWD rates |

### Appendix C: Naming Convention Enforcement

| Rule | Enforcement |
|---|---|
| FK column = PK column | CI check script (`schema-memory-fresh.test.ts`, BR-19) |
| MODULE_CODES constants | AGENTS.md |
| Epoch BigInt timestamps | AGENTS.md |
| PAN hash + last4 | AGENTS.md |

### Appendix D: Database Schema Overview

```
13 schemas, 131 base tables, 8 views, 100 foreign keys (post-M68 / DEC-13 baseline)
Schemas: acquisition, audit, citizen, claims, disbursement, edx,
         employment, master, paf, payroll, possession, public, rnr
```

*(Supersession Note: The initial Phase 3 audit reported 133 base tables and 95 foreign keys. Subsequent schema hygiene, migration M68, and DEC-13 consolidation finalized the active PostgreSQL catalog at 131 physical base tables, 8 views, and 100 foreign keys with zero phantom models per `.agent-memory/schema-map.md`.)*

#### Remediation & Verification Highlights (Phases 0–3, Migration M59)
1. **Catalog Counts Verified**: Exactly 131 base tables, 8 views, and 100 foreign keys (98 compliant with FK/PK name identity, 2 approved self-referential exceptions, 0 violations).
2. **Legacy Table Purge**: Legacy static table `master.checklist` (226 rows) permanently dropped with zero orphan dependencies, superseded by `master.checklist_requirement_rule` and `public.process_step_definition`.
3. **M59 Consistency Schema Fields**:
   - `public.process_step_group.workflow_state_code VARCHAR(80)`: Mandatory link anchoring micro step groups to canonical FSM macro states (zero NULLs on active groups).
   - `public.workflow_transitions.required_permission VARCHAR(100)`: Explicit statutory authority for every FSM transition edge (zero NULLs).
   - `acquisition.acq_proposal.overall_status VARCHAR(50)`: Expanded width accommodating long descriptive FSM states (`CrossCollieryVerification`, `StateLaApplicationPending`, etc.).
   - `public.process_definition.config_json.context_fields`: Array of declared fact keys required for rule evaluation (`acq_mode_id`, `workflow_code`, etc.).
   - Standard AST grammar on `master.checklist_requirement_rule.show_if` (`field`, `op`, `value`).
   - Milestone definition partitioning: 23 CBA, 8 RFCTLARR, 5 DP milestones in `public.milestone_definition(module_code)` with zero generic `LAND_SCHEDULE` records and 5 synonyms permanently deleted.

### Appendix E: Inter-Module Status Contract Master Matrix

The complete, verified cradle-to-grave Data Availability Contract matrix tracing all inter-module handoffs (H1 through H13 / C1 through C14) from project baseline to mutation loop closure, complete with mode exceptions, code citations, and the PRD vs. Code Delta Register, is published in:
👉 [`docs/module-data-contracts.md`](./module-data-contracts.md)

| Contract # | From Module | To Module | Consuming Entry Point | Load-Bearing Status / Invariant | Grade |
|---|---|---|---|---|---|
| C1 | M1 Project Master | M2 Land Acquisition | `CreateProposalUseCase` | `master.project.status = 1` (`locked_at IS NOT NULL`) | VERIFIED |
| C2 | M2 Land Acquisition | M3 Citizen Claims | `share-register/route.ts` | CBA: `GazetteS9Published`; RF: `Sec19Published`; DP: `DeedExecuted` | VERIFIED |
| C3 | M2 Land Acquisition | M3 Citizen Claims | `share-register/route.ts` | `plot_schedule.acq_status NOT IN ('DROPPED')` $\wedge$ `annexure_state != 'B'` | VERIFIED |
| C4 | M2 Land Acquisition | M4 Compensation Payroll | `AddPayrollLineUseCase` | `annexure_state != 'B'` $\wedge$ `acq_status NOT IN ('DROPPED')` $\wedge$ $P < T$ | VERIFIED |
| C5 | M3 Citizen Claims | M4 Compensation Payroll | `payroll.get_eligible_shares` | `share_register.share_status IN ('VERIFIED', 'CONFIRMED', 'UNCLAIMED')` | VERIFIED |
| C6 | M4 Compensation Payroll | M5 Possession Management | `possession.check_unlock_gate` | `payroll.compensation_payroll.state = 'AwardPublished'` $\wedge$ 21d notice clear | VERIFIED |
| C7 | M5 Possession Management | M8 Disbursement / M9 Nomination | `possession.record.status = 'SIGNED_LOCKED'` | `plot_schedule.poss_status = 'TAKEN'` (trigger written) | VERIFIED |
| C8 | M6 PAF Census | M7 R&R Asset Payroll | `PrismaRnrPayrollRepository` | `paf.paf_family.census_state = 'LOCKED'` $\wedge$ `pan_verified = TRUE` | VERIFIED |
| C9 | M4+M5+M7 Convergence | M8 Disbursement | `disbursement.check_convergence` | Land: AwardPublished $\wedge$ PaymentEligible $\wedge$ TAKEN; R&R: RnRAwardApproved $\wedge$ LOCKED | VERIFIED |
| C10 | M8 Disbursement | M9 Nominee Pool | `ExecuteDisbursementPaymentUseCase` | `disbursement_order.status IN ('EXECUTED', 'RECONCILED')` $\wedge$ Form-D sealed | VERIFIED |
| C11 | M8 Disbursement | M9 Nominee Pool | `ExecuteDisbursementPaymentUseCase` | XOR: `opted_monetary_in_lieu = TRUE` $\Rightarrow$ `EXHAUSTED_MONETARY` in ledger | VERIFIED |
| C12 | M9 Nominee Pool | M10 Employment | `CheckApplicationGatesUseCase` | `nominee_pool.status = 'THRESHOLD_MET'` ($\ge 2.0000$ ac) $\wedge$ contributions ACTIVE | VERIFIED |
| C13 | M10 Employment | Cross-Module HR / Board | `appoint_nominee` (SP) | `application.status = 'APPOINTED'` $\wedge$ `JOB_CONSUMED` / `AREA_CONSUMED` | VERIFIED |
| C14 | M10 Employment + Mutation | M2 Land Acquisition | `PriorPurchaseResolutionService` | `khatian_share.status = 'ACTIVE'` (ECL) $\Rightarrow$ feeds Annexure-B $P$ in future proposals | PARTIAL (DESIGNED LOOP) |

---

*This PRD is the canonical product requirements document. All architectural decisions, corrections, and design refinements from the full design conversation are incorporated. Any deviation from this document requires a formal change request referencing the affected section.*