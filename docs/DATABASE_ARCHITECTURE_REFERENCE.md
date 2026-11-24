# COALRR Database Architecture & Topology Complete Reference

> **Authoritative Single Source of Truth (SSoT)** for Database Topology, Relational Schemas, Constraints, Enums, Stored Procedures, Triggers, and Architectural Invariants across COALRR.  
> **Database Engine**: PostgreSQL 15.15  
> **ORM & Catalog Abstraction**: Prisma ORM 7.x (`prisma/schema.prisma`) with PostgreSQL Multi-Schema Support  
> **Architecture Pattern**: Clean Architecture & Domain-Driven Design (DDD)  
> **Active Schemas**: 13 Schemas (`acquisition`, `audit`, `citizen`, `claims`, `disbursement`, `edx`, `employment`, `master`, `paf`, `payroll`, `possession`, `public`, `rnr`)  
> **Catalog Inventory**: 126 Base Tables, 10 Views, 109 Foreign Key Constraints  

---

## 1. Executive Database Topology & Architectural Principles

### 1.1 The 13 PostgreSQL Schemas Overview
COALRR partitions enterprise data across thirteen distinct PostgreSQL schemas to enforce strict Domain-Driven Design (DDD) boundaries, isolate public citizen interactions from enterprise administrative structures, provide tamper-evident accounting ledgers, and prevent cross-domain relational spaghetti.

```
                           ┌──────────────────────────────────────────────┐
                           │          POSTGRESQL DATABASE CATALOG         │
                           │                 coalrrnextjsv2               │
                           └──────────────────────┬───────────────────────┘
                                                  │
         ┌─────────────────────────┬──────────────┴───────────────┬─────────────────────────┐
         │ Core Cadastre & Land    │ Citizen & Security           │ Entitlements & Finance  │
         ├─────────────────────────┼──────────────────────────────┼─────────────────────────┤
         │ • acquisition           │ • citizen (Public Realm)     │ • disbursement          │
         │ • possession            │ • public (Enterprise Realm)  │ • payroll (M4 Land)     │
         │ • claims                │ • audit (Immutable Logs)     │ • rnr (M7 Assets & R&R) │
         │ • master                │ • edx (External Exchange)    │ • employment (M9 & M10) │
         │ • paf (Census)          │                              │                         │
         └─────────────────────────┴──────────────────────────────┴─────────────────────────┘
```

| Schema Name | Base Tables | Views | Primary DDD Domain & Statutory Responsibility |
|---|---|---|---|
| `acquisition` | 6 | 1 | Land Acquisition Proposals (M2), Cadastral Plot Schedules, Land-Type Breakdowns, and Spatial Bounds. |
| `audit` | 3 | 0 | Immutable enterprise application logs, activity streams, security events, and signed URL generation audits. |
| `citizen` | 3 | 0 | Public citizen portal identity, cryptographic OTP sessions, citizen accounts, and DPDP Act 2023 consent records. |
| `claims` | 5 | 0 | Citizen Form-I land claims (M3), parcel ownership claims, title inquiry notices, and share register slices. |
| `disbursement` | 7 | 0 | Payment orders (M8), banking convergence verification, SHA-256 hash-chained Form-D ledger, and XOR entitlement burn ledger. |
| `edx` | 1 | 0 | External Data Exchange (EDX) with State Revenue, Forest Departments, District Collectors, and legal panels. |
| `employment` | 3 | 0 | Nominee land pooling (M9), employment applications (M10), and atomic appointment job serial allocation counters. |
| `master` | 39 | 2 | Enterprise master data, administrative hierarchy (Area/Mine), Cadastral Land Records of Rights (RoR), and checklist rules. |
| `paf` | 5 | 2 | Project Affected Family (PAF) census (M6), socio-economic surveys, structural asset inventories, and digital PAF ID cards. |
| `payroll` | 2 | 1 | Land compensation payroll batches (M4), payee valuation lines, 4-signature anti-duplication awards, and award numbers. |
| `possession` | 3 | 0 | Physical land possession handover (M5), surveyor field inspections, geofence verification, and Form-IV certificates. |
| `public` | 42 | 4 | Enterprise staff users, RBAC (roles, permissions, organizational scopes), Document Engine templates, and Workflow Spine. |
| `rnr` | 7 | 0 | Rehabilitation and Resettlement (R&R) asset payrolls (M7), displacement grants, and resettlement colony plot allotments. |
| **Total (13)** | **126** | **10** | **Complete Integrated Statutory Land & Entitlement Architecture (136 Objects)** |

---

### 1.2 Core Architectural Decision Records (ADRs)

#### DEC-1: Develop-On without Database Wipe & Re-baseline
- **Affirmed & Binding**: The database migration chain and physical catalog represent significant verified structural machinery (109 FKs, 59+ CHECK constraints, 11+ triggers, 60+ routines/stored procedures, sequences, and extensions).
- **Mandate**: `prisma migrate dev` is strictly prohibited. Schema evolution is delivered exclusively via reviewed manual SQL migration scripts in `db/migrations/`. Re-baselining or dropping schemas in production/staging environments is forbidden.

#### DEC-2: Clean Architecture and Domain-Driven Design Layering
- **Layer 1 (Domain)**: Pure business entities, value objects, domain events, and repository interfaces (`src/domain/`, `src/modules/*/interfaces/`). Zero dependencies on Prisma, Next.js, or external drivers.
- **Layer 2 (Infrastructure)**: Technical implementations (`src/infrastructure/`), Prisma repositories, storage adapters, and cryptographic services.
- **Layer 3 (Application)**: Use Cases orchestrating business rules and DTOs (`src/application/use-cases/`, `src/modules/*/application/`).
- **Layer 4 (Presentation)**: Next.js route handlers (`src/app/api/`) and React components.
- **Zero Raw SQL Rule (DEC-6)**: Direct Prisma client invocations (`db.*`) or raw `$queryRaw` statements outside repository implementations are strictly prohibited.

#### DEC-3: Cryptographic & Architectural Separation of Realms
- **Citizen Realm**: Authentication via mobile OTP (`/api/citizen/auth/`), backed by `citizen.account`, `citizen.session`, and `citizen.consent`. Public portal isolated at `src/app/citizen/` using secure cookie `coalrr_citizen_session` (24-hour TTL). Citizen PANs are hashed using deterministic HMAC-SHA256 (`pan_hash = sha256('PAN:' + upper(trim(pan)))`); plaintext PANs are never stored in the database.
- **Enterprise Realm**: Authentication via enterprise credentials, backed by `public.user` and `public.auth_session`. Internal portal using cookie `coalrr_session`.
- **Absolute Non-Interchangeability**: Under no circumstances may citizen authentication records or sessions be unified with enterprise user models.

#### DEC-17: Ambient Database Transaction & Rollback via `ITransactionManager`
- Multi-step operations involving financial settlement, ledger sealing, and statutory quota burns must execute inside atomic transactions (`ITransactionManager.runInTransaction`).
- Repositories accept an optional ambient transactional client (`tx?: TxClient`). If any step fails (e.g. hash chain mismatch, XOR burn error, or constraint violation), the entire transaction aborts cleanly with zero orphaned rows.

#### DEC-40: Code-Defined Typed Workflow Spine with Derived Projections
- Replaced dynamic DB-seeded transition lookup (superseding DEC-4). Workflow execution across all 10 modules is governed by two physical tables:
  1. `public.process`: Stores the singleton execution state per entity (`id`, `entity_type`, `entity_id`, `flow_code`, `state`, `claimed_by`, `state_entered_at`).
  2. `public.workflow_action`: Immutable append-only audit trail capturing every state hop (`id`, `process_id`, `action`, `from_state`, `to_state`, `actor_id`, `justification`, `recommendation`).
- Transitions, roles, and guards are defined in compile-time typed TypeScript graphs (`src/core/workflow/spine/flows/`).
- `WorkflowSpineEngine.route()` is the sole authorized writer of `process.state`, executing under an exclusive row-level lock (`SELECT ... FOR UPDATE`).
- Domain entities maintain zero independent workflow state counters; entity badges and readiness flags are pure derived projections.

#### DEC-56: Corporate Governance Boundary & Apex Invariant
- **Operational Login Boundaries**: Operational user login accounts in COALRR are strictly confined to **`UNIT`**, **`AREA`**, and **`HQ (L&RE)`**.
- **Apex Authorities are Offline**: Apex corporate authorities (Director Personnel, Director Technical, Director Finance, Chairman & Managing Director [CMD], Corporate Board, and Ministry of Coal) have **zero interactive software accounts**.
- **Evidentiary Milestones**: High-level sanctions (Director Consents, CMD Sanction Orders, Corporate Board Resolutions, Gazette Publications) are recorded exclusively as **Milestones** (`public.manual_milestone` backed by `public.milestone_definition`) by authorized operating officers of the L&RE Department and General Manager (L&RE). Scanned PDF attachments, physical reference numbers, and sanction dates are captured without modeling apex executives as blocking workflow users.

---

### 1.3 Foreign Key Column Naming Identity Standard (BR-19)
The database enforces strict naming symmetry between foreign key columns and target primary key columns:
$$\text{Column Name}(\text{FK}) \equiv \text{Column Name}(\text{Target PK})$$

Generic bare `id` primary keys are banned for core domain entities. Every primary key must be named explicitly `<entity>_id` (e.g., `user_id`, `role_id`, `file_id`, `schedule_id`, `possession_id`) or use its canonical statutory code (`proj_cd`, `acq_mode_id`, `mouza_lgd`).

#### Approved Whitelist Exceptions
1. **Self-Referential Hierarchies / Lineage Chains**: `parent_id`, `superseded_by`, `supersedes_id` referencing the table's own primary key.
2. **Actor Tracking Columns**: `entry_by`, `updt_by`, `attached_by`, `completed_by`, `assigned_user_id`, `signed_by`, referencing `public.user(user_id)`.
3. **Multi-Role Identical-Type References**: E.g. `sub_landt_id` in `plot_schedule_land_type` referencing `master.landtype(landt_id)`, or `ecl_owner_id` vs `original_owner_id` in `master.mutation`.

---

## 2. Comprehensive Schema & Table-by-Table Deep Dive

Every table across all 13 schemas is cataloged below with its physical database name, Prisma ORM model mapping, Primary Key, Foreign Keys, Row Count Classification, and architectural purpose.

```
Row Count Legend:
- config (N)   : Static reference, lookup, statutory configuration, or rate table (N rows).
- business (N) : Transactional business records, operational intake, or state tracking (N rows).
- empty (0)    : Operational table initialized in DDL, populated dynamically during execution.
```

---

### 2.1 Schema: `acquisition` (Land Acquisition & Cadastre)
**Domain Boundary**: Governs land acquisition proposals under statutory regimes (CBA Act 1957, Direct Purchase, RFCTLARR Act 2013). Manages plot schedules, village cadastral bounds, land-use classifications, and statutory Annexure A/B/C mathematical reconciliations.

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `acq_proposal` | `acq_proposal` | `proposal_id` (UUID) | `area_cd` $\to$ `master.area(area_cd)`<br>`mine_cd` $\to$ `master.mine(mine_cd)`<br>`acq_mode_id` $\to$ `master.acqu_mode(acq_mode_id)`<br>`proj_cd` $\to$ `master.project(proj_cd)` | business (4) | Root acquisition proposal dossier. Tracks `proposal_no`, statutory mode, total estimated cost (`grand_total_cost_est`), approval dates, and apex milestones. |
| `mode_fork_reaction` | `mode_fork_reaction` | `acq_mode_id` (BigInt) | `acq_mode_id` $\to$ `master.acqu_mode(acq_mode_id)` | business (6) | Configures workflow fork reactions, initial stage routing, and document requirements per acquisition mode. |
| `plot_schedule` | `plot_schedule` | `schedule_id` (BigInt) | `mouza_lgd` $\to$ `master.mouza(mouza_lgd)`<br>`proposal_id` $\to$ `acquisition.acq_proposal(proposal_id)`<br>`plot_id` $\to$ `master.land_plot(plot_id)` | business (25) | Physical parcel schedules. Contains cadastral plot numbers (`plot_no`), gross RoR area (`total_ror_area`), acquired area (`to_be_acquired_area`), prior purchases (`previously_purchased_area`), stored generated capacity `available_area`, and generated `annexure_state`. |
| `plot_schedule_history` | `plot_schedule_history` | `history_id` (BigInt) | None | business (105) | Immutable audit log capturing before/after area mutations on `plot_schedule`. Populated by `trg_plot_schedule_audit`. |
| `plot_schedule_land_type` | `plot_schedule_land_type` | `schedule_land_type_id` (BigInt) | `schedule_id` $\to$ `acquisition.plot_schedule(schedule_id)`<br>`landt_id` $\to$ `master.landtype(landt_id)`<br>`sub_landt_id` $\to$ `master.landtype(landt_id)` | config (29) | Breakdown of parcel area across soil and statutory land classes (e.g. Baid, Kanali, Sol, Danga, Homestead). Area bounded by `trg_plot_schedule_land_type_area_limit`. |
| `proposal_snapshot` | `proposal_snapshot` | `id` (Text) | None | empty (0) | Immutable point-in-time serialized JSON state of an entire proposal dossier (relocated from `public` under DEC-14). |

#### Views in `acquisition`
- `v_land_purchase_tally_report` [VIEW]: Canonical high-performance reporting projection. Joins plots, co-owners, monetary compensation, payment orders, employment nominations, and R&R allowances using Common Table Expressions (CTEs), eliminating Cartesian product row explosion.

---

### 2.2 Schema: `audit` (Enterprise Security & Compliance Trails)
**Domain Boundary**: Centralized immutable logging and audit repository. Zero business logic. Stores operational activity trails, security exception events, and signed URL generation audits.

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `activity_log` | `activity_log` | `id` (BigInt) | `application_log_id` $\to$ `audit.application_log(id)` | business (28,205) | Granular domain activity stream capturing entity mutations, status changes, user actors, and JSON before/after snapshots. |
| `application_log` | `application_log` | `id` (BigInt) | None | business (11,628) | High-level system log capturing HTTP request context, endpoints, IP addresses, execution durations, and error traces. |
| `signed_url_log` | `signed_url_log` | `id` (Text) | None | empty (0) | Audit log for temporary signed download URLs issued for secure file vault documents (relocated from `public` under DEC-14). |

---

### 2.3 Schema: `citizen` (Public Portal Identity & Consent)
**Domain Boundary**: Public citizen identity isolation realm (DEC-3). Protects claimant privacy under the Digital Personal Data Protection (DPDP) Act 2023. Handles mobile OTP verification, digital consent, and citizen session tokens.

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `account` | `account` | `id` (UUID) | None | business (11) | Public citizen accounts. Identified by mobile number and deterministic HMAC-SHA256 `pan_hash`. Plaintext PAN/Aadhaar is never stored. |
| `consent` | `consent` | `id` (UUID) | None | business (37) | Statutory DPDP digital consent records tracking consent artifact version, IP address, purpose code, and consent timestamp. |
| `session` | `session` | `id` (UUID) | None | business (34) | Active citizen browser sessions authenticated via OTP. Cookie: `coalrr_citizen_session` (24-hour TTL). |

---

### 2.4 Schema: `claims` (Form-I Land Claims & Share Register)
**Domain Boundary**: Land loser entitlement claims (M3). Governs intake of Form-I statutory applications, plot parcel declarations, land share registry slices, inquiry notices (Form 2), and grievance redressals.

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `form_i_claim` | `form_i_claim` | `id` (Text) | None | business (15) | Form-I land compensation claims filed by citizens. Tracks declared tenancy, claimed acreage (`own_share_acres`), Tally Engine match status (`match_status`), and approval lifecycle. |
| `form_i_claim_plot` | `form_i_claim_plot` | `id` (Text) | `form_i_claim_id` $\to$ `claims.form_i_claim(id)` | business (16) | Individual plot parcels declared within a Form-I claim. Links to cadastral plot numbers, khatian numbers, and declared share fractions. |
| `grievance` | `grievance` | `id` (Text) | None | business (1) | Citizen objections, heirship disputes, and compensation grievances. Unresolved grievances block physical possession dispatch and payment convergence. |
| `notification_publication` | `notification_publication` | None (Compound) | None | empty (0) | Tracks statutory 21-day public transparency notice publications (Form-III) in village notice boards and local gazettes. |
| `share_register` | `share_register` | `share_reg_id` (Text) | `share_id` $\to$ `master.khatian_share(share_id)` | business (19) | The Single Source of Truth for verified plot shares eligible for compensation or employment. Carries `share_status`, locked flags (`is_locked`), and XOR burn status (`EXHAUSTED_MONETARY`). |

---

### 2.5 Schema: `disbursement` (Financial Settlement & Permanent Ledgers)
**Domain Boundary**: Financial execution (M8). Governs payment orders, multi-line payee settlement, statutory 4-way banking convergence, append-only Form-D permanent ledgers, and entitlement XOR burn tracking.

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `annuity_installment` | `annuity_installment` | `installment_id` (UUID) | `order_id` $\to$ `disbursement.order(order_id)`<br>`schedule_id` $\to$ `disbursement.annuity_schedule(schedule_id)` | empty (0) | Monthly annuity payout installment records with due dates, payment states, and banking UTR references. |
| `annuity_schedule` | `annuity_schedule` | `schedule_id` (UUID) | None | empty (0) | Master annuity schedules for lifetime alternative compensation in lieu of employment or lump-sum payment. |
| `entitlement_ledger` | `entitlement_ledger` | `entry_id` (Text) | None | business (2) | Strictly append-only entitlement ledger (BR-6). Records quota events: `AREA_CONSUMED`, `JOB_CONSUMED`, `AREA_EXHAUSTED_MONETARY` (BR-2 XOR), and `QUOTA_REVISED`. |
| `form_d_ledger` | `form_d_ledger` | `id` (Text) | `order_id` $\to$ `disbursement.order(order_id)` | business (1) | The statutory Form-D Permanent Compensation Ledger. Tamper-evident SHA-256 hash chaining (`row_hash` $\to$ `previous_hash`). Double-pay prevented via `UNIQUE(idempotency_key)`. UPDATE/DELETE revoked at DDL level. |
| `order` | `order` | `order_id` (UUID) | `court_id` $\to$ `master.court_account(court_id)`<br>`proposal_id` $\to$ `acquisition.acq_proposal(proposal_id)` | business (4) | One payment order per payee (PAN-keyed). Bundles land compensation (M4) + R&R allowances (M7). Encrypted bank details (`bank_details_enc`). Supports `TRIBUNAL` dispute routing. |
| `order_line` | `order_line` | `line_id` (UUID) | `share_reg_id` $\to$ `claims.share_register(share_reg_id)`<br>`order_id` $\to$ `disbursement.order(order_id)` | business (7) | Line items linked to specific entitlement sources (`payroll.compensation` or `rnr.payroll`). Guarded by `trg_validate_order_line_source`. |
| `workflow_freeze` | `workflow_freeze` | `freeze_id` (UUID) | None | empty (0) | Statutory 21-day public notice freeze table. Enforces administrative holds preventing premature disbursement or appointment execution. |

---

### 2.6 Schema: `edx` (External Data Exchange)
**Domain Boundary**: Governs statutory interfaces with external institutions (State Revenue Authorities, District Land Acquisition Officers, Forest Departments, and State Legal Tribunals).

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `exchange` | `exchange` | `exchange_id` (UUID) | `exchange_type` $\to$ `master.external_exchange_type(exchange_type)`<br>`party_id` $\to$ `master.external_party(party_id)` | business (1) | External communication audit record capturing dispatch dates, receipt acknowledgments, reference numbers, and digital artifacts. |

---

### 2.7 Schema: `employment` (Nominee Pooling & Colliery Jobs)
**Domain Boundary**: Governs statutory colliery employment schemes under CIL R&R Policy (M9 & M10). Enforces the $\ge 2.0000$ acre pooling threshold, one-job-per-PAN lifetime limits (BR-1), XOR monetary burns (BR-2), and atomic project quota serial counters.

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `application` | `application` | `application_id` (UUID) | `pool_id` $\to$ `employment.nominee_pool(pool_id)`<br>`proj_cd` $\to$ `master.project(proj_cd)` | business (1) | Formal employment application dossier. Tracks verification stages, female nominee Form-XXIII counselling (`female_counselling_data`), permanent serial code (`job_serial_code`), and appointment orders. |
| `nominee_pool` | `employment_nominee_pool` | `pool_id` (UUID) | `owner_id` $\to$ `master.land_owner(owner_id)`<br>`proj_cd` $\to$ `master.project(proj_cd)` | business (2) | Grouping pool for small landholders. Aggregates acreage (`pooled_acreage`). Atomically unlocks via `trg_pool_progress` when `pooled_acreage >= 2.0000`. |
| `nominee_pool_contribution` | `employment_nominee_pool_contribution` | `id` (UUID) | `share_reg_id` $\to$ `claims.share_register(share_reg_id)`<br>`pool_id` $\to$ `employment.nominee_pool(pool_id)` | business (4) | Land share pledges to a pool. Guarded by `trg_chk_nominee_pool_share_unique` enforcing anti-double pooling, share area ceilings, and BR-2 XOR monetary burn exclusions. |

---

### 2.8 Schema: `master` (Enterprise Master Data & Cadastral RoR)
**Domain Boundary**: Enterprise reference backbone. Governs organizational hierarchy (Area, Mine, Project), administrative boundaries (State, District, Block, Police Station, Mouza), legal cadastral tenancy (Khatian, Plot, Shares, Landowners), valuation rates, and statutory checklist rules.

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `acqu_mode` | `acqu_mode` | `acq_mode_id` (BigInt) | None | config (9) | Statutory land acquisition modes (1=CBA Act, 2=RFCTLARR, 6=Direct Purchase, etc.). |
| `app_modules` | `app_modules` | `module_code` (VarChar) | None | config (13) | Canonical platform modules (`LAND_SCHEDULE`, `COMPENSATION_PAYROLL`, `EMPLOYMENT_APP`, `POSSESSION`, etc.). |
| `area` | `area` | `area_cd` (VarChar) | `state_lgd` $\to$ `master.state(state_lgd)` | config (29) | Administrative Colliery Areas (e.g., Sripur, Salanpur, Kajora, Kenda). |
| `asset_type` | `asset_type` | `asset_type_id` (BigInt) | None | config (32) | Classification of structures, wells, trees, and homestead assets. |
| `block` | `block` | `block_lgd` (BigInt) | None | config (133) | Government Revenue Development Blocks (LGD coded). |
| `caste` | `caste` | `cast_id` (BigInt) | None | config (5) | Social category master (SC, ST, OBC, General). |
| `checklist_requirement_rule` | `checklist_requirement_rule` | `chk_id` (BigInt) | `module_code` $\to$ `master.app_modules(module_code)` | config (164) | Statutory compliance checklist rules. Stores Abstract Syntax Tree (AST) evaluation conditions (`show_if`), MIME validation, and vernacular prompts. |
| `comp_rate_config` | `comp_rate_config` | `rate_id` (BigInt) | `acq_mode_id` $\to$ `master.acqu_mode(acq_mode_id)` | config (6) | Valuation multipliers (Solatium 100%, Escalation 12% p.a., Land Factor). |
| `court_account` | `court_account` | `court_id` (UUID) | None | config (1) | Legal tribunal bank accounts for depositing disputed compensation awards. |
| `district` | `district` | `district_lgd` (BigInt) | None | config (12) | Revenue Districts (LGD coded). |
| `entity_sequence` | `entity_sequence` | `entity_type`, `scope_id` | None | config (8) | Centralized human-readable identifier sequence generators. |
| `external_exchange_type` | `external_exchange_type` | `exchange_type` (VarChar) | None | config (24) | Categories of statutory external communications. |
| `external_party` | `external_party` | `party_id` (BigInt) | None | config (17) | External statutory agencies (District Collector, BL&LRO, Forest Officer). |
| `gis_plot` | `gis_plot` | `gis_plot_id` (BigInt) | None | empty (0) | Spatial GIS geometry representation of cadastral parcels. |
| `khatian` | `khatian` | `khatian_id` (VarChar) | None | config (16) | Record of Rights (RoR) Tenancy documents. Keyed by formula: `mouza_lgd + khatian_type + khatian_no` (BR-32). |
| `khatian_plot` | `khatian_plot` | `khatian_plot_id` (UUID) | `khatian_id` $\to$ `master.khatian(khatian_id)`<br>`plot_id` $\to$ `master.land_plot(plot_id)` | config (16) | M:N junction mapping RoR Khatians to physical land plots. Area bounded by `trg_khatian_plot_total_area_limit`. |
| `khatian_share` | `khatian_share` | `share_id` (UUID) | `khatian_id` $\to$ `master.khatian(khatian_id)`<br>`khatian_plot_id` $\to$ `master.khatian_plot(khatian_plot_id)`<br>`owner_id` $\to$ `master.land_owner(owner_id)` | config (19) | Individual landowner share slices within a khatian plot. Sum of shares bounded by `trg_khatian_share_aggregate_limit`. |
| `land_owner` | `land_owner` | `owner_id` (UUID) | None | config (19) | Legal landowners named in RoR records. Stores names and deterministic HMAC-SHA256 `pan_hash` (BR-14). |
| `land_plot` | `land_plot` | `plot_id` (BigInt) | None | config (16) | Physical Cadastral Land Parcels. Composite 64-bit BigInt PK (`resolveCompositePlotId`). Stores gross RoR acreage (`total_ror_area`). |
| `landclass` | `landclass` | `landc_id` (BigInt) | None | config (688) | Detailed agricultural land classification catalog. |
| `landtype` | `landtype` | `landt_id` (BigInt) | None | config (16) | High-level statutory land categories (Agricultural, Homestead, Forest, Water Body). |
| `mine` | `mine` | `mine_cd` (VarChar) | `area_cd` $\to$ `master.area(area_cd)` | config (199) | Colliery mining units. Links to adjacent colliery verifications via `trg_sync_mine_adjacency`. |
| `mouza` | `mouza` | `mouza_lgd` (BigInt) | None | config (9,732) | Revenue villages (Mouzas) with JL numbers and Census LGD codes. |
| `mutation` | `mutation` | `mutation_id` (UUID) | `ecl_owner_id` $\to$ `master.land_owner(owner_id)`<br>`proposal_id` $\to$ `acquisition.acq_proposal(proposal_id)` | empty (0) | Revenue mutation records tracking legal property transfer in State land registers to ECL. |
| `mutation_share` | `mutation_share` | `mutation_share_id` (UUID) | `share_id` $\to$ `master.khatian_share(share_id)`<br>`mutation_id` $\to$ `master.mutation(mutation_id)`<br>`original_owner_id` $\to$ `master.land_owner(owner_id)` | empty (0) | Specific plot share slices being mutated to ECL ownership. |
| `owner_type` | `owner_type` | `owner_type_id` (BigInt) | None | config (9) | Landowner categories (Individual, Joint, Trust, Government, Forest). |
| `plot_gis_mapping` | `plot_gis_mapping` | `mapping_id` (BigInt) | `gis_plot_id` $\to$ `master.gis_plot(gis_plot_id)`<br>`plot_id` $\to$ `master.land_plot(plot_id)` | empty (0) | Correlation mapping between legal land plots and GIS spatial layers. |
| `plot_purchase_status` | `plot_purchase_status` | `purchase_status_id` (BigInt) | `gis_plot_id` $\to$ `master.gis_plot(gis_plot_id)`<br>`plot_id` $\to$ `master.land_plot(plot_id)` | empty (0) | Historical company land acquisition status on spatial parcels. |
| `present_land_use` | `present_land_use` | `id` (BigInt) | None | config (16) | Survey land-use classifications (Active Mining, Overburden Dump, Vacant). |
| `proj_aprv` | `ProjAprv` | `aprv_cd` (VarChar) | `proj_cd` $\to$ `master.project(proj_cd)` | config (9) | Corporate Board and Ministry project approvals and sanctioned capital budgets. |
| `proj_aprv_location` | `ProjAprvLocation` | `aprv_location_code` (VarChar) | `aprv_cd` $\to$ `master.proj_aprv(aprv_cd)` | config (48) | Geographic areas and mines covered under a project sanction. |
| `project` | `Project` | `proj_cd` (VarChar) | `tenant_id` $\to$ `master.tenant(tenant_id)`<br>`gis_plot_id` $\to$ `master.gis_plot(gis_plot_id)` | config (5) | Capital mining projects. Defines total sanctioned employment quota (`total_emp_sanctioned`). Acquired via `FOR UPDATE` row-lock during appointment. |
| `project_mine` | `project_mine` | `proj_cd`, `mine_cd` | `mine_cd` $\to$ `master.mine(mine_cd)`<br>`proj_cd` $\to$ `master.project(proj_cd)` | config (9) | Junction mapping collieries belonging to a capital mining project. |
| `ps` | `ps` | `ps_lgd` (BigInt) | None | config (161) | Police Station jurisdictions (LGD coded). |
| `satellite_freeze` | `satellite_freeze` | `freeze_id` (UUID) | None | empty (0) | Baseline satellite imagery metadata captured at Section 9/19 notification date (BR-17). Used for anti-fraud structure freeze-diff. |
| `sor_rate` | `sor_rate` | `rate_id` (BigInt) | `asset_type_id` $\to$ `master.asset_type(asset_type_id)` | empty (0) | Public Works Department (PWD) Schedule of Rates for structural asset valuation. |
| `state` | `state` | `state_lgd` (BigInt) | None | config (3) | Indian States (West Bengal, Jharkhand, etc.). |
| `tenant` | `Tenant` | `tenant_id` (VarChar) | None | config (2) | Multi-tenant corporate subsidiaries (Eastern Coalfields Limited - ECL, etc.). |
| `village` | `village` | `village_lgd` (BigInt) | None | config (15) | Census habitations within revenue villages. |

#### Views in `master`
- `mine_master` [VIEW]: Unified projection of colliery mines with parent Area and State metadata.
- `project_quota_status` [VIEW]: Dynamically computes remaining project employment quota ($Q_{\text{rem}} = Q_{\text{sanctioned}} - \sum \text{JOB\_CONSUMED}$) without relying on stale stored counters.

---

### 2.9 Schema: `paf` (Project Affected Families Census)
**Domain Boundary**: Socio-economic baseline census (M6). Governs identification of displaced vs. affected families, household structures, homestead assets, and digital PAF identity cards.

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `import_quarantine` | `import_quarantine` | `quarantine_id` (UUID) | `proposal_id` $\to$ `acquisition.acq_proposal(proposal_id)` | empty (0) | Quarantine log for malformed agency bulk census import batches (DEC-51). Captures validation error codes and raw payloads. |
| `paf_asset` | `paf_asset` | `asset_id` (UUID) | `paf_id` $\to$ `paf.paf_family(paf_id)`<br>`superseded_by` $\to$ `paf.paf_asset(asset_id)` | business (16) | Physical assets (residential dwellings, cattle sheds, wells, trees) owned by the PAF family. Determines displaced status (BR-46). |
| `paf_card` | `paf_card` | `card_id` (UUID) | `paf_id` $\to$ `paf.paf_family(paf_id)`<br>`superseded_by` $\to$ `paf.paf_card(card_id)` | business (7) | Digital PAF entitlement cards with Verhoeff-checked card numbers and QR codes. |
| `paf_family` | `paf_family` | `paf_id` (VarChar) | `owner_id` $\to$ `master.land_owner(owner_id)`<br>`proj_cd` $\to$ `master.project(proj_cd)`<br>`proposal_id` $\to$ `acquisition.acq_proposal(proposal_id)`<br>`superseded_by` $\to$ `paf.paf_family(paf_id)`<br>`supersedes_id` $\to$ `paf.paf_family(paf_id)` | business (9) | Core family census record. Card-sample format: `XXXX-AAAA-XXXX-XXXX` (DEC-13). Tracks family head, caste, BPL status, and census lock status (`LOCKED`). |
| `paf_family_member` | `paf_family_member` | `member_id` (UUID) | `owner_id` $\to$ `master.land_owner(owner_id)`<br>`paf_id` $\to$ `paf.paf_family(paf_id)` | business (19) | Individual family members, age, relationship to head, marital status, and independent dependency duration. |

#### Views in `paf`
- `asset` [VIEW]: Compatibility read-only view projecting active `paf_asset` rows where `superseded_by IS NULL`.
- `family` [VIEW]: Compatibility read-only view projecting active `paf_family` census records.

---

### 2.10 Schema: `payroll` (Land Compensation Payroll)
**Domain Boundary**: Monetary compensation awarding (M4). Pre-disbursement valuation calculation, 4-signature anti-duplication certification ceremonies, and statutory award number allocation.

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `compensation_payroll` | `compensation_payroll` | `id` (Text) | `acq_mode_id` $\to$ `master.acqu_mode(acq_mode_id)`<br>`proposal_id` $\to$ `acquisition.acq_proposal(proposal_id)`<br>`proj_cd` $\to$ `master.project(proj_cd)` | business (4) | Payroll batch header. Standardized 8 canonical states (`Drafting` $\to$ `AwardPublished`). Tracks total award valuation (`total_award_amount`), award number (`award_no`), and gazette publication dates. |
| `compensation_payroll_line` | `compensation_payroll_line` | `id` (Text) | `claim_id` $\to$ `claims.form_i_claim(id)`<br>`payroll_id` $\to$ `payroll.compensation_payroll(id)` | business (4) | Individual payee valuation calculation lines. Breakdown: land value, asset value, 100% solatium, 12% escalation, total award, and `monetary_in_lieu` flag (BR-2). |

#### Views in `payroll`
- `compensation` [VIEW]: Compatibility read-only view projecting active compensation payroll batches.

---

### 2.11 Schema: `possession` (Physical Land Possession)
**Domain Boundary**: Physical boundary demarcation and site handover (M5). Governs Total Station and web-first survey inspections, GPS boundary ray-casting, PAF census structure demolition verification, and Form-IV handover certificates.

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `mobile_device` | `mobile_device` | `device_id` (UUID) | None | empty (0) | Field surveyor device registry with Ed25519 public keys for offline signature verification (DEC-19). |
| `record` | `record` | `possession_id` (Text) | `proposal_id` $\to$ `acquisition.acq_proposal(proposal_id)`<br>`superseded_by` $\to$ `possession.record(possession_id)` | business (2) | GPS-tagged physical possession evidence. Lifecycle: `AWAITING_DISPATCH` $\to$ `SIGNED_LOCKED`. Becomes immutable once locked. Populates `poss_status = 'TAKEN'` via trigger. |
| `sync_outbox` | `sync_outbox` | `sync_id` (UUID) | `device_id` $\to$ `possession.mobile_device(device_id)` | empty (0) | Server-side offline synchronization queue for forward-compatible mobile captures. |

---

### 2.12 Schema: `public` (Users, RBAC, Document Engine, & Workflow Spine)
**Domain Boundary**: Enterprise platform infrastructure. Governs enterprise employee identity, canonical RBAC (roles, permissions, organizational scopes), Document Engine templates and signatures, and the centralized Workflow Spine runtime.

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `_prisma_migrations` | `NO-MODEL` | `id` (VarChar) | None | business (61) | PostgreSQL migration tracking table managed by the migration pipeline. |
| `auth_reset_token` | `auth_reset_token` | `token_hash` (VarChar) | `user_id` $\to$ `public.user(user_id)` | business (1) | Secure one-time password reset tokens (SHA-256 hashed). |
| `auth_session` | `auth_session` | `auth_session_id` (UUID) | `user_id` $\to$ `public.user(user_id)` | business (554) | Enterprise staff active browser sessions. Cookie: `coalrr_session`. |
| `background_job` | `background_job` | `id` (UUID) | None | empty (0) | Internal database table for scheduled tasks and BullMQ queue coordination. |
| `bank_account` | `bank_account` | `account_id` (UUID) | None | business (1) | Encrypted banking profile records for enterprise vendors and employees. |
| `captcha_challenge` | `captcha_challenge` | `id` (UUID) | None | config (1) | Dynamic mathematical captcha challenges for public portal rate limiting. |
| `captcha_config` | `captcha_config` | `id` (UUID) | None | config (1) | Configuration thresholds and rate limits for captcha protection. |
| `checklist_entity_context` | `checklist_entity_context` | `id` (UUID) | None | business (5) | Dynamic runtime context payload cache for evaluating checklist AST rules. |
| `checklist_submission` | `checklist_submission` | `checklist_submission_id` (UUID) | `chk_id` $\to$ `master.checklist_requirement_rule(chk_id)` | business (182) | Compliance verification submissions. Stores document file attachments, verification states (`PASSED`, `REJECTED`, `WAIVED`), and remarks. |
| `deadline_tracker` | `deadline_tracker` | `id` (UUID) | None | empty (0) | Statutory deadline monitoring (e.g. 21-day notice, 30-day inquiry periods). |
| `document` | `document` | `id` (UUID) | None | empty (0) | Legacy document metadata table (retained for backward compatibility). |
| `document_instance` | `document_instance` | `document_instance_id` (UUID) | `pdf_file_id` $\to$ `public.file_record(file_id)`<br>`template_code` $\to$ `public.document_template(template_code)` | business (37) | Compiled document instances (Form-II, Form-VII, Form-XVI, etc.). Stores structured form fields (`form_data_json`), signatures, and primary PDF viewing file. |
| `document_template` | `document_template` | `id` (UUID) | None | config (33) | Canonical Document Engine templates. Defines layout, engine type (`DOCX_HTML`), and versioning. |
| `document_template_field` | `document_template_field` | `id` (UUID) | `template_code` $\to$ `public.document_template(template_code)` | config (25) | Dynamic input form field definitions for template generation ceremonies. |
| `document_template_signature` | `document_template_signature` | `id` (UUID) | `template_code` $\to$ `public.document_template(template_code)` | config (134) | Configures multi-party digital signature slots per workflow state and canonical role. |
| `entity_flag` | `entity_flag` | `id` (UUID) | None | business (242) | Polymorphic system flags (e.g. `CROSS_COLLIERY`, `TITLE_DISPUTE`, `TRIBUNAL_FREEZE`). |
| `event_registry` | `event_registry` | `id` (UUID) | None | business (10) | Catalog of system domain event codes emitted to EventBus. |
| `file_attachment` | `file_attachment` | `file_attachment_id` (UUID) | `file_id` $\to$ `public.file_record(file_id)` | business (469) | Polymorphic entity-file join table linking physical files to domain objects (`entity_type`, `entity_id`). |
| `file_record` | `file_record` | `file_id` (UUID) | None | business (455) | Central file storage registry. Date-partitioned paths (`uploads/YYYY/MM/DD/...`), MIME validation, and SHA-256 storage hash. |
| `file_version` | `file_version` | `file_version_id` (UUID) | `file_id` $\to$ `public.file_record(file_id)` | business (455) | Historical version tracking for document revisions and sealed dockets. |
| `language` | `language` | `language_id` (BigInt) | None | config (4) | Multi-language localization master (English, Hindi, Bengali, Santali). |
| `manual_milestone` | `manual_milestone` | `id` (UUID) | None | business (2) | Recorded offline statutory milestones (CMD Sanction, Board Resolution, Gazette). Captured by L&RE officers per DEC-56. |
| `milestone_definition` | `milestone_definition` | `id` (UUID) | `module_code` $\to$ `master.app_modules(module_code)` | config (62) | Definitions of required statutory evidentiary milestones partitioned by acquisition mode. |
| `milestone_dependency` | `milestone_dependency` | `id` (UUID) | `milestone_id` $\to$ `public.milestone_definition(id)`<br>`required_milestone_id` $\to$ `public.milestone_definition(id)` | business (46) | Directed Acyclic Graph (DAG) dependencies gating milestone achievement. |
| `model_has_permission` | `model_has_permission` | `permission_id`, `model_type`, `model_id` | `permission_id` $\to$ `public.permission(permission_id)` | empty (0) | Direct permission assignments to entities (reserved for fine-grained ACLs). |
| `model_has_role` | `model_has_role` | `role_id`, `model_type`, `model_id` | `role_id` $\to$ `public.role.role_id` | config (32) | Role assignments to enterprise staff users (`model_type = 'User'`). |
| `notification_log` | `notification_log` | `id` (UUID) | None | business (2,340) | Audit log of dispatched SMS, Email, and in-app notifications. |
| `notification_preference` | `notification_preference` | `id` (UUID) | None | business (1) | User notification channel preferences. |
| `notification_rule` | `notification_rule` | `id` (UUID) | `event_id` $\to$ `public.event_registry(id)`<br>`template_id` $\to$ `public.notification_template(id)` | config (9) | Event-driven notification dispatch triggers. |
| `notification_template` | `notification_template` | `id` (UUID) | None | config (6) | Message templates with variable interpolation placeholders. |
| `otp_session` | `otp_session` | `id` (UUID) | `user_id` $\to$ `public.user(user_id)` | business (636) | Enterprise 2FA OTP verification session tracking. |
| `outbox_events` | `outbox_events` | `id` (UUID) | None | business (3,841) | Transactional Outbox pattern table. Asynchronously drained by SSE `/api/workflow/realtime/stream` for instant UI synchronization. |
| `permission` | `permission` | `permission_id` (BigInt) | None | config (304) | Granular system permissions (`proposal.view`, `payroll.forward`, `employment.appoint`, etc.). |
| `process` | `process` | `id` (UUID) | `claimed_by` $\to$ `public.user(user_id)` | business (55) | Central Workflow Spine runtime instance (DEC-40). Singleton row per (`entity_type`, `entity_id`, `flow_code`). Tracks active state and working desk claim (`claimed_by`). |
| `role` | `role` | `role_id` (BigInt) | None | config (20) | Canonical RBAC roles (Surveyor, AreaLandOfficer, GeneralManager, Super Administrator). |
| `role_has_permission` | `role_has_permission` | `role_id`, `permission_id` | `permission_id` $\to$ `public.permission(permission_id)`<br>`role_id` $\to$ `public.role.role_id` | config (1,355) | Authoritative RBAC grant matrix mapping permissions to roles. |
| `sys_config` | `sys_config` | `id` (UUID) | None | config (4) | System-wide runtime parameters and operational feature switches. |
| `timeline_event` | `timeline_event` | `id` (UUID) | None | business (4) | Visual timeline events displayed in project tracking dashboards. |
| `translation` | `translation` | `translation_id` (BigInt) | `language_id` $\to$ `public.language(language_id)` | config (4,477) | Internationalization (i18n) translation dictionary. |
| `user` | `user` | `user_id` (BigInt) | `tenant_id` $\to$ `master.tenant(tenant_id)` | business (31) | Internal enterprise colliery staff users. Identified by username, employee ID, and encrypted password. |
| `user_org_scope` | `user_org_scope` | `id` (UUID) | `area_cd` $\to$ `master.area(area_cd)`<br>`mine_cd` $\to$ `master.mine(mine_cd)`<br>`user_id` $\to$ `public.user(user_id)` | business (44) | Multi-tier organizational scope assignments (`HQ`, `AREA`, `UNIT`). Evaluated dynamically via `UserScopeService` (BR-23). |
| `workflow_action` | `workflow_action` | `id` (UUID) | `actor_id` $\to$ `public.user(user_id)`<br>`in_reply_to` $\to$ `public.workflow_action(id)`<br>`process_id` $\to$ `public.process(id)` | business (7) | Immutable audit log of every workflow state transition. Enforces $\ge 20$ character justification via CHECK constraint (BR-29). |

#### Views in `public`
- `employment_application` [VIEW]: Compatibility read-only view projecting `employment.application`.
- `nominee_pool` [VIEW]: Compatibility read-only view projecting `employment.nominee_pool`.
- `nominee_pool_contribution` [VIEW]: Compatibility read-only view projecting `employment.nominee_pool_contribution`.
- `rnr_asset_payroll` [VIEW]: Compatibility read-only view projecting `rnr.payroll`.

---

### 2.13 Schema: `rnr` (Rehabilitation & Resettlement)
**Domain Boundary**: Statutory R&R entitlements under RFCTLARR Act 2013 Schedule II and CIL R&R Policy 2012 (M7). Governs non-land asset compensation payrolls, displacement grants, and resettlement colony plot allotments.

| Physical Table Name | Prisma Model | Primary Key | Foreign Keys (Mapping) | Rows | Purpose & Key Columns |
|---|---|---|---|---|---|
| `colony` | `colony` | `colony_id` (UUID) | `mouza_lgd` $\to$ `master.mouza(mouza_lgd)`<br>`proj_cd` $\to$ `master.project(proj_cd)` | business (1) | Resettlement colony infrastructure master with geographic location and total platted capacity. |
| `colony_plot` | `colony_plot` | `id` (UUID) | `allotted_paf_id` $\to$ `paf.paf_family(paf_id)` | business (3) | Individual residential plots ($100\text{ m}^2$ rural / $50\text{ m}^2$ urban). Enforces 1-plot-per-displaced-PAF limit (BR-46). |
| `payroll` | `payroll` | `id` (Text) | `acq_mode_id` $\to$ `master.acqu_mode(acq_mode_id)`<br>`proposal_id` $\to$ `acquisition.acq_proposal(proposal_id)` | business (2) | R&R asset payroll batch header. 8 canonical states (`Drafting` $\to$ `RnRAwardApproved`). Project resolved via `proposal_id` (DEC-52). |
| `payroll_family_materialization` | `payroll_family_materialization` | `payroll_id`, `paf_id` | None | business (4) | M:N materialization snapshot recording family composition and asset valuation at payroll creation time. |
| `payroll_line` | `payroll_line` | `id` (Text) | `asset_type_id` $\to$ `master.asset_type(asset_type_id)` | business (8) | Entitlement lines for structural assets and statutory grants (Shifting ₹50k, Subsistence ₹36k, Cattle Shed ₹25k, Vulnerability ₹50k). Banker's rounding (`HALF_EVEN`). |
| `plot_allotment` | `plot_allotment` | `allotment_id` (UUID) | `paf_id` $\to$ `paf.paf_family(paf_id)` | business (3) | Formal statutory colony plot allotment order issued to a displaced family head. |
| `vulnerability_rate` | `vulnerability_rate` | `rate_id` (BigInt) | None | config (4) | Statutory grant rate lookup table for vulnerable households (SC/ST/BPL/Disabled). |

---

### 2.14 Cross-Schema Relationship Matrix & Core Junction Entities
The COALRR database operates across schema boundaries via explicit, strictly typed foreign keys. The key relational highways connecting the domains are:

```mermaid
erDiagram
    master_project ||--o{ acquisition_acq_proposal : "has proposals"
    master_project ||--o{ employment_application : "allocates jobs"
    acquisition_acq_proposal ||--o{ acquisition_plot_schedule : "contains plots"
    master_land_plot ||--o{ acquisition_plot_schedule : "scheduled as"
    master_khatian_plot ||--o{ master_khatian_share : "partitioned into"
    master_khatian_share ||--o{ claims_share_register : "materialized into"
    acquisition_plot_schedule ||--o{ claims_share_register : "bounds shares"
    claims_share_register ||--o{ claims_form_i_claim : "claimed by"
    claims_share_register ||--o{ employment_nominee_pool_contribution : "pledged to"
    claims_form_i_claim ||--o{ payroll_compensation_payroll_line : "calculated in"
    acquisition_acq_proposal ||--o{ payroll_compensation_payroll : "awarded in"
    acquisition_acq_proposal ||--o{ possession_record : "demarcated in"
    acquisition_acq_proposal ||--o{ paf_paf_family : "surveys PAFs"
    paf_paf_family ||--o{ rnr_payroll_line : "receives R&R"
    paf_paf_family ||--o{ rnr_colony_plot : "allotted plot"
    payroll_compensation_payroll_line ||--o{ disbursement_order_line : "settled in"
    rnr_payroll_line ||--o{ disbursement_order_line : "settled in"
    disbursement_order ||--o{ disbursement_order_line : "bundles"
    disbursement_order ||--o{ disbursement_form_d_ledger : "sealed in"
    public_process ||--o{ public_workflow_action : "records hops"
```

1. **Cadastral Tenancy Chain**: `master.land_plot` $\to$ `master.khatian_plot` $\to$ `master.khatian_share` $\to$ `claims.share_register`.
2. **Statutory Compensation Chain**: `claims.share_register` $\to$ `claims.form_i_claim` $\to$ `payroll.compensation_payroll_line` $\to$ `disbursement.order_line` $\to$ `disbursement.form_d_ledger`.
3. **Statutory Employment Chain**: `claims.share_register` $\to$ `employment.nominee_pool_contribution` $\to$ `employment.nominee_pool` $\to$ `employment.application` $\to$ `disbursement.entitlement_ledger`.
4. **Physical Demarcation Chain**: `acquisition.plot_schedule` $\to$ `possession.record` $\xrightarrow{\text{trigger}}$ `plot_schedule.poss_status = 'TAKEN'`.
5. **Rehabilitation & Resettlement Chain**: `acquisition.acq_proposal` $\to$ `paf.paf_family` $\to$ `rnr.payroll_line` $\to$ `rnr.colony_plot` $\to$ `disbursement.order_line`.

---

## 3. Universal Status Codes, Enums, & State Machines

Status codes in COALRR are defined in centralized TypeScript registries (`src/core/config/module-codes.config.ts`, `src/core/workflow/config/workflow-states.config.ts`, and `src/core/workflow/spine/flows/`) matching physical database constraints. Hardcoded string literals are strictly banned.

### 3.1 Land Acquisition Lifecycle (`acquisition.acq_proposal` & `public.process`)
Land acquisition proposals execute across three statutory regimes defined in `WORKFLOW_STATES`:

```mermaid
flowchart TD
    Drafting --> UnitSubmitted
    UnitSubmitted --> AreaVetting
    AreaVetting -->|Impacts Adjacent Mine| CrossCollieryVerification
    CrossCollieryVerification -->|Concurrence Granted| AreaVetting
    CrossCollieryVerification -->|Boundary Overlap Flagged| AreaVetting
    AreaVetting --> HqVetting
    HqVetting --> DirectorConsentPending
    DirectorConsentPending --> CmdSanctionPending
    CmdSanctionPending --> AdministrativeApproval
    AdministrativeApproval -->|CBA Regime| GazetteS4Pending
    GazetteS4Pending --> GazetteS4Published
    GazetteS4Published --> Sec7Preparation
    Sec7Preparation --> GazetteS7Pending
    GazetteS7Pending --> GazetteS7Published
    GazetteS7Published --> CensusInProgress
    CensusInProgress --> GazetteS9Pending
    GazetteS9Pending --> GazetteS9Published
    GazetteS9Published --> GazetteS11Pending
    GazetteS11Pending --> GazetteS11Published
    GazetteS11Published --> MutationPending
    MutationPending --> Published
```

#### Canonical States across Modes
- **Common Administrative Staircase**:
  - `Drafting`: Unit surveyor initiates proposal, imports cadastral plot schedule, satisfies BR-9 ($B + C \equiv T$), freezes cost estimates, and signs Form-XVI.
  - `UnitSubmitted`: Formally submitted by Unit Colliery Manager to Area Office.
  - `CrossCollieryVerification`: Secondary verification dispatched by Area Office to adjacent colliery surveyors when adjacent mine boundaries are affected (`cross_colliery_cds.length > 0`, DEC-41).
  - `AreaVetting`: Area Land Officer and Area General Manager verify plot schedules, village boundary alignments, and cross-colliery concurrences.
  - `HqVetting`: Corporate Headquarters L&RE Department officers conduct financial and legal scrutiny.
  - `DirectorConsentPending`: Offline milestone consent verified for Director Technical and Director Finance.
  - `CmdSanctionPending`: Offline executive sanction verified for Chairman & Managing Director. Automatic dossier seal triggers on entry (BR-21).
  - `AdministrativeApproval`: Formal apex administrative sanction order recorded.
- **CBA Act 1957 Statutory Gazette Staircase (`LAND_SCHEDULE_CBA`)**:
  - `GazetteS4Pending` $\to$ `GazetteS4Published`: Statutory Section 4 Notification (intention to acquire / prospecting rights).
  - `Sec7Preparation` $\to$ `GazetteS7Pending` $\to$ `GazetteS7Published`: Section 7 Notification (intention to acquire land and coal rights).
  - `CensusInProgress`: Section 7 publication unblocks PAF socio-economic census surveys.
  - `GazetteS9Pending` $\to$ `GazetteS9Published`: Section 9 Declaration (vesting of land in Central Government).
  - `GazetteS11Pending` $\to$ `GazetteS11Published`: Section 11 Notification (vesting of rights from Government to Government Company [ECL]).
  - `MutationPending` $\to$ `Published`: Formal State revenue mutation complete. Terminal publication triggers automatic plot release to Module 3 (DEC-50).
- **Direct Purchase Commercial Staircase (`LAND_SCHEDULE_DP`)**:
  - `DocketIssued` $\to$ `NegotiationInProgress` $\to$ `RateFinalized`: Area Purchase Committee (APC) title scrutiny, landowner rate negotiation, and agreement.
  - `DeedExecutionPending` $\to$ `DeedExecuted`: Execution of registered sale deed at District Sub-Registrar Office.
  - `CompensationPending` $\to$ `MutationPending` $\to$ `Published`: Direct Purchase claim-first compensation release and revenue record mutation.
- **RFCTLARR Act 2013 Statutory Staircase (`LAND_SCHEDULE_RFCTLARR`)**:
  - `StateLaApplicationPending` $\to$ `CostDepositPending`: Formal requisition submitted to State District Collector; estimated compensation deposited.
  - `Sec19Pending` $\to$ `Sec19Published`: Statutory Section 19 Declaration (Declaration of Acquisition under RFCTLARR).
  - `MutationPending` $\to$ `Published`: Formal revenue handover and record mutation.

---

### 3.2 Form-I Claims & Share Register (`claims.form_i_claim` & `claims.share_register`)
Governed by `claims.flow.ts` and `claims.share_register` constraints:

```mermaid
flowchart LR
    Draft --> CitizenSubmitted
    CitizenSubmitted --> TallyMatched
    CitizenSubmitted --> Disputed
    TallyMatched --> TitleScrutinyPending
    TitleScrutinyPending --> InquiryNoticeServed
    InquiryNoticeServed --> InquiryCompleted
    InquiryCompleted --> ApprovedForCompensation
    InquiryCompleted --> Disputed
```

- **`claims.form_i_claim.state`**:
  - `Draft`: Intake initiated on public portal by citizen.
  - `CitizenSubmitted`: Application signed with mobile OTP and submitted to colliery registry.
  - `TallyMatched`: Application matches RoR khatian and plot slices with score $1.0000$ (`ClaimTallyService`, BR-31).
  - `TitleScrutinyPending`: Legal officer examines non-encumbrance certificates and genealogical succession trees.
  - `InquiryNoticeServed`: Form 2 formal hearing notice served to claimant with date and venue.
  - `InquiryCompleted`: Competent Authority completes on-spot hearing, records claimant statements and co-sharer objections.
  - `ApprovedForCompensation`: Terminal approval; admitted into the Compensation Payroll pipeline.
  - `Disputed`: Contested ownership or heirship dispute; referred to District Legal Tribunal (BR-13).
- **`claims.share_register.share_status`**:
  - `DRAFT`: Share slice pre-populated from RoR records.
  - `CONFIRMED`: Verified title matching approved Form-I claim.
  - `PAID`: Compensation disbursement executed via Form-D ledger.
  - `EXHAUSTED_MONETARY`: Citizen accepted monetary compensation; irrevocably burning colliery employment rights under BR-2 XOR.
  - `CANCELLED`: Dropped or superseded share.

---

### 3.3 Land Compensation Payroll (`payroll.compensation_payroll`)
Governed by `payroll.flow.ts` (Statutory CBA) and `payrollDp.flow.ts` (Direct Purchase Expedited, DEC-55):

#### Statutory CBA Lifecycle (`COMPENSATION_PAYROLL`)
1. `Drafting`: Surveyor bundles approved Form-I claims, validates RoR acreage, and computes compensation valuations.
2. `UnitSubmitted`: Four-eyes anti-duplication committee ceremony executed (Colliery Manager, Surveyor, Personnel Officer, Finance Officer) signing statutory anti-duplication certificate (BR-3).
3. `AreaVetting`: Area Finance Manager and Area Land Officer verify payee bank IFSC and PAN hashes.
4. `HqVetting`: Corporate Headquarters Legal and Finance verify overall valuations against sanctioned project estimates.
5. `DirectorConsent`: Offline milestone clearance recorded for Director Finance and Director Technical.
6. `CmdSanction`: Offline executive administrative sanction recorded for Chairman & Managing Director.
7. `AwardPublished`: Terminal milestone. Atomically allocates permanent award number (`allocateAwardNo`) and releases batch to Module 8 banking convergence.
8. `Rejected`: Terminal rejection returned to Unit for valuation revision.

#### Direct Purchase Expedited Lifecycle (`COMPENSATION_PAYROLL_DP`)
1. `Drafting`: Surveyor initiates payroll lines based on agreed private treaty rates.
2. `ApcVetting`: Area Purchase Committee examines title search and encumbrance reports.
3. `SanctionApproved`: Area General Manager sanctions negotiated purchase rates.
4. `PaymentReady`: Terminal milestone. Triggered upon registered sale deed execution (`deed_reg_no IS NOT NULL`), handing off directly to Module 8 disbursement.
5. `Rejected`: Commercial negotiation failure.

---

### 3.4 Physical Land Possession (`possession.record`)
Governed by `possession.flow.ts` and `chk_poss_status` constraint:

```
[AWAITING_DISPATCH] ──(Dispatch Field Team)──> [DISPATCHED]
         │                                          │
         │                                          ▼
         │                                     [CAPTURED]
         │                                          │ (Geotag & Ray-cast Valid)
         │                                          ▼
         │                                 [GEOTAG_VERIFIED]
         │                                          │ (Dual Sign-off: Manager + Collector)
         ▼                                          ▼
    [INCOMPLETE] ◄────────(Standing PAFs)──── [SIGNED_LOCKED] (Immutable)
```

- `AWAITING_DISPATCH`: Proposal published; field team awaiting dispatch authorization via `possession.check_unlock_gate`.
- `DISPATCHED`: Surveyor field team dispatched with Total Station or web inspection coordinate targets.
- `CAPTURED`: GPS trace, pillar marks, boundary photos, and PAF structure status captured.
- `GEOTAG_VERIFIED`: GPS boundary ray-cast verified inside project polygon; satellite freeze-diff verified.
- `SIGNED_LOCKED`: Colliery Manager digitally signs Form-IV and District Collector executes external stamp paper endorsement. Record becomes immutable. Trigger writes `poss_status = 'TAKEN'` on `plot_schedule`.
- `INCOMPLETE`: Standing residential structures detected without vacation (`status = 'STANDING'`). Possession held open.
- `REJECTED`: Geofence validation failed or boundary overlap detected.

---

### 3.5 Project Affected Families Census (`paf.paf_family`)
Governed by `paf.config.ts` and `chk_paf_status`:
- `PAF_INTAKE`: Baseline socio-economic survey initiated with family head.
- `PAF_FIELDSURVEY`: On-ground verification of residential structures, cattle sheds, and trees.
- `PAF_VERIFICATION`: Revenue authorities cross-verify dependency proofs and caste certificates.
- `PAF_LOCKED`: Census locked against `paf.paf_family`. Required prerequisite for R&R payroll generation (BR-18). Once locked, modifications require formal supersession chains (`supersedes_id`).

---

### 3.6 Rehabilitation & Resettlement Payroll (`rnr.payroll`)
Governed by `rnr.flow.ts` and PostgreSQL constraint `chk_rp_state`:
- `Drafting` $\to$ `UnitSubmitted` $\to$ `AreaVetting` $\to$ `HqVetting` $\to$ `DirectorConsent` $\to$ `CmdSanction` $\to$ `RnRAwardApproved` / `Rejected`.
- Mirrors the canonical 7-tier corporate governance hierarchy. Displaced families receive housing packages and shifting grants; non-displaced affected families are restricted strictly to cash rehabilitation assistance (BR-46).

---

### 3.7 Disbursement & Settlement (`disbursement.order`)
Governed by `disbursement.flow.ts` and `chk_do_status`:
- `DRAFT`: Payment order generated per payee PAN, bundling M4 and M7 lines.
- `CONVERGENCE_VERIFIED`: Automated 4-way convergence passed (`disbursement.check_convergence`):
  1. *Pillar 1 (Award)*: Compensation payroll in `AwardPublished` / `PaymentReady`.
  2. *Pillar 2 (Window)*: 21-day public transparency notice window expired without active disputes.
  3. *Pillar 3 (Possession)*: Physical possession locked (`poss_status = 'TAKEN'`) or registered sale deed executed.
  4. *Pillar 4 (Encumbrance)*: Zero active grievances and zero tribunal holds.
- `FINANCE_APPROVED`: Area Finance Manager provides four-eyes authorization (BR-12).
- `EXECUTED`: Banking payment processed (RTGS/NEFT). Appends permanent entry to `form_d_ledger` and triggers BR-2 XOR quota burn if monetary compensation was selected.
- `RECONCILED`: Bank bank-statement acknowledgment UTR confirmed. Terminal accounting closure.
- `FAILED_EXECUTION`: Bank transmission rejected; returned for account rectification.

---

### 3.8 Nominee Pooling & Colliery Employment (`employment.nominee_pool` & `employment.application`)
Governed by `employment.flow.ts` and PostgreSQL check constraints:

#### Nominee Pool States (`employment.nominee_pool.status`)
- `FORMING`: Small landowners pledge land shares. Pooled acreage $< 2.0000$ acres.
- `THRESHOLD_MET`: Active pledged acreage reaches or exceeds exactly $2.0000$ acres (BR-10). Unlocks application submission button.
- `CONSUMED`: Application appointed; pooled acreage permanently retired under `disbursement.entitlement_ledger`. Irreversible terminal state.
- `CANCELLED`: Pool dissolved prior to application submission.

#### Employment Application States (`employment.application.state`)
- `POOLING`: Linked to active nominee pool.
- `THRESHOLD_MET`: Minimum acreage verified.
- `FORM_V_SUBMITTED`: Formal statutory Form-V application submitted with nominee educational and relationship proofs.
- `UNIT_VERIFICATION`: Colliery Manager and Unit Personnel Officer verify original land records.
- `AREA_VERIFICATION`: Area Personnel Manager and Area Medical Officer verify age, physical fitness, and genealogical trees.
- `HQ_SCREENING`: Corporate Headquarters L&RE Department officers verify CIL policy compliance.
- `WEBSITE_PUBLICATION`: Nominee details published on corporate portal for statutory 21-day notice window (BR-8).
- `APPOINTED`: Atomic appointment ceremony executed via `employment.appoint_nominee` under project row-lock. Job serial number (`JOB/...`) locked.
- `REJECTED`: Application rejected for statutory non-compliance.

---

## 4. Active PostgreSQL Functions, Stored Procedures, & Triggers

This section provides the exhaustive catalog of active procedural SQL routines running inside the database catalog.

---

### 4.1 Employment & Quota Allocation Engine

#### `employment.appoint_nominee()`
- **Schema & Signature**: `employment.appoint_nominee(p_application_id UUID, p_actor VARCHAR, p_post_title VARCHAR, p_unit_cd VARCHAR, p_joining_date DATE)`
- **Return Type**: `TABLE(success BOOLEAN, out_serial_code VARCHAR, error_code TEXT, error_message TEXT)`
- **Business Invariant Enforced**: BR-1 (One Job per PAN), BR-7 (Atomic Row-Locking Quota Allocation), BR-11 (Female Counselling Gate).
- **Execution Logic**:
  1. Validates application exists and is in `WEBSITE_PUBLICATION` state.
  2. Asserts statutory 21-day publication notice freeze is expired on `disbursement.workflow_freeze`.
  3. Enforces Gate 5: If nominee is female (`nominee_gender = 'F'`), verifies `female_counselling_data IS NOT NULL` (Form-XXIII).
  4. Enforces Gate 6: Verifies nominee PAN has zero `JOB_CONSUMED` records across all projects in `disbursement.entitlement_ledger`.
  5. Enforces Gate 1 & 2: Verifies linked nominee pool is `THRESHOLD_MET` with zero `REVOKED` contributions.
  6. **Row-Level Serialization**: Executes `SELECT total_emp_sanctioned FROM master.project WHERE proj_cd = v_app.project_id FOR UPDATE`.
  7. Derives remaining quota: $Q_{\text{rem}} = Q_{\text{sanctioned}} - \text{COUNT}(\text{JOB\_CONSUMED})$. Rejects if $Q_{\text{rem}} < 1$.
  8. Enforces Gate 8: Verifies Patta land plots carry `poss_status = 'TAKEN'` in `acquisition.plot_schedule`.
  9. Calls `employment.allocate_job_serial(proj_cd)` to mint next sequential number.
  10. Inserts `AREA_CONSUMED` and `JOB_CONSUMED` rows into `disbursement.entitlement_ledger`.
  11. Updates nominee pool and contributions to `CONSUMED`.
  12. Updates application state to `APPOINTED`, stamping permanent serial code and appointment JSON metadata.

#### `employment.allocate_job_serial()`
- **Schema & Signature**: `employment.allocate_job_serial(p_proj_cd VARCHAR(30))`
- **Return Type**: `TABLE(serial_no INT, serial_code VARCHAR(40))`
- **Business Invariant**: Thread-safe atomic serial generation.
- **Logic**: Performs an atomic UPSERT on `employment.job_serial_sequence` keyed by `project_id`, incrementing `last_serial` by 1 and returning formatted string `JOB/<proj_cd>/<LPAD(seq, 4, '0')>`.

#### `employment.allocate_application_code()`
- **Schema & Signature**: `employment.allocate_application_code(p_proj_cd VARCHAR(30))`
- **Return Type**: `VARCHAR`
- **Logic**: Atomic UPSERT on `employment.application_sequence`, returning `EMP/<proj_cd>/<LPAD(seq, 4, '0')>`.

---

### 4.2 Anti-Double Pooling & XOR Guards

#### `employment.fn_check_nominee_share_unique()`
- **Trigger**: `trg_chk_nominee_pool_share_unique` BEFORE INSERT OR UPDATE OF `share_reg_id`, `share_acres`, `status` ON `employment.nominee_pool_contribution`.
- **Business Invariant**: BR-2 (XOR Burn Protection), Anti-Double Pooling, Area Bounding.
- **Step-by-Step Logic**:
  1. Skips check if contribution `status = 'REVOKED'`.
  2. **Anti-Double Pooling Check**: Inspects `employment.nominee_pool_contribution` for existing non-revoked rows with the same `share_reg_id`. If found, raises exception: `STATUTORY_VIOLATION: Share % is already pledged to another active or consumed nominee pool`.
  3. **BR-2 XOR Monetary Check**: Inspects `claims.share_register(share_reg_id)`. If status is `EXHAUSTED_MONETARY` or `CANCELLED`, raises exception.
  4. Inspects `disbursement.entitlement_ledger` for `delta_type = 'AREA_EXHAUSTED_MONETARY'` for this share. If found, aborts transaction.
  5. **Over-Allocation Ceiling**: Cross-references `master.khatian_share.share_acres`. If contributed `share_acres > legal_share_acres + 0.0001`, raises statutory over-allocation exception.

#### `employment.fn_update_pool_progress()`
- **Trigger**: `trg_pool_progress` AFTER INSERT OR UPDATE OR DELETE ON `employment.nominee_pool_contribution`.
- **Business Invariant**: BR-10 Nominee Pool Threshold ($\ge 2.0000$ Acres).
- **Step-by-Step Logic**:
  1. Recalculates $A_{\text{pooled}} = \sum \text{share\_acres}$ for all `ACTIVE` contributions in the pool.
  2. Updates `employment.nominee_pool`:
     - Sets `pooled_acreage = v_total`.
     - Sets `threshold_met = (v_total >= 2.0000)`.
     - Sets `status = 'THRESHOLD_MET'` if $A_{\text{pooled}} \ge 2.0000$ and not already `CONSUMED`.
     - Sets `apply_button_unlocked = (v_total >= 2.0000)`.
  3. Permanently skips mutation if pool is already `CONSUMED`.

---

### 4.3 Cadastral Area Over-Allocation Guards

#### `master.chk_khatian_plot_total_area_limit()`
- **Trigger**: `trg_khatian_plot_total_area_limit` BEFORE INSERT OR UPDATE OF `plot_id`, `plot_share_acres` ON `master.khatian_plot`.
- **Business Invariant**: BR-30 / BR-52 (Cadastral Gross Area Ceiling).
- **Logic**: Queries gross plot area $T$ from `master.land_plot(total_ror_area)`. Sums existing `plot_share_acres` across all khatians claiming this plot. If $\sum \text{Allocated Acres} + \text{NEW.plot\_share\_acres} > T + 0.0001$, aborts with `Statutory Invariant Violation: Total khatian plot allocations exceed plot gross RoR area`.

#### `master.chk_khatian_share_aggregate_limit()`
- **Trigger**: `trg_khatian_share_aggregate_limit` BEFORE INSERT OR UPDATE OF `share_acres`, `status`, `khatian_plot_id` ON `master.khatian_share`.
- **Business Invariant**: RoR Co-Owner Mathematical Closure Invariant (BR-30).
- **Logic**: Queries plot extent area $S$ from `master.khatian_plot(plot_share_acres)`. Sums all co-owner shares for that khatian plot where `status = 'ACTIVE'`. If $\sum \text{Shares} + \text{NEW.share\_acres} > S + 0.0001$, raises exception.

#### `acquisition.chk_plot_schedule_land_type_area_limit()`
- **Trigger**: `trg_plot_schedule_land_type_area_limit` BEFORE INSERT OR UPDATE OF `schedule_id`, `area_to_acquire` ON `acquisition.plot_schedule_land_type`.
- **Business Invariant**: BR-9 (Land-Type Classification Bounding).
- **Logic**: Queries parent parcel's `to_be_acquired_area` from `acquisition.plot_schedule`. Sums all soil-type breakdown areas. If cumulative breakdown area exceeds parent acquired area ($> A + 0.0001$), transaction aborts.

#### `claims.chk_share_register_plot_area_limit()`
- **Trigger**: `trg_share_register_plot_area_limit` BEFORE INSERT OR UPDATE OF `schedule_id`, `share_id`, `share_status` ON `claims.share_register`.
- **Business Invariant**: Cumulative Claim Allocation Limit.
- **Logic**: Verifies that the sum of all legal khatian shares claimed in `claims.share_register` for a proposal parcel does not exceed the schedule's `to_be_acquired_area`.

---

### 4.4 Ledger Integrity & Cryptographic Hash Chaining

#### `disbursement.compute_ledger_hash()`
- **Trigger**: `trg_ledger_hash` BEFORE INSERT ON `disbursement.form_d_ledger`.
- **Business Invariant**: BR-6 (Immutable Append-Only Tamper-Evident Ledger).
- **Step-by-Step Logic**:
  1. Serializes concurrent inserts for the same proposal using an advisory transaction lock: `PERFORM pg_advisory_xact_lock(hashtextextended(COALESCE(NEW.proposal_id::text, 'GENESIS'), 0))`.
  2. Queries the immediate prior row hash ($H_{\text{prev}}$) for this proposal ordered by `entry_ts DESC, id DESC`. If no prior row exists, defaults to `'GENESIS'`.
  3. Computes the SHA-256 cryptographic digest across row attributes:
     $$\text{row\_hash} = \text{SHA256}(\text{id} \parallel \text{order\_id} \parallel \text{proposal\_id} \parallel \text{payee\_type} \parallel \text{payee\_pan\_hash} \parallel \text{amount\_land} \parallel \text{amount\_rnr} \parallel \text{rtgs\_urn} \parallel H_{\text{prev}})$$
  4. Stores `NEW.previous_hash := v_prev_hash` and `NEW.row_hash := computed_hash`.

#### `disbursement.append_ledger_entry()`
- **Signature**: `disbursement.append_ledger_entry(p_order_id UUID, p_payroll_line_id TEXT, p_idempotency_key TEXT, ...)`
- **Return Type**: `TABLE(success BOOLEAN, entry_id TEXT, already_paid BOOLEAN)`
- **Logic**: Validates order existence, checks for prior payment by checking `idempotency_key` (fail-safe idempotent no-op returning `already_paid = TRUE`), acquires proposal advisory lock, and inserts sealed row into `form_d_ledger`.

#### `disbursement.append_ledger_reversal()`
- **Signature**: `disbursement.append_ledger_reversal(p_entry_id TEXT, p_reversal_reason TEXT, p_entry_by VARCHAR)`
- **Return Type**: `TABLE(success BOOLEAN, entry_id TEXT, already_reversed BOOLEAN)`
- **Logic**: Conforms to BR-6 (zero UPDATE/DELETE). Reads original entry under `FOR SHARE` lock. Derives reversal idempotency key: `'REV:' || p_entry_id || ':' || SHA256(reason)`. Inserts reversal row with exact negated financial values (`-abs(amount_land)`, `-abs(amount_rnr)`) and status `'reversed'`.

#### `disbursement.validate_order_line_source()`
- **Trigger**: `trg_validate_order_line_source` BEFORE INSERT OR UPDATE OF `source_module`, `payroll_line_id` ON `disbursement.order_line`.
- **Logic**: Enforces polymorphic integrity. If `source_module = 'payroll.compensation'`, asserts row exists in `payroll.compensation_payroll_line`. If `source_module = 'rnr.payroll'`, asserts row exists in `rnr.payroll_line`.

#### `disbursement.chk_no_duplicate_job()`
- **Trigger**: `trg_no_duplicate_job` BEFORE INSERT ON `disbursement.entitlement_ledger`.
- **Business Invariant**: BR-1 (One Job per PAN Lifetime Limit).
- **Logic**: If `NEW.delta_type = 'JOB_CONSUMED'`, asserts that no row exists in `disbursement.entitlement_ledger` with `payee_pan_hash = NEW.payee_pan_hash` and `delta_type = 'JOB_CONSUMED'`. Aborts with `DUPLICATE_JOB_CONSUMED` on violation.

---

### 4.5 Physical Possession Locking & Notifications

#### `possession.on_possession_locked()`
- **Trigger**: `trg_possession_locked` BEFORE INSERT OR UPDATE ON `possession.record`.
- **Business Invariant**: BR-16 (Form-IV Dual-Signoff Physical Possession Locking) & BR-33 (Single Possession Writer).
- **Step-by-Step Logic**:
  1. Detects state transition into `status = 'SIGNED_LOCKED'`.
  2. Updates `acquisition.plot_schedule` for all parcels in `NEW.schedule_ids`:
     - Sets `poss_status = 'TAKEN'`.
     - Sets `poss_proposal_id = NEW.proposal_id`.
     - Increments `total_poss_area` by acquired acreage.
  3. Sets `NEW.locked_ts := date_part('epoch', now())`.
  4. Emits PostgreSQL notification event: `PERFORM pg_notify('possession_verified', json_build_object(...))`.

#### `possession.check_unlock_gate()`
- **Signature**: `possession.check_unlock_gate(p_proposal_id UUID)`
- **Return Type**: `TABLE(can_dispatch BOOLEAN, acq_mode_id BIGINT, mode_name VARCHAR, award_published BOOLEAN, window_cleared BOOLEAN, active_grievance_count INT, deed_executed BOOLEAN, payment_recorded BOOLEAN, s11_notified BOOLEAN, blockers TEXT[])`
- **Logic**: Mode-aware pre-dispatch validator. For CBA/RFCTLARR, requires award published + 21-day public notice window cleared + zero unresolved grievances. For Direct Purchase, requires registered sale deed executed + zero unresolved grievances.

---

## 5. Catalog of Constraints: Unique Indexes, Partial Indexes, & Check Constraints

The database utilizes declarative PostgreSQL constraints to eliminate race conditions, phantom duplicates, and corrupt financial states.

### 5.1 Anti-Fraud & Identity Protection Constraints

| Constraint / Index Name | Target Table | Type & Expression | Anomaly Prevented |
|---|---|---|---|
| `uq_employment_application_appointed_pan_lifetime` | `employment.application` | Partial Unique: `(nominee_pan_hash) WHERE (state = 'APPOINTED' OR job_serial_no IS NOT NULL)` | Prevents statutory double-employment under BR-1 across all subsidiaries and time. |
| `uq_nominee_pool_proj_pan_active` | `employment.nominee_pool` | Partial Unique: `(proj_cd, nominee_pan_hash) WHERE (status <> 'REVOKED')` | Prevents duplicate active nomination pools for the same citizen in a project. |
| `uq_nominee_pool_contrib_share_active` | `employment.nominee_pool_contribution` | Partial Unique: `(share_reg_id) WHERE (status != 'REVOKED')` | Prevents double-pledging a land share across multiple active nominee pools. |
| `uq_entitlement_ledger_share_burn` | `disbursement.entitlement_ledger` | Partial Unique: `(share_reg_id, delta_type) WHERE (share_reg_id IS NOT NULL AND delta_type IN ('AREA_EXHAUSTED_MONETARY', 'JOB_CONSUMED'))` | Guarantees irrevocable single burn per land share under BR-2 XOR. |
| `uq_formd_once` | `disbursement.form_d_ledger` | Unique: `(idempotency_key) WHERE idempotency_key IS NOT NULL` | Hard database backstop preventing duplicate payment payouts for the same payroll line. |
| `uq_paf_family_proj_pan_active` | `paf.paf_family` | Partial Unique: `(proj_cd, pan_hash) WHERE (superseded_by IS NULL)` | Prevents duplicate active census families for the same PAN within a mining project. |
| `uq_colony_plot_allotment` | `rnr.colony_plot` | Partial Unique: `(allotted_paf_id) WHERE (allotted_paf_id IS NOT NULL)` | Enforces strict 1-plot-per-displaced-PAF limit under CIL R&R Policy (BR-46). |
| `chk_land_owner_pan_hash_format` | `master.land_owner` | CHECK: `pan_hash IS NULL OR btrim(pan_hash) ~ '^[a-fA-F0-9]{64}$'` | Rejects malformed or plaintext PANs, enforcing 64-hex SHA-256 HMAC (BR-14). |
| `chk_land_owner_name_non_empty` | `master.land_owner` | CHECK: `length(btrim(full_name)) > 0` | Rejects blank or whitespace-only landowner names. |
| `chk_workflow_action_justification` | `public.workflow_action` | CHECK: `length(btrim(justification)) >= 20` | Enforces meaningful audit comments ($\ge 20$ trimmed characters) on state hops (BR-29). |

---

### 5.2 Cadastral Deduplication & Area Bounding Constraints

| Constraint / Index Name | Target Table | Type & Expression | Anomaly Prevented |
|---|---|---|---|
| `uq_land_plot_clean` | `master.land_plot` | Partial Unique: `(mouza_lgd, UPPER(TRIM(plot_ty)), UPPER(TRIM(plot_number)), UPPER(TRIM(COALESCE(bata_no, '')))) WHERE (del_ts IS NULL)` | Prevents duplicate parcel creation within the same revenue village. |
| `uq_khatian_mouza_no_type` | `master.khatian` | Unique: `(mouza_lgd, UPPER(TRIM(khatian_no)), khatian_type) WHERE (mouza_lgd IS NOT NULL)` | Prevents duplicate Khatian tenancy numbers within the same Mouza. |
| `uq_plot_schedule_mouza_plot_active` | `acquisition.plot_schedule` | Partial Unique: `(proposal_id, mouza_lgd, UPPER(TRIM(plot_no))) WHERE (del_ts IS NULL AND acq_status NOT IN ('CANCELLED', 'WITHDRAWN', 'CLOSED'))` | Solves the cadastral false collision hazard: allows identical plot numbers across distinct Mouzas while banning duplicates within a Mouza. |
| `uq_plot_schedule_proposal_plot_id` | `acquisition.plot_schedule` | Partial Unique: `(proposal_id, plot_id) WHERE (plot_id IS NOT NULL AND del_ts IS NULL AND acq_status NOT IN ('CANCELLED', 'WITHDRAWN', 'CLOSED', 'DROPPED'))` | Prevents scheduling the same cadastral master parcel twice in one proposal. |
| `chk_plot_schedule_area_capacity` | `acquisition.plot_schedule` | CHECK: `to_be_acquired_area > 0.0000 AND (to_be_acquired_area + previously_purchased_area) <= (total_ror_area + 0.0001)` | Enforces the Golden Capacity Invariant (BR-9): acquired + prior purchases $\le$ gross RoR area. |
| `uq_share_register_active_slice` | `claims.share_register` | Partial Unique: `(proposal_id, plot_id, share_id) WHERE (share_id IS NOT NULL AND share_status <> 'CANCELLED')` | Prevents multiple active share register slices for the same RoR co-owner share. |
| `uq_form_i_claim_active_share_reg` | `claims.form_i_claim` | Partial Unique: `(share_reg_id) WHERE (share_reg_id IS NOT NULL AND state NOT IN ('Rejected', 'Withdrawn', 'CANCELLED'))` | Enforces exactly one active Form-I statutory claim per share register slice. |
| `uq_compensation_payroll_line_share` | `payroll.compensation_payroll_line` | Partial Unique: `(share_reg_id) WHERE (share_reg_id IS NOT NULL)` | Prevents double-claiming: ensures a share register slice is awarded at most once in compensation payroll. |
| `uq_rnr_payroll_line_grant` | `rnr.payroll_line` | Partial Unique: `(payroll_id, paf_id, asset_class) WHERE (line_kind = 'GRANT' AND supersedes_id IS NULL)` | Prevents duplicate statutory R&R allowance grants for the same family in a payroll batch. |

---

### 5.3 Financial Non-Negative & Precision Constraints

| Constraint Name | Target Table | Expression | Anomaly Prevented |
|---|---|---|---|
| `chk_do_amounts_valid` | `disbursement.order` | CHECK: `total_amount >= 0.00 AND COALESCE(amount_land, 0.00) >= 0.00 AND COALESCE(amount_rnr, 0.00) >= 0.00` | Prevents negative payment order amounts. |
| `chk_dol_amount_positive` | `disbursement.order_line` | CHECK: `amount > 0.00` | Rejects zero or negative payment line items. |
| `chk_fic_own_share_non_negative` | `claims.form_i_claim` | CHECK: `own_share_acres IS NULL OR own_share_acres >= 0.0000` | Prevents negative declared claim acreage. |
| `chk_fcp_own_share_positive` | `claims.form_i_claim_plot` | CHECK: `own_share_acres > 0.0000` | Rejects zero or negative parcel claim declarations. |
| `chk_npc_share_acres_positive` | `employment.nominee_pool_contribution` | CHECK: `share_acres > 0.0000` | Rejects zero or negative nominee pool acreage contributions. |
| `chk_nominee_pool_acreage_non_negative`| `employment.nominee_pool` | CHECK: `pooled_acreage >= 0.0000` | Prevents negative pool progress sums. |
| `chk_khatian_total_area_positive` | `master.khatian` | CHECK: `total_area >= 0.0000` | Rejects negative khatian document areas. |
| `chk_land_plot_ror_area_positive` | `master.land_plot` | CHECK: `total_ror_area >= 0.0000` | Rejects negative cadastral parcel gross areas. |

---

## 6. Database Maintenance, Agent Memory, & Migration Protocols

### 6.1 Manual SQL Delivery Workflow (DEC-1 / AGENTS.md)
COALRR prohibits running automatic schema synchronization (`prisma db push` or `prisma migrate dev`) against live development, staging, or production databases.
- **Workflow**:
  1. Author idempotent SQL migration scripts in `db/migrations/M<NN>_<description>.sql` with explicit `BEGIN; ... COMMIT;` blocks, `IF NOT EXISTS` guards, and self-verifying assertion blocks.
  2. Deliver the SQL script for manual review and administrative execution.
  3. After execution, synchronize the ORM catalog:
     ```bash
     npx prisma db pull
     npx prisma generate
     ```
  4. Regenerate agent memory catalog:
     ```bash
     npx tsx scripts/audit/generate-schema-memory.ts
     ```
  5. Run automated verification test suite:
     ```bash
     npx vitest run tests/unit/memory/schema-memory-fresh.test.ts
     ```

---

### 6.2 Agent Memory Catalog Regeneration
The authoritative Single Source of Truth for the live database catalog is maintained in `.agent-memory/schema-map.md`. It is regenerated via `scripts/audit/generate-schema-memory.ts`.

The generation pipeline executes read-only inspection queries against `information_schema` and `pg_catalog`:
1. Extracts snapshot timestamp, PostgreSQL version, and migration history from `_prisma_migrations`.
2. Inspects all 13 schemas, filtering system catalogs (`pg_catalog`, `information_schema`).
3. Computes exact row counts (`SELECT COUNT(*)`) across all 126 base tables and categorizes them (`config`, `business`, `empty`).
4. Catalogs primary keys, foreign keys, stored generated columns, active triggers, unique constraints, and check constraints.
5. Builds the Compact Foreign Key Map (Appendix A) asserting $\text{Column Name}(\text{FK}) \equiv \text{Column Name}(\text{Target PK})$ compliance.
6. Calculates the cryptographic SHA-256 descriptor checksum and writes the HTML comment footer:
   ```html
   <!-- SNAPSHOT_DESCRIPTOR_SHA256: <64-hex-digest> -->
   ```

---

### 6.3 Schema Memory Freshness Verification Test
The automated test suite `tests/unit/memory/schema-memory-fresh.test.ts` executes in CI/CD to prevent silent architectural drift:
- Asserts that `.agent-memory/schema-map.md` exists and matches recorded object counts (126 base tables, 10 views, 109 foreign keys).
- Validates that all 13 schemas are fully represented.
- Re-computes the SHA-256 digest over the markdown document and asserts cryptographic equality with `SNAPSHOT_DESCRIPTOR_SHA256`.
- Asserts that active business rules BR-1 through BR-20 in `.agent-memory/business-rules.md` hold with empirical verification status.
- Asserts that architectural decisions DEC-1 through DEC-6 in `.agent-memory/decisions.md` remain ratified and binding.

---

### 6.4 Emergency Ledger Reversal Protocol
Under statutory accounting rules (BR-6), corrupted or mistaken compensation disbursements cannot be edited or deleted. Reversals must be executed via the stored procedure:
```sql
SELECT * FROM disbursement.append_ledger_reversal(
    p_entry_id := 'ENTRY_UUID_TO_REVERSE',
    p_reversal_reason := 'Audit objection: duplicate land valuation rate applied',
    p_entry_by := 'OFFICER_USER_ID'
);
```
This procedure atomically creates a linked reversal entry with negative financial amounts (`-abs(amount)`), preserves the blockchain-style hash chain, updates `state = 'reversed'`, and unblocks the affected entitlement share without violating accounting immutability.
