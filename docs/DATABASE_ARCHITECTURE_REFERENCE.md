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

### 3.7.1 Nominee Pooling & Colliery Employment Lifecycle (`employment.nominee_pool` & `employment.application`)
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

### 3.8 Exhaustive Table-Wise Status Codes, Constants & Enum Dictionary

This section provides the definitive, table-by-table reference catalog for all status codes, lifecycle states, constants, and enumeration values operating across the 13 PostgreSQL schemas. Every code is backed by physical PostgreSQL CHECK constraints, unique partial indexes, or compile-time TypeScript registries (`src/core/config/module-codes.config.ts`, `src/core/workflow/config/workflow-states.config.ts`, `src/core/workflow/spine/flows/`).

```
                                  TABLE-WISE ENUM & STATUS REGISTRY
  ┌─────────────────────────────────────────────────────────────────────────────────────────────┐
  │  Core Cadastre        Master & Tenancy    Claims & Shares       Finance & Disbursement      │
  │  • acquisition (7)    • master (20)       • claims (5)          • payroll (3)               │
  │  • possession (3)                                               • disbursement (6)          │
  ├─────────────────────────────────────────────────────────────────────────────────────────────┤
  │  PAF & R&R            Employment          Spine & System        Security & Public           │
  │  • paf (5)            • employment (3)    • public (21)         • audit (4)                 │
  │  • rnr (5)                                                      • citizen (3)               │
  │                                                                 • edx (2)                   │
  └─────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

#### 3.8.1 Schema: `acquisition` (Land Acquisition Proposals & Cadastral Schedules)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `acquisition.acq_proposal` | `overall_status` | `DRAFT` | Draft Proposal Intake | Unit Surveyor compiles initial village plot schedule. Acreage bounded by gross RoR ($B + C \equiv T$). | `SUBMITTED`, `CANCELLED` |
| `acquisition.acq_proposal` | `overall_status` | `SUBMITTED` | Submitted to Area | Colliery Manager signs Form-XVI docket and submits to Area Land Office. | `IN_REVIEW`, `DRAFT` |
| `acquisition.acq_proposal` | `overall_status` | `IN_REVIEW` | Area Office Vetting | Area Land Officer scrutinizes land schedules and checks adjacent colliery overlaps. | `VETTED`, `DRAFT`, `REJECTED` |
| `acquisition.acq_proposal` | `overall_status` | `VETTED` | Vetted by Area GM | Area General Manager endorses proposal docket and forwards to Corporate HQ (L&RE). | `SANCTIONED`, `IN_REVIEW` |
| `acquisition.acq_proposal` | `overall_status` | `SANCTIONED` | Administrative Sanction | Recorded via offline Milestone (CMD Sanction / Board Resolution per DEC-56). Triggers docket seal (BR-21). | `PUBLISHED`, `CANCELLED` |
| `acquisition.acq_proposal` | `overall_status` | `PUBLISHED` | Statutorily Published | Terminal notification reached (Gazette S11 / Registered Deed / Sec 19). Automatically releases plots to M3 (DEC-50). | `CLOSED` |
| `acquisition.acq_proposal` | `overall_status` | `CLOSED` | Completed & Mutated | All acquired parcels mutated into ECL khatians in State Revenue records. | None (Terminal) |
| `acquisition.acq_proposal` | `overall_status` | `REJECTED` | Proposal Rejected | Dossier rejected by Area or HQ scrutiny committee due to legal defects. | None (Terminal) |
| `acquisition.acq_proposal` | `overall_status` | `CANCELLED` | Voluntarily Cancelled | Abandoned or rescinded prior to statutory publication. | None (Terminal) |
| `acquisition.acq_proposal` | `proposal_type` | `STANDARD_LAP` | Standard Land Proposal | Routine statutory land acquisition under standard project baseline capital budget. | None (Static Config) |
| `acquisition.acq_proposal` | `proposal_type` | `EXPEDITED_DP` | Fast-Track Purchase | Fast-track direct negotiation under CIL Uniform Direct Purchase Policy. | None (Static Config) |
| `acquisition.acq_proposal` | `proposal_type` | `EMERGENCY_MINING` | Emergency Safety Acquisition | Urgent acquisition triggered by mine subsidence, underground fire, or safety danger zone. | None (Static Config) |
| `acquisition.acq_proposal` | `hq_vetting_mode` | `ONLINE` | Interactive HQ Vetting | Vetting performed directly in software by operating HQ L&RE Officers / GM L&RE. | None (Static Config) |
| `acquisition.acq_proposal` | `hq_vetting_mode` | `OFFLINE` | Offline Apex Sanction | Milestone recorded via manual docket with scanned PDF attachment per DEC-56. | None (Static Config) |
| `acquisition.acq_proposal` | `acq_mode_id` | `1` / `CBA` | Coal Bearing Areas Act | Central statutory acquisition under CBA Act 1957. Multi-stage gazette staircase ($S.4 \to S.7 \to S.9 \to S.11$). | None (Static Config) |
| `acquisition.acq_proposal` | `acq_mode_id` | `2` / `RFCTLARR` | RFCTLARR Act 2013 | State acquisition via District Collector under Right to Fair Compensation Act 2013. Sec 19 award. | None (Static Config) |
| `acquisition.acq_proposal` | `acq_mode_id` | `3` / `GOVT_TRANSFER` | Inter-Government Transfer | Transfer of State/Central Government revenue or khas land to ECL without landholder negotiation. | None (Static Config) |
| `acquisition.acq_proposal` | `acq_mode_id` | `4` / `LEASE_GOVT` | Government Lease | Long-term statutory surface rights lease from State Government. Concluded by registered lease deed. | None (Static Config) |
| `acquisition.acq_proposal` | `acq_mode_id` | `5` / `FOREST_DIVERSION` | Forest Land Diversion | Forest land transfer under Forest Conservation Act 1980. Concluded by Stage-II MoEFCC clearance. | None (Static Config) |
| `acquisition.acq_proposal` | `acq_mode_id` | `6` / `DIRECT_PURCHASE` | Direct Purchase (DP) | Commercial private treaty purchase under CIL Uniform Direct Purchase Policy. Concluded by Registered Deed. | None (Static Config) |
| `acquisition.plot_schedule` | `acq_status` | `PROPOSED` | Proposed for Acquisition | Parcel drafted by Unit Surveyor in village land schedule. | `VERIFIED`, `DROPPED` |
| `acquisition.plot_schedule` | `acq_status` | `VERIFIED` | Area Survey Verified | Cadastral boundaries, khatian links, and total RoR area cross-verified by Area Survey team. | `APPROVED`, `PROPOSED` |
| `acquisition.plot_schedule` | `acq_status` | `APPROVED` | GM Approved | Included in approved proposal docket forwarded to HQ. | `NOTIFIED`, `VERIFIED` |
| `acquisition.plot_schedule` | `acq_status` | `NOTIFIED` | Statutorily Notified | Published in Gazette (CBA S.9/S.11 or RFCTLARR S.19) or execution of Direct Purchase Deed. | `ACQUIRED`, `CLOSED` |
| `acquisition.plot_schedule` | `acq_status` | `PENDING` | Pre-Acquisition Pending | On hold pending title scrutiny, co-owner dispute settlement, or boundary verification. | `PROPOSED`, `DROPPED` |
| `acquisition.plot_schedule` | `acq_status` | `ACQUIRED` | Legally Acquired | Statutory vesting complete. Parcel ownership transferred to ECL. | `CLOSED` |
| `acquisition.plot_schedule` | `acq_status` | `CLOSED` | Formally Closed | Mutated in State revenue records into ECL Khatians. | None (Terminal) |
| `acquisition.plot_schedule` | `acq_status` | `DROPPED` | Dropped from Proposal | Excluded prior to notification due to forest overlap, village habitation, or mineral exhaust. | None (Terminal) |
| `acquisition.plot_schedule` | `acq_status` | `CANCELLED` | Cancelled | Cancelled due to statutory realignment or colliery mine realignment. | None (Terminal) |
| `acquisition.plot_schedule` | `acq_status` | `WITHDRAWN` | De-notified / Rescinded | De-notified post-statutory notification via Gazette rescission order. | None (Terminal) |
| `acquisition.plot_schedule` | `annexure_state` | `A` | Pure Acquisition (Annexure A) | $100\%$ of the gross RoR plot is being acquired in this docket ($B = 0, C = T$). | None (Deterministic Formula) |
| `acquisition.plot_schedule` | `annexure_state` | `B` | Remainder Unacquired (Annexure B) | Residual unacquired acreage retained by landholders ($B = T - C > 0$). | None (Deterministic Formula) |
| `acquisition.plot_schedule` | `annexure_state` | `C` | Acquired Portion (Annexure C) | Partial acquisition slice taken into ECL mining operations ($C = T - B$). | None (Deterministic Formula) |
| `acquisition.plot_schedule` | `poss_status` | `PENDING` | Possession Not Initiated | Legal vesting notified; ground demarcation and physical handover not yet scheduled. | `IN_PROGRESS`, `TAKEN` |
| `acquisition.plot_schedule` | `poss_status` | `IN_PROGRESS` | Field Survey Active | Surveyor dispatched with mobile DGPS; boundary pillars being erected on parcel perimeter. | `TAKEN`, `PENDING` |
| `acquisition.plot_schedule` | `poss_status` | `TAKEN` | Physical Possession Taken | Form-IV Certificate issued and signed. Unlocks Patta employment gate in Module 10 (Gate 8). | None (Terminal) |
| `acquisition.plot_schedule` | `poss_status` | `N/A` | Not Applicable | Sub-surface coal rights only (e.g. CBA Section 7/9 without surface disturbance). | None (Terminal) |
| `acquisition.plot_schedule` | `status` | `AWAITING_DISPATCH` | Demarcation Pending | Initial state of parcel demarcation prior to surveyor dispatch. | `DISPATCHED` |
| `acquisition.plot_schedule` | `status` | `DISPATCHED` | Surveyor Dispatched | Survey team dispatched to field with mobile application and village sheet. | `CAPTURED`, `REJECTED` |
| `acquisition.plot_schedule` | `status` | `CAPTURED` | Coordinates Captured | DGPS boundary polygon coordinates, geofence, and photos captured by mobile device. | `GEOTAG_VERIFIED`, `INCOMPLETE` |
| `acquisition.plot_schedule` | `status` | `GEOTAG_VERIFIED` | Boundary Geofence Verified | Perimeter verified against GIS cadastral map within $\pm 20\text{m}$ survey tolerance. | `SIGNED_LOCKED`, `REJECTED` |
| `acquisition.plot_schedule` | `status` | `SIGNED_LOCKED` | Form-IV Signed & Sealed | Collector/Project Officer signatures sealed; boundary locked against alterations. | None (Terminal) |
| `acquisition.plot_schedule` | `status` | `INCOMPLETE` | Field Survey Incomplete | Field inspection failed due to missing boundary pillars or terrain obstruction. | `DISPATCHED` |
| `acquisition.plot_schedule` | `status` | `REJECTED` | Boundary Rejected | Demarcation rejected due to severe boundary overlap with adjacent unacquired patta land. | `DISPATCHED` |
| `acquisition.plot_schedule` | `plot_ty` | `1` / `LR` | Land Reforms (LR) Survey | Current statutory West Bengal/Jharkhand Land Reforms settlement plot classification. | None (Static Master) |
| `acquisition.plot_schedule` | `plot_ty` | `2` / `RS` | Revisional Survey (RS) | Historical Revisional Settlement survey plot number. | None (Static Master) |
| `acquisition.plot_schedule` | `plot_ty` | `3` / `CS` | Cadastral Survey (CS) | Baseline British-era Cadastral Survey plot number. | None (Static Master) |
| `acquisition.plot_schedule_land_type` | `classification` | `Dhani 1` / `Dhani 2` / `Dhani 3` | Low-Lying Paddy Land | Highly fertile multi-crop agricultural land commanding peak Circle Rate valuation. | None (Static) |
| `acquisition.plot_schedule_land_type` | `classification` | `Baid` / `Kanali` | Mid-Level Terraced Land | Single-crop terraced agricultural land. Standard circle rate schedule applied. | None (Static) |
| `acquisition.plot_schedule_land_type` | `classification` | `Bastu` | Homestead / Settlement | Residential village land with residential plinth rates and structural R&R eligibility. | None (Static) |
| `acquisition.plot_schedule_land_type` | `classification` | `Patit` / `Gora` / `Danga` | Waste / High Upland | Fallow or rocky highland; baseline circle rates apply. | None (Static) |
| `acquisition.plot_schedule_land_type` | `use_purpose` | `MINING_EXCAVATION` | Active Coal Quarry | Designated for open-cast pit excavation and dragline operation. | None (Operational) |
| `acquisition.plot_schedule_land_type` | `use_purpose` | `OVERBURDEN_DUMP` | Waste Dump Area | External waste spoil dump for overburden rock deposition. | None (Operational) |
| `acquisition.plot_schedule_land_type` | `use_purpose` | `SAFETY_ZONE` | Mine Safety Perimeter | Mandatory statutory $500\text{m}$ blast buffer zone; surface structures barred. | None (Operational) |
| `acquisition.plot_schedule_land_type` | `use_purpose` | `INFRASTRUCTURE_ROADS` | Haul Road / Conveyor | Land for pithead haul roads, coal handling plant (CHP), and rail siding. | None (Operational) |
| `acquisition.plot_schedule_land_type` | `use_purpose` | `RESETTLEMENT_COLONY` | R&R Colony Plot | Surface land earmarked for developing alternative rehabilitation colonies (Module 7). | None (Operational) |
| `acquisition.adjacent_mine` | `concurrence_status` | `PENDING` | Concurrence Awaited | Overlap notification dispatched to adjacent colliery manager; concurrence awaited. | `GRANTED`, `FLAGGED` |
| `acquisition.adjacent_mine` | `concurrence_status` | `GRANTED` | No-Objection Granted | Adjacent mine confirms boundary buffer clearance and signs no-objection certificate. | None (Terminal) |
| `acquisition.adjacent_mine` | `concurrence_status` | `FLAGGED` | Boundary Conflict | Adjacent mine flags leasehold overlap or active underground barrier danger. Blocks sanction. | `PENDING` |
| `acquisition.mode_fork_reaction` | `freeze_event` | `S19_NOTIFIED` / `S9_NOTIFIED` / `DEED_EXECUTED` | Statutory Cut-Off Trigger | Event triggering the physical land freeze and locking citizen land use transactions. | None (Static Config) |
| `acquisition.mode_fork_reaction` | `intake_event` | `S19_NOTIFIED` / `S9_NOTIFIED` / `DEED_EXECUTED` | Form-I Intake Unlock | Event triggering public portal Form-I claim intake release in Module 3. | None (Static Config) |
| `acquisition.plot_schedule_history` | `sys_action` | `INSERT` | Parcel Added | Initial schedule record inserted. Captured in immutable audit log. | None (Audit Log) |
| `acquisition.plot_schedule_history` | `sys_action` | `UPDATE` | Parcel Modified | Acreage breakdown or status adjusted. Before/after values captured. | None (Audit Log) |
| `acquisition.plot_schedule_history` | `sys_action` | `DELETE` | Parcel Excluded | Parcel removed from schedule docket with reason code and actor identity. | None (Audit Log) |
| `acquisition.proposal_snapshot` | `snapshot_type` | `PRE_SANCTION` | Baseline Proposal Snapshot | Snapshot serialized prior to GM/CMD administrative sanction review. | None (Immutable) |
| `acquisition.proposal_snapshot` | `snapshot_type` | `POST_SANCTION` | Sanctioned Dossier Snapshot | Snapshot sealed immediately following administrative approval milestone. | None (Immutable) |
| `acquisition.proposal_snapshot` | `snapshot_type` | `BASE_REVISION` | Formal Revision Snapshot | Point-in-time state sealed before executing a formal Annexure A/B/C schedule amendment. | None (Immutable) |
| `acquisition.v_land_purchase_tally_report` | `financial_tally_status` | `UNCLAIMED_OR_PRE_AWARD` | Pre-Award Stage | Share unawarded in compensation payroll docket. | `AWARDED_PENDING_PAYMENT` |
| `acquisition.v_land_purchase_tally_report` | `financial_tally_status` | `AWARDED_PENDING_PAYMENT` | Awarded Pending Payout | Monetary compensation award calculated and sealed; payment order in transit. | `FULLY_DISBURSED` |
| `acquisition.v_land_purchase_tally_report` | `financial_tally_status` | `FULLY_DISBURSED` | Fully Disbursed | Permanent Form-D ledger row minted; payment reconciled in bank account. | None (Terminal) |
| `acquisition.v_land_purchase_tally_report` | `employment_tally_status` | `NO_EMPLOYMENT_CLAIM` | No Employment Claimed | Landowner elected 100% monetary compensation or share is $<2.0000$ acres. | None (Normal) |
| `acquisition.v_land_purchase_tally_report` | `employment_tally_status` | `POOLING` | Land In Nominee Pool | Share actively pledged to an active nominee pool ($<2.0000$ or threshold met). | `CONSUMED` |
| `acquisition.v_land_purchase_tally_report` | `employment_tally_status` | `CONSUMED` | Employment Granted | Nominee appointed; job serial allocated; entitlement burned in ledger. | None (Terminal) |

---

#### 3.8.2 Schema: `master` (Enterprise Hierarchy, Cadastral Tenancy & Checklist Rules)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `master.project` | `status` | `0` | Project Proposed / Draft | Baseline mining project created. Geological boundaries and preliminary block defined. | `1` (Active), `2` |
| `master.project` | `status` | `1` | Active Operations | Sanctioned mining project. Active land acquisition, compensation, and quarry operations unlocked. | `2` (Suspended), `3` |
| `master.project` | `status` | `2` | Temporarily Suspended | Project suspended due to statutory inquiry, environmental stay, or budget review. | `1` (Active), `3` |
| `master.project` | `status` | `3` | Completed / Closed | Mining exhausted; land reclamation and final tenancy mutations concluded. | `10` (Archived) |
| `master.project` | `status` | `10` | Statutorily Archived | Historical project records archived for 30-year audit compliance. | None (Terminal) |
| `master.land_plot` | `plot_ty` | `1` / `LR` | LR Settlement Plot | Governed by West Bengal Land Reforms Act 1955 or Bihar Land Reforms Act 1950. | None (Static Master) |
| `master.land_plot` | `plot_ty` | `2` / `RS` | RS Settlement Plot | Revisional settlement record of right. Used for 30-year pedigree tracing. | None (Static Master) |
| `master.land_plot` | `plot_ty` | `3` / `CS` | CS Settlement Plot | Cadastral settlement record of right. Represents original village cadastre baseline. | None (Static Master) |
| `master.land_plot` | `is_active` | `true` | Active Cadastral Parcel | Valid physical parcel currently subject to ownership or acquisition tracking. | `false` |
| `master.land_plot` | `is_active` | `false` | Amalgamated / Obsolete | Parcel merged or split into sub-plots by State Revenue Directorate. | None (Historical) |
| `master.khatian` | `khatian_type` | `1` / `TENANCY` | Raiyati Tenancy Khatian | Private citizen tenancy holding recorded under State Tenancy Act. Full compensation payable. | None (Static Master) |
| `master.khatian` | `khatian_type` | `2` / `KHAS_MAHAL` | State Khas Land | Government revenue land held directly by District Collector. Inter-departmental transfer applies. | None (Static Master) |
| `master.khatian` | `khatian_type` | `3` / `ECL_PURCHASED`| ECL Vested / Purchased | Acquired or direct purchased land already mutated in favor of Eastern Coalfields Limited. | None (Static Master) |
| `master.khatian` | `khatian_type` | `FOREST` | Forest Department Khatian | Protected/Reserve forest land subject to Forest Conservation Act 1980 NPV compensation. | None (Static Master) |
| `master.khatian_plot` | `status` | `ACTIVE` | Active RoR Link | Physical parcel currently tied to the specified revenue khatian docket. | `INACTIVE`, `SUPERSEDED` |
| `master.khatian_plot` | `status` | `INACTIVE` | Inactive RoR Link | Historical link deactivated following revenue re-survey or mutation. | None (Historical) |
| `master.khatian_plot` | `status` | `SUPERSEDED` | Superseded by Re-Settlement | Replaced by new khatian plot record following State Revenue re-measurement. | None (Terminal) |
| `master.khatian_share` | `status` | `ACTIVE` | Active Legal Share | Undisputed legal fractional interest held by recorded co-owner ($0 < \text{share} \le 1.0$). | `MUTATED_TO_ECL`, `PARTIALLY_MUTATED`, `SUPERSEDED` |
| `master.khatian_share` | `status` | `MUTATED_TO_ECL` | 100% Mutated to ECL | Landholder share completely transferred to ECL in State Revenue records. | None (Terminal) |
| `master.khatian_share` | `status` | `PARTIALLY_MUTATED` | Partially Mutated | A portion of the co-owner share has mutated; residual acreage remains raiyati. | `MUTATED_TO_ECL` |
| `master.khatian_share` | `status` | `SUPERSEDED` | Superseded by Legal Heir | Replaced by legal heir partition deed, court decree, or registered partition. | None (Terminal) |
| `master.land_owner` | `owner_type` | `INDIVIDUAL` | Sole Citizen Owner | Single living individual citizen holding undisputed tenancy rights. | None (Static Master) |
| `master.land_owner` | `owner_type` | `JOINT` | Joint Co-Sharers | Undivided Hindu Family (HUF) or joint family holding requiring Form-2 co-sharer consent. | None (Static Master) |
| `master.land_owner` | `owner_type` | `GOVT` | Government Department | State Revenue, PWD, Railways, or Irrigation holding. | None (Static Master) |
| `master.land_owner` | `owner_type` | `TRUST` | Religious / Charitable Trust | Debottar (Deity), Pirottar, Waqf, or educational trust property requiring trustee resolution. | None (Static Master) |
| `master.land_owner` | `owner_type` | `ORGANIZATION` | Corporate / Commercial Body | Non-governmental company or cooperative society holding private title. | None (Static Master) |
| `master.land_owner` | `owner_type` | `ECL` | Eastern Coalfields Limited | Internal corporate property holding. | None (Static Master) |
| `master.land_owner` | `caste_category` | `General` | General Category | Standard statutory entitlements under CIL R&R policy. | None (Static Master) |
| `master.land_owner` | `caste_category` | `SC` | Scheduled Caste | Special statutory vulnerability grant and affirmative R&R benefits applicable. | None (Static Master) |
| `master.land_owner` | `caste_category` | `ST` | Scheduled Tribe | Mandatory CNT/SPT Act compliance; Tribal advisory council review required for transfer. | None (Static Master) |
| `master.land_owner` | `caste_category` | `OBC-A` / `OBC-B` | Other Backward Classes | State backward class certification applied for socioeconomic reporting. | None (Static Master) |
| `master.acqu_mode` | `acq_mode_id` | `1` / `CBA` | Coal Bearing Areas Act 1957 | Central gazette procedure ($S.4 \to S.7 \to S.9 \to S.11$). Direct vesting in Central Government / ECL. | None (Static Master) |
| `master.acqu_mode` | `acq_mode_id` | `2` / `RFCTLARR` | RFCTLARR Act 2013 | State Land Acquisition via District Collector. $100\%$ solatium, $12\%$ interest, and market multiplier. | None (Static Master) |
| `master.acqu_mode` | `acq_mode_id` | `3` / `GOVT_TRANSFER` | Inter-Departmental Transfer | Transfer of revenue or municipal land from state authorities at agreed compensation. | None (Static Master) |
| `master.acqu_mode` | `acq_mode_id` | `4` / `LEASE_GOVT` | Government Leasehold | Mining lease granted under Mineral Concession Rules for surface occupancy. | None (Static Master) |
| `master.acqu_mode` | `acq_mode_id` | `5` / `FOREST_DIVERSION` | Forest Conservation Act | Net Present Value (NPV) + Compensatory Afforestation (CA) funded via CAMPA portal. | None (Static Master) |
| `master.acqu_mode` | `acq_mode_id` | `6` / `DIRECT_PURCHASE` | Direct Purchase (DP) | Uniform Direct Purchase Policy: negotiated rate approved by Area Purchase Committee (APC). | None (Static Master) |
| `master.comp_rate_config` | `rate_type` | `PERCENT` | Percentage Markup | Percentage multiplier applied to base land valuation (e.g. $100\%$ Solatium, $12\%$ addl interest). | None (Static Config) |
| `master.comp_rate_config` | `rate_type` | `FACTOR` | State Market Factor | Distance multiplier (1.00 in urban to 2.00 in rural) mandated by RFCTLARR Schedule I. | None (Static Config) |
| `master.comp_rate_config` | `applies_to` | `LAND_BASE` | Land Value Only | Multiplier applied solely to bare land circle rate valuation. | None (Static Config) |
| `master.comp_rate_config` | `applies_to` | `LAND_PLUS_ASSETS` | Gross Land and Assets | Solatium markup applied to cumulative valuation of land, houses, trees, and wells. | None (Static Config) |
| `master.comp_rate_config` | `applies_to` | `NONE` | Standalone Fixed Grant | Flat statutory allowance (e.g. shifting grant, subsistence grant, or resettlement allowance). | None (Static Config) |
| `master.proj_aprv` | `aprv_level` | `CMD` | Chairman & Managing Director | Administrative sanction within CMD statutory financial powers (up to ₹20 Crore limit). | None (Milestone) |
| `master.proj_aprv` | `aprv_level` | `BOARD_OF_DIRECTORS` | Corporate Board Resolution | High-value project sanction or Form-XXII deviation beyond CMD financial threshold. | None (Milestone) |
| `master.proj_aprv` | `aprv_type` | `INITIAL_PR` | Initial Project Report | Baseline capital budget approval for colliery project opening or expansion. | None (Milestone) |
| `master.proj_aprv` | `aprv_type` | `FORM_XXII_DEVIATION` | Statutory Budget Deviation | Form-XXII justification for capital cost overruns exceeding $>15\%$ baseline threshold. | None (Milestone) |
| `master.satellite_freeze` | `trigger_event` | `CBA_SEC_9` | CBA Section 9 Gazette | Central gazette publication barring surface construction and fresh tenancy alienations. | None (Statutory) |
| `master.satellite_freeze` | `trigger_event` | `RFCTLARR_SEC_19` | RFCTLARR Section 19 Award | Collector declaration freezing local registry transactions and baseline structural census. | None (Statutory) |
| `master.satellite_freeze` | `trigger_event` | `DEED_EXECUTED` | Direct Purchase Deed Sealed | Final sale deed registration freezing title transfer and initiating revenue mutation. | None (Statutory) |
| `master.plot_purchase_status` | `purchase_basis` | `MAIN_PLOT` | Primary Plot Geometry | Boundary evaluated on surveyed cadastre plot boundary polygon. | None (Spatial) |
| `master.plot_purchase_status` | `purchase_basis` | `GIS_OVERLAP` | Spatial Shapefile Intersect | Overlap calculated via PostgreSQL PostGIS polygon intersection. | None (Spatial) |
| `master.plot_purchase_status` | `purchase_basis` | `ANNEXURE_B` | Residual Land Balance | Overlap calculated from residual unacquired landholding (Annexure B balance). | None (Spatial) |
| `master.mutation` | `mutation_type` | `SINGLE_OWNER` | Individual Mutation | Revenue khatian mutation docket for a single raiyat holding. | `APPLIED`, `PROCESSED` |
| `master.mutation` | `mutation_type` | `BULK` | Village Bulk Mutation | Collective mutation docket for all raiyats in a completed village acquisition docket. | `APPLIED`, `PROCESSED` |
| `master.mutation` | `mutation_type` | `PARTIAL` | Partial Partition Mutation | Sub-division and mutation of Annexure C portion, leaving Annexure B with citizen. | `APPLIED`, `PROCESSED` |
| `master.mutation` | `status` | `APPLIED` | Applied at Circle Office | Mutation docket filed with Block Land & Land Reforms Officer (BL&LRO) or Circle Officer (CO). | `PROCESSED`, `REJECTED` |
| `master.mutation` | `status` | `PROCESSED` | Notice & Inquiry Issued | State revenue inquiry completed; general notice published with zero objections received. | `RECORDED`, `REJECTED` |
| `master.mutation` | `status` | `RECORDED` | Mutated in State RoR | New ECL Khatian Number minted in State Revenue portal. Parcel permanently closed in M2. | None (Terminal) |
| `master.mutation` | `status` | `REJECTED` | Mutation Rejected | Circle Officer rejected mutation due to boundary dispute, rent arrears, or court injunction. | `APPLIED` (re-file) |
| `master.checklist_requirement_rule` | `requirement_type` | `document_upload` | Mandatory File Attachment | Enforces scanned PDF upload (e.g. registered deed, legal heir certificate, or Aadhaar card). | None (Rule Engine) |
| `master.checklist_requirement_rule` | `requirement_type` | `declaration` | Officer Statutory Attestation | Signed checkbox statement affirming legal compliance under official designation. | None (Rule Engine) |
| `master.checklist_requirement_rule` | `requirement_type` | `system_check` | Automated Database Guard | Evaluated programmatically by backend (e.g. $B + C \equiv T$, zero overlap, or budget clearance). | None (Rule Engine) |
| `master.checklist_requirement_rule` | `requirement_type` | `generated_document` | Form Engine Template | Requires auto-generated statutory form (e.g. Form XVI, Form VII, Form IV, or Form D). | None (Rule Engine) |
| `master.checklist_requirement_rule` | `requirement_type` | `custom` | Specialized Domain Rule | Module-specific composite logic (e.g. female counselling gate or 21-day freeze expiry). | None (Rule Engine) |
| `master.checklist_requirement_rule` | `rule_scope` | `PROPOSAL` | M2 Proposal Docket | Enforced on entire Land Acquisition Proposal dossier prior to GM endorsement. | None (Rule Engine) |
| `master.checklist_requirement_rule` | `rule_scope` | `SCHEDULE` | M2 Parcel Schedule | Enforced on cadastral plot schedules prior to notice publication. | None (Rule Engine) |
| `master.checklist_requirement_rule` | `rule_scope` | `CLAIM` | M3 Citizen Form-I | Enforced on citizen land compensation claim prior to Revenue Officer approval. | None (Rule Engine) |
| `master.checklist_requirement_rule` | `rule_scope` | `PAYROLL` | M4 Compensation Award | Enforced on compensation payroll docket prior to CMD sanction and award sealing. | None (Rule Engine) |
| `master.checklist_requirement_rule` | `rule_scope` | `ALLOTMENT` | M7 R&R Plot Allotment | Enforced on resettlement colony plot handover docket. | None (Rule Engine) |
| `master.checklist_requirement_rule` | `rule_scope` | `NOMINEE_POOL` | M10 Employment Pool | Enforced on nominee pooling docket prior to Form-V appointment processing. | None (Rule Engine) |
| `master.court_account` | `court_type` | `DISTRICT_TRIBUNAL` | Land Acquisition Tribunal | Statutory tribunal designated under Section 14 CBA Act or Section 51 RFCTLARR Act. | None (Static Master) |
| `master.court_account` | `court_type` | `HIGH_COURT` | High Court Registry | High Court registrar account for contested appeals or writ injunction deposits. | None (Static Master) |
| `master.court_account` | `court_type` | `LABOUR_COURT` | Industrial Tribunal | Labour commissioner account for statutory employment dispute escrow. | None (Static Master) |
| `master.caste` | `cast_type` | `General` / `SC` / `ST` / `OBC-A` / `OBC-B` | Caste Classifications | Official affirmative action categories for demographic profiling and statutory R&R benefits. | None (Static Master) |
| `master.asset_type` | `asset_type` | `DWELLING_KUTCHA` / `DWELLING_PUCCA` | Residential Dwellings | Structural asset evaluated against State PWD Plinth Rate Schedules. | None (Static Master) |
| `master.asset_type` | `asset_type` | `SHOP_COMMERCIAL` | Commercial Establishment | Commercial shop structure attracting additional livelihood disruption grants. | None (Static Master) |
| `master.asset_type` | `asset_type` | `WELL` / `TUBEWELL` / `POND` | Waterbody Assets | Irrigation asset compensated at certified excavation and masonry replacement cost. | None (Static Master) |
| `master.asset_type` | `asset_type` | `FRUIT_TREE` / `TIMBER_TREE` | Tree / Timber Assets | Evaluated by Forest/Horticulture Directorate based on age, timber girth, and fruit yield. | None (Static Master) |
| `master.owner_type` | `owner_type` | `INDIVIDUAL` / `JOINT` / `GOVT` / `TRUST` / `ORGANIZATION` / `ECL` / `Pirottar` / `Gochar` / `Defence` / `Debottar` | Tenancy Classifications | Canonical ownership classifications governing compensation payment routing and authority. | None (Static Master) |
| `master.tenant` | `tenant_type` | `INTERNAL` | Core Subsidiary | Eastern Coalfields Limited (ECL) core operational corporate tenancy. | None (Static Master) |
| `master.tenant` | `tenant_type` | `SUBSIDIARY` | CIL Sister Subsidiary | Sister subsidiary (e.g. BCCL, CCL, CMPDI) sharing joint infrastructure or borders. | None (Static Master) |
| `master.external_party` | `party_type` | `INTERNAL_EXECUTIVE` / `STATE_AUTHORITY` / `MEDIA` / `PROFESSIONAL` / `BANK` | External Entities | Parties engaged during land acquisition (Newspapers for gazette publication, Advocates, Banks). | None (Static Master) |
| `master.app_modules` | `module_code` | `LAND_SCHEDULE` / `COMPENSATION_PAYROLL` / `EMPLOYMENT_APP` / `FORM_I_CLAIM` / `PAF_CENSUS` / `POSSESSION` / `RNR_PAYROLL` / `DISBURSEMENT` | Canonical App Modules | Primary single sources of truth for module boundaries per `module-codes.config.ts`. | None (Static Config) |

---

#### 3.8.3 Schema: `claims` (Citizen Form-I Claims, Share Register & Title Disputes)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `claims.share_register` | `share_status` | `UNCLAIMED` | Unclaimed Vesting Share | Share populated from cadastral schedule upon publication. Open for Form-I citizen intake. | `CLAIMED`, `AUTO_CLAIMED`, `DISPUTED` |
| `claims.share_register` | `share_status` | `CLAIMED` | Citizen Claim Intake | Citizen filed Form-I claim matching this khatian and plot share. Under revenue review. | `CONFIRMED`, `DISPUTED` |
| `claims.share_register` | `share_status` | `AUTO_CLAIMED` | Government Auto-Claim | Government/Forest share automatically verified without requiring portal intake. | `CONFIRMED` |
| `claims.share_register` | `share_status` | `CONFIRMED` | Title Scrutinized & Confirmed | Legal ownership confirmed; share is eligible for inclusion in compensation payroll docket. | `EXHAUSTED_MONETARY`, `EXHAUSTED_EMPLOYMENT`, `TRIBUNAL_DEPOSITED` |
| `claims.share_register` | `share_status` | `DISPUTED` | Contested Title / Objections | Multiple competing claims filed or boundary dispute pending. Freezes award generation. | `CONFIRMED`, `TRIBUNAL_DEPOSITED` |
| `claims.share_register` | `share_status` | `PAID` | Disbursed & Reconciled | Payment order successfully executed; Form-D ledger row minted and verified. | None (Terminal) |
| `claims.share_register` | `share_status` | `TRIBUNAL_DEPOSITED` | Deposited in Court Tribunal | Contested or untraceable compensation deposited in District Tribunal per Section 14 CBA. | None (Terminal) |
| `claims.share_register` | `share_status` | `EXHAUSTED_MONETARY` | Monetary Entitlement Burned | 100% monetary compensation awarded and locked. Permanently bars employment pooling (BR-2). | None (Terminal XOR) |
| `claims.share_register` | `share_status` | `EXHAUSTED_EMPLOYMENT`| Employment Entitlement Burned | Pledged to nominee pool $\ge 2.0000$ acres; nominee appointed. Permanently bars monetary award. | None (Terminal XOR) |
| `claims.share_register` | `share_status` | `SUPERSEDED` | Share Extinguished | Replaced by revised khatian share following partition or civil court decree. | None (Terminal) |
| `claims.share_register` | `owner_type` | `CITIZEN` | Private Raiyat | Standard citizen claimant eligible for monetary compensation and nominee pooling. | None (Static) |
| `claims.share_register` | `owner_type` | `PATTA_HOLDER` | Tribal / Forest Patta Raiyat | Settler holding Patta rights under FRA 2006. Unlocks Module 10 employment gate 8. | None (Static) |
| `claims.share_register` | `owner_type` | `GOVT_DEPARTMENT` | State/Central Department | Inter-departmental transfer; exempt from Solatium and nominee employment entitlements. | None (Static) |
| `claims.share_register` | `owner_type` | `FOREST_DEPARTMENT` | Forest Conservation Board | Compensated via CAMPA fund for Net Present Value (NPV) and afforestation. | None (Static) |
| `claims.form_i_claim` | `state` | `Draft` | Citizen Form-I Intake | Citizen enters bio-data, mobile OTP, Aadhaar/PAN, and selects claimed village plots. | `CitizenSubmitted`, `CANCELLED` |
| `claims.form_i_claim` | `state` | `CitizenSubmitted` | Submitted to Colliery | Citizen formally submits Form-I docket. Generates acknowledgment receipt with verification QR. | `TallyMatched`, `Draft`, `Rejected` |
| `claims.form_i_claim` | `state` | `TallyMatched` | Cadastral Tally Matched | Automated engine matches claimed plots with `master.khatian_share` and cadastral schedule. | `TitleScrutinyPending`, `Disputed` |
| `claims.form_i_claim` | `state` | `TitleScrutinyPending` | Legal & Title Scrutiny | Colliery Land Cell scrutinizes non-encumbrance certificates and genealogical tree. | `InquiryNoticeServed`, `Disputed` |
| `claims.form_i_claim` | `state` | `InquiryNoticeServed` | Form 2 Inquiry Notice Served | Statutory notice issued summoning claimant and adjacent co-sharers for field hearing. | `InquiryCompleted` |
| `claims.form_i_claim` | `state` | `InquiryCompleted` | On-Spot Hearing Concluded | Revenue Officer conducts on-spot inquiry, records evidence, and signs inquiry minutes. | `ApprovedForCompensation`, `Disputed` |
| `claims.form_i_claim` | `state` | `ApprovedForCompensation`| Sanctioned for Award | Claim title confirmed. Released to Module 4 Compensation Payroll valuation line. | None (Handed off to M4) |
| `claims.form_i_claim` | `state` | `Disputed` | Title Dispute Declared | Rival claimants identified or genealogical defect uncovered. Escalated to Legal Cell. | `InquiryNoticeServed`, `Rejected` |
| `claims.form_i_claim` | `state` | `Rejected` | Claim Rejected | Claim rejected due to fraudulent ownership documents or duplicate intake. | None (Terminal) |
| `claims.form_i_claim` | `state` | `Withdrawn` | Voluntarily Withdrawn | Claimant withdrew claim prior to competent authority inquiry. | None (Terminal) |
| `claims.form_i_claim` | `state` | `CANCELLED` | System Cancelled | Invalidated following proposal boundary de-notification. | None (Terminal) |
| `claims.form_i_claim` | `match_status` | `PENDING` | Tally Match Pending | Claim submitted; automated cadastral tally comparison queued. | `MATCHED`, `PARTIAL_MATCH`, `UNMATCHED` |
| `claims.form_i_claim` | `match_status` | `MATCHED` | Complete Cadastral Match | 100% of claimed plots match active `master.khatian_share` records with identical names. | `TitleScrutinyPending` |
| `claims.form_i_claim` | `match_status` | `PARTIAL_MATCH` | Fractional Match | Claimed area differs from RoR share by $>0.0001$ acres or minor spelling variance. | `TitleScrutinyPending` (flags scrutiny) |
| `claims.form_i_claim` | `match_status` | `UNMATCHED` | Zero Cadastral Match | Claimed plot/khatian does not exist in the village land schedule docket. | `DISPUTED`, `Rejected` |
| `claims.form_i_claim` | `match_status` | `DISPUTED` | Competing Claim Match | Another citizen has already staked claim to this identical plot and khatian share. | `Disputed` |
| `claims.form_i_claim` | `intake_mode` | `PORTAL` | Public Portal Intake | Self-service electronic submission by citizen via mobile OTP authentication. | None (Audit Trait) |
| `claims.form_i_claim` | `intake_mode` | `ASSISTED` | Facilitation Center Intake | Assisted submission executed at colliery Land Cell facilitation counter. | None (Audit Trait) |
| `claims.form_i_claim` | `ownership_source` | `RECORDED_OWNER` | Direct Recorded Raiyat | Claimant is named directly in the State Record of Rights (RoR) khatian. | None (Static) |
| `claims.form_i_claim` | `ownership_source` | `INHERITED` | Legal Heir / Succession | Claimant claims via registered inheritance; requires legal heir succession certificate. | None (Static) |
| `claims.form_i_claim` | `ownership_source` | `POST_NOTIFICATION_TRANSFEREE`| Transferee via Deed | Claimant purchased land prior to cut-off date but mutation pending; requires deed proof. | None (Static) |
| `claims.form_i_claim` | `payee_type` | `INDIVIDUAL` | Living Raiyat Payee | Compensation disbursed directly to sole living claimant bank account. | None (Static) |
| `claims.form_i_claim` | `payee_type` | `LEGAL_HEIR` | Successor Payee | Compensation shared among certified legal heirs per survivorship proportions. | None (Static) |
| `claims.form_i_claim` | `payee_type` | `TRIBUNAL` | Judicial Deposit Payee | Transferred to District Land Acquisition Tribunal escrow due to intractable dispute. | None (Static) |
| `claims.form_i_claim` | `payee_type` | `GOVERNMENT` | State Treasury Payee | Revenue remittance to District Collector or State Revenue department. | None (Static) |
| `claims.form_i_claim` | `claim_source` | `CITIZEN` | Citizen Submitted | Claim originated from public citizen portal. | None (Static) |
| `claims.form_i_claim` | `claim_source` | `SYSTEM` | Enterprise Migrated | Migrated from pre-existing legacy physical claim registers. | None (Static) |
| `claims.form_i_claim` | `ecl_approval_status` | `PENDING` | Scrutiny Pending | Initial intake status awaiting colliery surveyor and revenue officer sign-off. | `APPROVED`, `DISPUTED` |
| `claims.form_i_claim` | `ecl_approval_status` | `APPROVED` | Formally Approved | Approved by competent authority. Claim plots locked into compensation schedule. | None (Terminal) |
| `claims.form_i_claim` | `ecl_approval_status` | `DISPUTED` | Legally Flagged | Scrutiny flagged competing possession claims or defective mutation. | `PENDING` |
| `claims.form_i_claim_plot` | `title_approval_status`| `CLEAR` | Title Clear | Parcel title vetted against 30-year non-encumbrance search report. | `APPROVED` |
| `claims.form_i_claim_plot` | `title_approval_status`| `APPROVED` | Parcel Approved | Specific parcel approved for inclusion in compensation award calculation. | None (Terminal) |
| `claims.form_i_claim_plot` | `title_approval_status`| `REJECTED` | Parcel Rejected | Specific parcel rejected due to overlap or prior acquisition by ECL. | None (Terminal) |
| `claims.form_i_claim_plot` | `title_approval_status`| `DISPUTED` | Parcel Contested | Boundary or title disputed; segregated from undisputed parcels. | `CLEAR`, `REJECTED` |
| `claims.grievance` | `capa_status` | `OPEN` | Grievance Registered | Grievance docket registered by citizen (title dispute, name mismatch, valuation objection). | `IN_REVIEW` |
| `claims.grievance` | `capa_status` | `IN_REVIEW` | Under Investigation | Assigned to Colliery Land Officer; field verification or hearings underway. | `RESOLVED` |
| `claims.grievance` | `capa_status` | `RESOLVED` | Corrective Action Closed | Formal inquiry report uploaded and grievance closed with written resolution order. | None (Terminal) |
| `claims.grievance` | `resolution_type` | `DISMISSED` | Dismissed with Cause | Grievance rejected as frivolous, unfounded, or lacking documentary evidence. | None (Terminal) |
| `claims.grievance` | `resolution_type` | `DISPUTED` | Escalated to Tribunal | Dispute could not be resolved administratively; referred to District Land Tribunal. | None (Terminal) |
| `claims.grievance` | `resolution_type` | `SETTLED` | Amicably Settled | Discrepancy rectified (e.g. corrected khatian share acres or updated bank details). | None (Terminal) |
| `claims.notification_publication` | `publication_type` | `FORM_III` | Form-III Public Notice | Statutory public notice inviting claims within 30 days of vesting publication. | None (Static) |
| `claims.notification_publication` | `publication_type` | `AWARD` | Award Notice | Notification of compensation award determination under Section 11 CBA or Section 23 RFCTLARR. | None (Static) |
| `claims.notification_publication` | `publication_type` | `EMPLOYMENT_NOTICE`| 21-Day Employment Freeze | Public website publication of eligible nominee list triggering 21-day freeze window. | None (Static) |
| `claims.notification_publication` | `publication_type` | `CLAIM_INTAKE` | Intake Commencement Notice | Public portal notice announcing opening of online Form-I claim intake. | None (Static) |

---

#### 3.8.4 Schema: `payroll` (Land Compensation Payroll & Valuation Lines)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `payroll.compensation_payroll` | `state` / `status` | `Drafting` | Payroll Intake Drafting | Compensation lines being compiled by Area Land Officer from vetted claims. | `UnitSubmitted`, `Rejected` |
| `payroll.compensation_payroll` | `state` / `status` | `UnitSubmitted` | Colliery Unit Endorsed | Colliery Manager signs compensation roll certifying field scrutiny complete. | `AreaVetting`, `Drafting` |
| `payroll.compensation_payroll` | `state` / `status` | `AreaVetting` | Area Finance Vetting | Area Finance Manager verifies circle rates, Solatium percentage, and calculation formulas. | `HqVetting`, `UnitSubmitted`, `Rejected` |
| `payroll.compensation_payroll` | `state` / `status` | `HqVetting` | HQ L&RE Vetting | Operating HQ Officers scrutinize docket against capital budget baseline. | `DirectorConsent`, `AreaVetting` |
| `payroll.compensation_payroll` | `state` / `status` | `DirectorConsent` | Director Consent Milestone | Recorded as offline milestone via manual docket per DEC-56. Unlocks CMD sanction. | `CmdSanction` |
| `payroll.compensation_payroll` | `state` / `status` | `CmdSanction` | CMD Sanction Milestone | High-level administrative financial sanction recorded via scanned PDF milestone. | `AwardPublished` / `AwardApproved` |
| `payroll.compensation_payroll` | `state` / `status` | `AwardPublished` | Permanent Award Sealed | Permanent award number minted; triggers Form-VII docket seal (DEC-9 / BR-21). | None (Terminal) |
| `payroll.compensation_payroll` | `state` / `status` | `Rejected` | Payroll Docket Rejected | Rejected by Finance or HQ scrutiny committee due to valuation irregularities. | None (Terminal) |
| `payroll.compensation_payroll` | `acq_mode_id` | `1` / `CBA` | CBA Compensation Machine | Central CBA Act compensation roll ($100\%$ solatium, $12\%$ interest, no multiplier). | None (Static Config) |
| `payroll.compensation_payroll` | `acq_mode_id` | `6` / `DIRECT_PURCHASE` | Direct Purchase Machine | Governed by `COMPENSATION_PAYROLL_DP` workflow flow machine. | None (Static Config) |
| `payroll.compensation_payroll` | `acq_mode_id` | `2` / `RFCTLARR` | RFCTLARR Compensation Roll | Full RFCTLARR First Schedule award with rural/urban multiplication factors. | None (Static Config) |
| `payroll.compensation_payroll` (`COMPENSATION_PAYROLL_DP`) | `state` | `Drafting` | Direct Purchase Valuation | Drafting negotiated land valuation dockets under CIL Uniform Direct Purchase Policy. | `ApcVetting` |
| `payroll.compensation_payroll` (`COMPENSATION_PAYROLL_DP`) | `state` | `ApcVetting` | APC Negotiation Vetting | Area Purchase Committee (APC) examines rate negotiation minutes with landholders. | `SanctionApproved`, `Drafting` |
| `payroll.compensation_payroll` (`COMPENSATION_PAYROLL_DP`) | `state` | `SanctionApproved` | Purchase Sanctioned | Approved by Area General Manager; purchase consideration funds allocated. | `PaymentReady` |
| `payroll.compensation_payroll` (`COMPENSATION_PAYROLL_DP`) | `state` | `PaymentReady` | Payout Docket Ready | Ready for disbursement upon deed registration at Sub-Registrar Office. | None (Handed off to M8) |
| `payroll.compensation_payroll_line` | `payee_type` | `INDIVIDUAL` | Direct Citizen Payee | Living landowner receiving compensation into verified personal bank account. | None (Static) |
| `payroll.compensation_payroll_line` | `payee_type` | `LEGAL_HEIR` | Successor Payee | Legal heir of deceased recorded raiyat supported by succession pedigree. | None (Static) |
| `payroll.compensation_payroll_line` | `payee_type` | `TRIBUNAL` | Judicial Escrow Payee | Compensation deposited into District Land Acquisition Tribunal escrow account. | None (Static) |
| `payroll.compensation_payroll_line` | `payee_type` | `GOVERNMENT` | Government Payee | Remittance to State/Central department for transfer of public land. | None (Static) |
| `payroll.compensation_payroll_line` | `payment_status` | `PENDING` | Award Sealed, Payout Pending | Line finalized in compensation award; payment order docket drafting in M8. | `DISBURSED`, `HELD` |
| `payroll.compensation_payroll_line` | `payment_status` | `DISBURSED` | Fully Disbursed & Reconciled | Bank RTGS settlement confirmed; permanent Form-D hash-chained row minted (BR-6). | None (Terminal) |
| `payroll.compensation_payroll_line` | `payment_status` | `FAILED` | Bank Gateway Failure | Bank RTGS rejected due to invalid IFSC code, closed account, or name mismatch. | `PENDING` (re-try) |
| `payroll.compensation_payroll_line` | `payment_status` | `HELD` | Statutorily Held | Disbursal suspended due to court injunction or post-award dispute notice. | `PENDING`, `REVERSED` |
| `payroll.compensation_payroll_line` | `payment_status` | `REVERSED` | Award Reversal Executed | Payout cancelled; ledger reversal appended per BR-6 / DEC-17 protocol. | None (Terminal) |
| `payroll.v_compensation_payroll_eligible_shares` | `eligibility_status` | `ELIGIBLE` | Eligible for Inclusion | Share vetted, confirmed, with zero active nominee pool pledges. Ready for payroll. | None (Projection) |
| `payroll.v_compensation_payroll_eligible_shares` | `eligibility_status` | `INELIGIBLE_ALREADY_AWARDED` | Already Awarded | Share already linked to an existing active or sealed compensation payroll docket. | None (Projection) |
| `payroll.v_compensation_payroll_eligible_shares` | `eligibility_status` | `INELIGIBLE_DISPUTED`| Disputed Title | Share carries unresolved grievance or competing claim in Module 3. | None (Projection) |

---

#### 3.8.5 Schema: `possession` (Physical Land Possession & Handover Tracking)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `possession.record` | `poss_status` | `PENDING` | Possession Not Initiated | Legal vesting notified; ground demarcation and physical handover not yet scheduled. | `IN_PROGRESS`, `TAKEN` |
| `possession.record` | `poss_status` | `IN_PROGRESS` | Demarcation Underway | Surveyor team deployed on site; boundary pillars being constructed. | `TAKEN`, `PENDING` |
| `possession.record` | `poss_status` | `TAKEN` | Physical Handover Complete | Form-IV Handover Certificate executed. Satisfies Module 10 employment Gate 8. | None (Terminal) |
| `possession.record` | `poss_status` | `N/A` | Not Applicable | Sub-surface coal rights only; surface rights remain undisturbed. | None (Terminal) |
| `possession.record` | `status` | `AWAITING_DISPATCH` | Awaiting Field Dispatch | Demarcation docket scheduled; awaiting surveyor assignment. | `DISPATCHED` |
| `possession.record` | `status` | `DISPATCHED` | Surveyor Dispatched | Surveyor dispatched with mobile application and pre-cached village boundary polygons. | `CAPTURED`, `REJECTED` |
| `possession.record` | `status` | `CAPTURED` | Coordinates & Photos Captured | DGPS boundary coordinates, geofence, and site photos captured on mobile device. | `GEOTAG_VERIFIED`, `INCOMPLETE` |
| `possession.record` | `status` | `GEOTAG_VERIFIED` | Geofence Verified | Parcel geometry verified against village sheet within $\pm 20\text{m}$ geofence buffer. | `SIGNED_LOCKED`, `REJECTED` |
| `possession.record` | `status` | `SIGNED_LOCKED` | Form-IV Signed & Sealed | Collector/Project Officer signatures sealed; boundary locked against alterations. | None (Terminal) |
| `possession.record` | `status` | `INCOMPLETE` | Survey Incomplete | Field inspection failed due to missing boundary pillars or terrain obstruction. | `DISPATCHED` |
| `possession.record` | `status` | `REJECTED` | Boundary Rejected | Boundary rejected due to severe encroachment or spatial overlap with adjacent patta land. | `DISPATCHED` |
| `possession.record` | `status` | `SUPERSEDED` | Superseded by Re-Survey | Replaced by updated demarcation record following realignment or boundary correction. | None (Terminal) |
| `possession.record` (Spine Flow) | `state` | `PendingSurvey` | Baseline Demarcation Pending | Initial state in physical possession workflow machine. | `SurveyScheduled` |
| `possession.record` (Spine Flow) | `state` | `SurveyScheduled` | Joint Survey Scheduled | Demarcation date gazetted with District Collector and village pradhan. | `PillarsErected` |
| `possession.record` (Spine Flow) | `state` | `PillarsErected` | Boundary Pillars Erected | Concrete boundary pillars erected along perimeter coordinates. | `GeodesicValidated` |
| `possession.record` (Spine Flow) | `state` | `GeodesicValidated` | Geodesic Polygon Validated | DGPS coordinates validated by colliery chief surveyor. | `JointInspectionPending` |
| `possession.record` (Spine Flow) | `state` | `JointInspectionPending` | Joint Inspection Underway | Joint on-spot walk conducted with State revenue officials. | `SignedCollector` |
| `possession.record` (Spine Flow) | `state` | `SignedCollector` | District Collector Signed | Executive Magistrate / Land Acquisition Officer executes Form-IV certificate. | `SignedProjectOfficer` |
| `possession.record` (Spine Flow) | `state` | `SignedProjectOfficer`| Colliery Agent Signed | ECL Project Officer executes receipt acknowledging physical occupancy. | `SignedLocked` |
| `possession.record` (Spine Flow) | `state` | `SignedLocked` | Form-IV Sealed & Vested | Final certificate sealed and archived in document engine. | None (Terminal) |
| `possession.record` (Spine Flow) | `state` | `Superseded` | Re-Demarcation Superseded | Point-in-time possession record superseded by fresh demarcation. | None (Terminal) |
| `possession.mobile_device` | `status` | `ACTIVE` | Authorized Mobile Device | Registered Android/iOS device authorized for offline DGPS survey and sync. | `SUSPENDED`, `REVOKED` |
| `possession.mobile_device` | `status` | `SUSPENDED` | Device Suspended | Temporarily disabled pending security audit or lost device report. | `ACTIVE`, `REVOKED` |
| `possession.mobile_device` | `status` | `REVOKED` | Authorization Revoked | Permanently revoked; device cryptographic sync keys invalidated. | None (Terminal) |
| `possession.sync_outbox` | `server_status` | `PENDING` | Awaiting Server Sync | Survey packet captured offline on mobile device; queued for server ingestion. | `APPLIED`, `REJECTED` |
| `possession.sync_outbox` | `server_status` | `APPLIED` | Ingested & Verified | Polygon geometry ingested into PostgreSQL PostGIS and verified against geofence. | None (Terminal) |
| `possession.sync_outbox` | `server_status` | `REJECTED` | Sync Rejected | Ingestion rejected due to corrupted checksum, timestamp skew, or geofence violation. | `PENDING` (re-try) |
| `possession.sync_outbox` | `payload_type` | `SURVEY_COORDINATES` / `GEOFENCE_BOUNDARY` / `FIELD_PHOTOGRAPHS` / `LANDOWNER_SIGNATURE` | Sync Packet Payloads | Types of mobile offline survey payloads ingested via synchronization outbox. | None (Static) |

---

#### 3.8.6 Schema: `paf` (Project Affected Family Baseline Socio-Economic Census)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `paf.paf_family` | `census_state` | `PAF_INTAKE` | Family Baseline Intake | Enumerator registers family head bio-data, genealogical tree, and domicile proof. | `PAF_FIELDSURVEY` |
| `paf.paf_family` | `census_state` | `PAF_FIELDSURVEY` | Field Socioeconomic Survey | On-spot enumeration of family assets, vulnerable members, livelihoods, and livestock. | `PAF_VERIFICATION`, `PAF_INTAKE` |
| `paf.paf_family` | `census_state` | `PAF_VERIFICATION` | Scrutiny & Public Scrutiny | Draft list published at Panchayat Bhawan for 15-day public objection window. | `PAF_LOCKED`, `PAF_FIELDSURVEY` |
| `paf.paf_family` | `census_state` | `PAF_LOCKED` | Census Sealed & Frozen | Cut-off date sealed (M72). Census locked against fresh additions; unlocks PAF Cards. | None (Terminal) |
| `paf.paf_family` | `census_state` | `FROZEN` | Frozen for Gazette Notice | Census held frozen during statutory notification period. | `PAF_LOCKED` |
| `paf.paf_family` | `category` | `LANDOWNER` | Titleholder Family | Family owning acquired raiyati land; eligible for both land and structural R&R. | None (Static) |
| `paf.paf_family` | `category` | `AGRILABOUR` | Agricultural Labourer | Landless family whose primary source of livelihood was working on acquired land. | None (Static) |
| `paf.paf_family` | `category` | `TENANT` | Sharecropper / Bargadar | Tenancy family farming acquired land under crop-sharing tenancy rights. | None (Static) |
| `paf.paf_family` | `category` | `ARTISAN` | Village Artisan | Blacksmith, potter, or carpenter residing in acquired village whose market is displaced. | None (Static) |
| `paf.paf_family` | `category` | `TRIBAL_VULNERABLE` | Particularly Vulnerable Tribal | Scheduled Tribe family eligible for enhanced affirmative resettlement allowances. | None (Static) |
| `paf.paf_family_member` | `gender` | `M` / `F` / `O` | Gender Categories | Demographic classifications (Male, Female, Other). | None (Static) |
| `paf.paf_family_member` | `vulnerability_category`| `SC` / `ST` / `BPL` / `DISABLED` / `FEMALE_HEADED` / `AGED` / `LANDLESS_LABOUR` | Vulnerability Classes | Triggers statutory supplementary subsistence allowances in Module 7 R&R payroll. | None (Static) |
| `paf.paf_card` | `card_type` | `ORIGINAL` | Primary Issue PAF Card | First official digital identity card issued to family head upon census locking. | `REPLACEMENT`, `DUPLICATE` |
| `paf.paf_card` | `card_type` | `DUPLICATE` | Duplicate PAF Card | Re-issued due to loss or damage of original card with identical PAF ID serial. | None (Active Card) |
| `paf.paf_card` | `card_type` | `REPLACEMENT` | Replacement Card | Re-issued following authorized family head substitution (e.g. death of head). | None (Active Card) |
| `paf.paf_card` | `card_status` | `ACTIVE` | Active Digital Card | Valid identification card unlocking R&R colony plot allotment and subsistence payout. | `EXPIRED`, `REVOKED`, `REPLACED` |
| `paf.paf_card` | `card_status` | `EXPIRED` | Card Expired | Issued card validity period expired (e.g. post-resettlement period concluded). | None (Historical) |
| `paf.paf_card` | `card_status` | `REVOKED` | Revoked for Fraud | Revoked by competent authority following discovery of counterfeit census claim. | None (Terminal) |
| `paf.paf_card` | `card_status` | `REPLACED` | Replaced by Successor | Invalidated and archived following issuance of replacement card. | None (Terminal) |
| `paf.paf_asset` | `asset_type` | `WELL` / `DWELLING_KUTCHA` / `DWELLING_PUCCA` / `BOUNDARY_WALL` / `TIMBER_TREE` / `FRUIT_TREE` / `POND` / `COMMERCIAL_SHOP` | Asset Classifications | Physical structures or biological assets cataloged during socio-economic survey. | None (Static) |
| `paf.paf_asset` | `asset_state` | `ACTIVE` | Active Surveyed Asset | Valid asset cataloged on site; scheduled for structural valuation in Module 7. | `SUPERSEDED`, `DEMOLISHED` |
| `paf.paf_asset` | `asset_state` | `SUPERSEDED` | Superseded Asset | Replaced following joint verification re-measurement. | None (Terminal) |
| `paf.paf_asset` | `asset_state` | `DEMOLISHED` | Demolished Post-Possession | Structure dismantled after physical possession and shifting grant disbursal. | None (Terminal) |
| `paf.paf_asset` | `freeze_status` | `PENDING` | Awaiting Cut-Off Verification | Surveyed asset awaiting cross-verification against baseline satellite imagery. | `VERIFIED`, `FLAGGED` |
| `paf.paf_asset` | `freeze_status` | `VERIFIED` | Verified Pre-Cut-Off Asset | Asset confirmed pre-existing before statutory cut-off date (BR-16). Eligible for award. | None (Eligible) |
| `paf.paf_asset` | `freeze_status` | `FLAGGED` | Post-Cut-Off Construction | Structure built after gazette notification to game compensation. Barred from award. | None (Barred) |
| `paf.import_quarantine` | `status` | `QUARANTINED` | Import Quarantine Hold | Bulk CSV census record held due to schema mismatch, PAN collision, or duplicate name. | `RESOLVED`, `DISCARDED` |
| `paf.import_quarantine` | `status` | `RESOLVED` | Discrepancy Resolved | Corrected and merged into live `paf.paf_family` baseline catalog. | None (Terminal) |
| `paf.import_quarantine` | `status` | `DISCARDED` | Rejected & Discarded | Rejected permanently as invalid or duplicate import row. | None (Terminal) |

---

#### 3.8.7 Schema: `rnr` (Rehabilitation & Resettlement Payroll & Colony Plots)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `rnr.payroll` | `state` | `Drafting` | R&R Payroll Drafting | R&R compensation and shifting allowance lines compiled for displaced families. | `UnitSubmitted`, `Rejected` |
| `rnr.payroll` | `state` | `UnitSubmitted` | Unit Scrutinized | Colliery Manager signs R&R roll certifying physical displacement census complete. | `AreaVetting`, `Drafting` |
| `rnr.payroll` | `state` | `AreaVetting` | Area Scrutiny | Area R&R Committee scrutinizes structural asset evaluations and shifting grants. | `HqVetting`, `UnitSubmitted`, `Rejected` |
| `rnr.payroll` | `state` | `HqVetting` | Corporate HQ Vetting | Operating HQ Officers scrutinize R&R award budget against CIL R&R Policy limits. | `DirectorConsent`, `AreaVetting` |
| `rnr.payroll` | `state` | `DirectorConsent` | Director Consent Milestone | High-level director review recorded via manual docket milestone per DEC-56. | `CmdSanction` |
| `rnr.payroll` | `state` | `CmdSanction` | CMD Sanction Milestone | Administrative financial sanction for R&R award recorded via offline milestone. | `RnRAwardApproved` |
| `rnr.payroll` | `state` | `RnRAwardApproved` | R&R Award Sealed | Permanent R&R award number minted; triggers docket seal against modifications. | `Published`, `Disbursed` |
| `rnr.payroll` | `state` | `Published` | R&R Award Published | Displaced family award list gazetted on notice board and citizen portal. | `Disbursed` |
| `rnr.payroll` | `state` | `Disbursed` | Fully Disbursed | All monetary grants and shifting allowances settled through payment orders in M8. | None (Terminal) |
| `rnr.payroll` | `state` | `Rejected` | R&R Payroll Rejected | Docket rejected by Area or HQ scrutiny committee due to valuation defects. | None (Terminal) |
| `rnr.payroll_line` | `line_kind` | `ASSET` | Structural Asset Compensation | Physical structure/house compensation evaluated against State PWD schedule. | None (Static) |
| `rnr.payroll_line` | `line_kind` | `SHIFTING` | Shifting & Transportation | Statutory one-time grant to cover transportation costs of displaced family goods. | None (Static) |
| `rnr.payroll_line` | `line_kind` | `VULNERABLE` | Vulnerability Grant | Additional affirmative subsistence grant for SC, ST, BPL, or female-headed households. | None (Static) |
| `rnr.payroll_line` | `line_kind` | `ANNUITY_CONVERSION` | Subsistence Annuity | Monthly or annual subsistence grant converted from resettlement package. | None (Static) |
| `rnr.payroll_line` | `line_kind` | `GRANT` | Special Resettlement Grant | Discretionary colliery rehabilitation assistance granted under CIL policy. | None (Static) |
| `rnr.payroll_line` | `payee_type` | `INDIVIDUAL` | Citizen Family Head Payee | Paid directly to bank account of certified Project Affected Family (PAF) head. | None (Static) |
| `rnr.payroll_line` | `payee_type` | `GOVERNMENT` | Agency Remittance Payee | Paid to State Housing Board or PWD constructing the resettlement colony. | None (Static) |
| `rnr.colony` | `status` | `ACTIVE` | Active Resettlement Site | Colony developed with roads, drainage, water, electricity, and available plots. | `COMPLETED`, `CLOSED` |
| `rnr.colony` | `status` | `PLANNED` | Colony Under Construction | Infrastructure development underway; plot demarcations not yet complete. | `ACTIVE` |
| `rnr.colony` | `status` | `COMPLETED` | Construction Completed | All planned infrastructure and civic amenities handed over to local panchayat. | `ACTIVE`, `CLOSED` |
| `rnr.colony` | `status` | `CLOSED` | Formally Closed | All plots allotted and mutated; colony municipal administration transferred. | None (Terminal) |
| `rnr.colony_plot` | `status` | `VACANT` / `AVAILABLE`| Available for Allotment | Demarcated colony plot open for computerized lottery allotment to eligible PAF. | `RESERVED`, `ALLOTTED` |
| `rnr.colony_plot` | `status` | `RESERVED` | Reserved Plot | Held for special statutory categories (e.g. community hall, school, dispensary). | `AVAILABLE`, `ALLOTTED` |
| `rnr.colony_plot` | `status` | `ALLOTTED` | Allotted to PAF Family | Assigned to a certified PAF family head via formal allotment letter. | None (Assigned) |
| `rnr.colony_plot` | `possession_status`| `PENDING` | Awaiting Physical Handover | Allotment letter issued; ground possession certificate not yet executed. | `POSSESSION_GIVEN` |
| `rnr.colony_plot` | `possession_status`| `POSSESSION_GIVEN` | Ground Possession Handed Over | Physical plot handover completed on site; possession certificate signed. | `CONSTRUCTED` |
| `rnr.colony_plot` | `possession_status`| `CONSTRUCTED` | House Constructed | Allottee family completed residential dwelling construction on the plot. | None (Terminal) |
| `rnr.plot_allotment` | `status` | `PROVISIONAL` | Provisional Lottery Winner | Selected during transparent public lottery; pending document verification. | `ALLOTTED`, `CANCELLED` |
| `rnr.plot_allotment` | `status` | `ALLOTTED` | Formally Allotted | Formal allotment order executed and stamped by Area General Manager. | `CONFIRMED`, `CANCELLED` |
| `rnr.plot_allotment` | `status` | `CONFIRMED` | Possession & Title Vested | 99-year perpetual lease deed registered in favor of PAF allottee. | None (Terminal) |
| `rnr.plot_allotment` | `status` | `CANCELLED` | Allotment Cancelled | Cancelled due to allottee electing cash-in-lieu of resettlement plot. | None (Terminal) |
| `rnr.plot_allotment` | `possession_status`| `PENDING` / `POSSESSION_GIVEN` | Allotment Handover State | Tracks physical handover of specific colony allotment. | None (Static) |

---

#### 3.8.8 Schema: `disbursement` (Financial Orders, Permanent Form-D Ledger & Quotas)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `disbursement.order` | `status` | `DRAFT` | Payment Order Intake | Payout docket drafted from approved compensation or R&R payroll lines. | `CONVERGENCE_VERIFIED` |
| `disbursement.order` | `status` | `CONVERGENCE_VERIFIED` | Banking Convergence Passed | Account numbers, IFSC codes, PAN hashes, and PFMS gateway credentials verified. | `FINANCE_APPROVED`, `DRAFT` |
| `disbursement.order` | `status` | `FINANCE_APPROVED` | Area Finance Sanctioned | Area Finance Manager authorizes corporate banking electronic fund transfer. | `EXECUTED`, `CONVERGENCE_VERIFIED` |
| `disbursement.order` | `status` | `EXECUTED` | Electronic Fund Transfer Sent | Dispatched to corporate bank via SFTP/RTGS API. Permanent Form-D entry created. | `RECONCILED`, `FAILED_EXECUTION` |
| `disbursement.order` | `status` | `RECONCILED` | Bank Settlement Reconciled | Bank account debit confirmed via MT940 statement. Form-D ledger row hash sealed. | None (Terminal) |
| `disbursement.order` | `status` | `FAILED_EXECUTION` | Payment Gateway Rejected | Bank rejected transaction due to closed account or name mismatch. Unlocks re-queue. | `DRAFT` (after account edit) |
| `disbursement.order` | `status` | `TRIBUNAL` | Judicial Escrow Transfer | Remitted to District Land Acquisition Tribunal escrow pursuant to Section 14 CBA. | None (Terminal) |
| `disbursement.order` | `order_type` | `LAND` | Land Compensation Payout | Disbursal originating from Module 4 Land Compensation Payroll. | None (Static) |
| `disbursement.order` | `order_type` | `RNR` | R&R Allowance Payout | Disbursal originating from Module 7 Rehabilitation & Resettlement Payroll. | None (Static) |
| `disbursement.order` | `order_type` | `COMBINED` | Combined Settlement Order | Unified payment order settling both land award and structural R&R grants. | None (Static) |
| `disbursement.order` | `order_type` | `TRIBUNAL` | Judicial Deposit Order | Escrow remittance to District Land Tribunal for contested title shares. | None (Static) |
| `disbursement.order` | `order_type` | `ANNUITY` | Subsistence Annuity Order | Recurring monthly/annual subsistence grant payment order. | None (Static) |
| `disbursement.order` | `payee_type` | `INDIVIDUAL` / `LEGAL_HEIR` / `TRIBUNAL` / `GOVERNMENT` | Payee Entities | Canonical payout recipients matching compensation award determination. | None (Static) |
| `disbursement.order` | `rtgs_status` | `PENDING` / `PROCESSING` / `SETTLED` / `RETURNED` | Banking Gateway Status | Real-time banking transaction transmission state. | None (Dynamic) |
| `disbursement.order_line` | `status` | `PENDING` | Line Payout In Transit | Specific payee payment line dispatched in batch electronic fund transfer. | `SUCCESS`, `FAILURE` |
| `disbursement.order_line` | `status` | `SUCCESS` | Line Settlement Confirmed | Payee credit confirmed by bank statement. Reconciled in Form-D register. | None (Terminal) |
| `disbursement.order_line` | `status` | `FAILURE` | Line Credit Rejected | Payee bank rejected credit. Generates audit alert and isolates line for correction. | `PENDING` (re-try) |
| `disbursement.order_line` | `source_module` | `payroll.compensation` | Origin: M4 Land Payroll | Line originated from Land Compensation Payroll docket. | None (Static Config) |
| `disbursement.order_line` | `source_module` | `rnr.payroll` | Origin: M7 R&R Payroll | Line originated from Rehabilitation & Resettlement Payroll docket. | None (Static Config) |
| `disbursement.entitlement_ledger` | `delta_type` | `AREA_CONSUMED` | Acreage Entitlement Quota Burn | Subtracts land acreage from landholder entitlement following employment award. | None (Append-Only Ledger) |
| `disbursement.entitlement_ledger` | `delta_type` | `JOB_CONSUMED` | Employment Job Quota Burn | Decrements project sanctioned employment quota by 1 upon nominee appointment. | None (Append-Only Ledger) |
| `disbursement.entitlement_ledger` | `delta_type` | `AREA_EXHAUSTED_MONETARY` | Monetary Payout Entitlement Burn| Permanently burns statutory right to employment following 100% monetary payout (BR-2). | None (Append-Only Ledger) |
| `disbursement.entitlement_ledger` | `delta_type` | `QUOTA_REVISED` | Corporate Quota Revision | Adjustment of project total sanctioned employment quota approved by Board. | None (Append-Only Ledger) |
| `disbursement.entitlement_ledger` | `delta_type` | `REVERSAL_JOB` | Reversal of Job Consumption | Restores 1 job serial quota to project following formal statutory cancellation. | None (Append-Only Ledger) |
| `disbursement.entitlement_ledger` | `delta_type` | `REVERSAL_AREA` | Reversal of Area Consumption | Restores landholder acreage balance following voided nomination docket. | None (Append-Only Ledger) |
| `disbursement.form_d_ledger` | `state` | `executed` | Permanent Hash-Chained Entry | Immutable payment transaction sealed in cryptographic ledger (BR-6). | `reversed` (via compensating entry) |
| `disbursement.form_d_ledger` | `state` | `reversed` | Ledger Reversal Recorded | Compensating transaction appended; original hash chain remains intact (BR-6). | None (Terminal) |
| `disbursement.form_d_ledger` | `reconciliation_status`| `MATCHED` | Bank Statement Reconciled | Bank MT940 statement matches internal debit reference down to the paisa. | None (Terminal) |
| `disbursement.form_d_ledger` | `reconciliation_status`| `DISCREPANCY` | Bank Statement Mismatch | Variance discovered between internal payment order amount and bank statement debit. | `MATCHED` |
| `disbursement.workflow_freeze` | `status` | `ACTIVE` | Active Statutory Freeze | Workflow progression blocked across linked module until freeze expiry or order lift. | `EXPIRED`, `LIFTED` |
| `disbursement.workflow_freeze` | `status` | `EXPIRED` | Freeze Window Expired | Statutory window elapsed (e.g. 21 days passed post-publication with zero objections). | None (Workflow Unblocked) |
| `disbursement.workflow_freeze` | `status` | `LIFTED` | Injunction Lifted | Injunction formally lifted by Court order; workflow resumed. | None (Workflow Unblocked) |
| `disbursement.workflow_freeze` | `freeze_type` | `STATUTORY_WINDOW_21D` | 21-Day Publication Freeze | Mandatory 21-day public notice freeze before nominee appointment execution. | `EXPIRED` |
| `disbursement.workflow_freeze` | `freeze_type` | `TRIBUNAL_INJUNCTION` | Court Injunction Freeze | Stay order issued by High Court or District Land Acquisition Tribunal. | `LIFTED` |
| `disbursement.workflow_freeze` | `freeze_type` | `GRIEVANCE_HOLD` | Formal Grievance Investigation | Administrative freeze triggered by registered citizen grievance in Module 3. | `LIFTED` |
| `disbursement.workflow_freeze` | `freeze_type` | `AREA_OFFICE_LOCK` | Administrative Audit Lock | Lock imposed by Area General Manager pending internal audit investigation. | `LIFTED` |
| `disbursement.annuity_schedule` / `annuity_installment` | `status` | `PENDING` / `DUE` / `PAID` / `FAILED` / `CANCELLED` | Recurring Annuity States | Tracks lifecycle of monthly subsistence annuity installments paid to displaced raiyats. | None (Dynamic) |

---

#### 3.8.9 Schema: `employment` (Nominee Pooling, Verification & Atomic Appointment)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `employment.nominee_pool` | `status` | `FORMING` | Nominee Pool Forming | Landowners pledging khatian shares. Cumulative acreage is $<2.0000$ acres. | `THRESHOLD_MET`, `CANCELLED` |
| `employment.nominee_pool` | `status` | `THRESHOLD_MET` | Threshold Satisfied ($\ge 2.0000$) | Pooled acreage $\ge 2.0000$ acres. Unlocks "Apply for Employment" button. | `APPLICATION_SUBMITTED`, `CANCELLED` |
| `employment.nominee_pool` | `status` | `APPLICATION_SUBMITTED`| Form-V Application Linked | Nominee submitted statutory Form-V application; pool locked against alterations. | `CONSUMED`, `FORMING` |
| `employment.nominee_pool` | `status` | `CONSUMED` | Permanently Consumed | Nominee appointed via atomic procedure. Entitlements burned in ledger (BR-10). | None (Terminal) |
| `employment.nominee_pool` | `status` | `CANCELLED` | Voluntarily Cancelled | Dissolved prior to application submission; share pledges released back to raiyats. | None (Terminal) |
| `employment.nominee_pool` | `status` | `REVOKED` | Revoked by Land Cell | Pool revoked due to forged consent documents or fraudulent khatian shares. | None (Terminal) |
| `employment.nominee_pool_contribution` | `status` | `ACTIVE` | Active Share Pledge | Share actively contributed to the pool; protected against double-pooling (BR-2). | `CONSUMED`, `REVOKED` |
| `employment.nominee_pool_contribution` | `status` | `CONSUMED` | Permanently Consumed | Pledged share burned into permanent employment ledger; barred from monetary payout. | None (Terminal) |
| `employment.nominee_pool_contribution` | `status` | `REVOKED` | Pledge Revoked | Landholder withdrew share prior to Form-V application submission. | None (Terminal) |
| `employment.nominee_pool_contribution` | `nomination_source` | `PORTAL` | Citizen Portal Pledge | Contributed online by landholder using mobile OTP verification and digital signature. | None (Static) |
| `employment.nominee_pool_contribution` | `nomination_source` | `ASSISTED` | Facilitation Counter Pledge | Contributed at Colliery facilitation counter with physical biometric verification. | None (Static) |
| `employment.nominee_pool_contribution` | `nomination_source` | `INTERNAL` | Internal Registry Upload | Migrated from historical physical nominee pooling registers. | None (Static) |
| `employment.application` | `state` | `POOLING` | Pooling in Progress | Candidate nominated; pool formation underway ($A_{\text{pooled}} < 2.0000$ acres). | `THRESHOLD_MET`, `REJECTED` |
| `employment.application` | `state` | `THRESHOLD_MET` | Quota Threshold Met | $\ge 2.0000$ acres achieved with zero revoked contributions. Form-V intake unlocked. | `FORM_V_SUBMITTED`, `POOLING` |
| `employment.application` | `state` | `FORM_V_SUBMITTED` | Form-V Application Filed | Candidate filed educational certificates, birth certificate, and Form-XXIII counselling. | `UNIT_VERIFICATION`, `REJECTED` |
| `employment.application` | `state` | `UNIT_VERIFICATION` | Colliery Unit Scrutiny | Colliery Land Cell verifies candidate bio-data, landholder pedigree, and ECL witnesses. | `AREA_VERIFICATION`, `REJECTED` |
| `employment.application` | `state` | `AREA_VERIFICATION` | Area Screening Committee | Area Committee scrutinizes age, educational eligibility, and land possession status. | `HQ_SCREENING`, `UNIT_VERIFICATION`, `REJECTED` |
| `employment.application` | `state` | `HQ_SCREENING` | HQ Screening Committee | Operating HQ Personnel/L&RE Officers review candidate against sanctioned quota. | `WEBSITE_PUBLICATION`, `AREA_VERIFICATION` |
| `employment.application` | `state` | `WEBSITE_PUBLICATION` | 21-Day Public Notice | Candidate list gazetted on ECL website. Triggers mandatory 21-day freeze window. | `APPOINTED`, `REJECTED` |
| `employment.application` | `state` | `APPOINTED` | Appointment Executed | `employment.appoint_nominee()` executed. Serial code (`JOB/...`) minted and locked. | None (Terminal) |
| `employment.application` | `state` | `REJECTED` | Application Rejected | Rejected for non-compliance (e.g. over-age, female counselling missing, or quota full). | None (Terminal) |
| `employment.application` | `nominee_gender` | `M` / `F` / `T` | Nominee Gender | If female (`F`), Gate 5 enforces mandatory Form-XXIII family counselling sign-off. | None (Static) |
| `employment.application` | `nominee_category` | `General` / `SC` / `ST` / `OBC-A` / `OBC-B` | Caste Quota Category | Evaluated against CIL affirmative employment regulations and roster tracking. | None (Static) |

---

#### 3.8.10 Schema: `public` (Workflow Spine, Document Engine, Enterprise Users & Milestones)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `public.process` | `flow_code` | `LAND_SCHEDULE_CBA` | CBA Acquisition Gazette Flow | 23-state Central statutory gazette staircase machine ($S.4 \to S.7 \to S.9 \to S.11$). | None (Flow Engine) |
| `public.process` | `flow_code` | `LAND_SCHEDULE_DP` | Direct Purchase Flow | 19-state commercial direct negotiation and registered sale deed machine. | None (Flow Engine) |
| `public.process` | `flow_code` | `LAND_SCHEDULE_RFCTLARR` | RFCTLARR State Acquisition | 18-state District Collector acquisition flow under RFCTLARR Act 2013. | None (Flow Engine) |
| `public.process` | `flow_code` | `FORM_I_CLAIM` | Form-I Claim Scrutiny Flow | 8-state citizen intake, cadastral tally matching, and title scrutiny flow. | None (Flow Engine) |
| `public.process` | `flow_code` | `COMPENSATION_PAYROLL` | Land Compensation Payroll | 8-state compensation roll, finance vetting, and award publication flow. | None (Flow Engine) |
| `public.process` | `flow_code` | `COMPENSATION_PAYROLL_DP`| Direct Purchase Payroll | 5-state negotiated purchase valuation and Area Purchase Committee flow. | None (Flow Engine) |
| `public.process` | `flow_code` | `POSSESSION` | Physical Land Possession | 9-state DGPS survey demarcation and Form-IV certificate handover flow. | None (Flow Engine) |
| `public.process` | `flow_code` | `PAF_CENSUS` / `PAF_FAMILY` | PAF Socioeconomic Census | 4-state Project Affected Family survey and digital census locking flow. | None (Flow Engine) |
| `public.process` | `flow_code` | `RNR_PAYROLL` | R&R Asset Payroll Flow | 8-state structural asset valuation and resettlement allowance flow. | None (Flow Engine) |
| `public.process` | `flow_code` | `RNR_ALLOTMENT` | R&R Colony Plot Allotment | Resettlement colony plot lottery and 99-year perpetual lease allotment flow. | None (Flow Engine) |
| `public.process` | `flow_code` | `DISBURSEMENT` | Financial Disbursement Flow | 6-state payment order banking convergence, RTGS execution, and reconciliation. | None (Flow Engine) |
| `public.process` | `flow_code` | `EMPLOYMENT_APP` | Nominee Employment Flow | 9-state land pooling, multi-tier vetting, website publication, and appointment. | None (Flow Engine) |
| `public.workflow_action` | `action` | `FORWARD` | Forward to Next Stage | Progresses entity state forward along compile-time typed workflow graph. | Valid next step |
| `public.workflow_action` | `action` | `RETURN` | Return to Previous Stage | Returns docket for correction; invalidates intermediate document signatures (DEC-40). | Valid previous step |
| `public.workflow_action` | `action` | `REJECT` | Terminate & Reject | Permanently rejects docket due to fatal statutory non-compliance. | None (Terminal) |
| `public.workflow_action` | `action` | `CLAIM` | Claim Ownership / Task | Operator claims ownership of task lock under exclusive row locking. | None (Lock Acquired) |
| `public.workflow_action` | `action` | `RELEASE` | Release Task Ownership | Operator releases task lock back to pooled role queue. | None (Lock Released) |
| `public.workflow_action` | `action` | `FREEZE` | Impose Statutory Freeze | Imposes statutory freeze window on workflow entity (e.g. 21-day notice). | Valid unfreeze |
| `public.workflow_action` | `action` | `UNFREEZE` | Lift Statutory Freeze | Lifts freeze window following statutory expiry or court injunction dismissal. | Forward progression |
| `public.workflow_action` | `action` | `SEAL` | Seal Dossier Permanently | Seals document template instance or award docket against future mutations (DEC-9). | None (Terminal) |
| `public.workflow_action` | `action` | `PUBLISH_NOTICE` | Publish Public Notice | Publishes public notice on official website or gazette notice board. | None (Public Notice) |
| `public.workflow_action` | `action` | `APPOINT` | Execute Appointment | Executes atomic appointment procedure and locks project employment quota. | None (Terminal) |
| `public.document_instance` | `status` | `DRAFT` | Draft Document Workspace | Initial interactive document instance drafted from active template. | `QUEUED`, `VOIDED` |
| `public.document_instance` | `status` | `QUEUED` | Queued for Background Render | Ingestion queued for Chromium headless PDF or Docx templater background generation. | `GENERATING`, `DRAFT` |
| `public.document_instance` | `status` | `GENERATING` | Actively Rendering | Document generator service compiling data bindings and barcode/QR injections. | `COMPLETED`, `FAILED` |
| `public.document_instance` | `status` | `COMPLETED` | Generated & Signable | Output PDF/Docx rendered in object storage. Ready for multi-tier attestation. | `SEALED`, `VOIDED` |
| `public.document_instance` | `status` | `FAILED` | Generation Failed | Template syntax error or missing variable binding during rendering. | `DRAFT` (re-try) |
| `public.document_instance` | `status` | `VOIDED` | Revoked & Invalidated | Invalidated following workflow docket return; signatures revoked (M73). | None (Terminal) |
| `public.document_instance` | `status` | `SEALED` | Permanently Sealed | Final statutory document sealed with cryptographic SHA-256 hash. Mutability barred. | None (Terminal) |
| `public.document_instance` | `pdf_status` | `PENDING` / `GENERATING` / `COMPLETED` / `FAILED` | PDF Engine State | Real-time state of headless Chromium PDF generation worker. | None (Dynamic) |
| `public.document_template` | `status` | `DRAFT` | Draft Template Design | Document template layout and mustache variables being drafted in workspace. | `PUBLISHED` |
| `public.document_template` | `status` | `PUBLISHED` / `ACTIVE` | Active Statutory Template | Active in production; available for generating statutory forms and dockets. | `ARCHIVED`, `INACTIVE` |
| `public.document_template` | `status` | `ARCHIVED` / `INACTIVE` | Deprecated Template | Replaced by updated statutory form revision; existing instances remain readable. | None (Historical) |
| `public.document_template` | `category` | `ACQUISITION` / `CLAIMS` / `COMPENSATION` / `POSSESSION` / `RNR` / `EMPLOYMENT` / `PAF` / `DISBURSEMENT` | Template Categories | Canonical module associations for automated form resolution. | None (Static) |
| `public.document_template_signature` | `signature_level` | `PREPARER` / `SURVEYOR` / `CHECKER` / `APPROVER` / `SANCTIONER` / `AREA_GM` / `DIRECTOR` / `CMD` | Attestation Levels | Hierarchy of required digital endorsements enforcing 4-eye / multi-signature compliance. | None (Static Config) |
| `public.document_audit_log` | `action` | `CREATED` / `GENERATED` / `VIEWED` / `DOWNLOADED` / `SIGNED` / `VOIDED` / `REVIEWED` / `RESTORED` | Document Engine Audit | Comprehensive lifecycle audit trail capturing every interaction with statutory forms. | None (Immutable Log) |
| `public.file_record` | `is_active` | `true` / `false` | Storage Active Flag | Soft-delete flag preserving historical document attachment records. | None (Storage Trait) |
| `public.file_version` | `storage_provider`| `LOCAL` / `S3` / `MINIO` | Storage Backends | Object storage target for permanent encrypted statutory PDF and docx artifacts. | None (Storage Trait) |
| `public.checklist_submission` | `status` | `DRAFT` | Checklist Intake | Operator uploading mandatory statutory attachments and signing declarations. | `SUBMITTED` |
| `public.checklist_submission` | `status` | `SUBMITTED` | Submitted for Verification | Submitted to scrutiny committee; automated system checks executing. | `SATISFIED`, `REJECTED` |
| `public.checklist_submission` | `status` | `SATISFIED` | Fully Satisfied | 100% of mandatory rules satisfied; satisfies workflow transition guard (DEC-9). | None (Workflow Unblocked) |
| `public.checklist_submission` | `status` | `REJECTED` | Deficient Checklist | Returned due to missing mandatory attachments or failing system invariants. | `DRAFT` (re-try) |
| `public.entity_flag` | `flag_type` | `BLOCKING` | Hard Blocker Gate | Halts workflow progression until flag is formally investigated and resolved. | None (Enforcement) |
| `public.entity_flag` | `flag_type` | `WARNING` | Informational Warning | Flags variance (e.g. minor name spelling deviation) without halting workflow. | None (Enforcement) |
| `public.entity_flag` | `flag_type` | `AUDIT` | Post-Sanction Audit Tag | Marks docket for mandatory post-facto internal audit sampling. | None (Enforcement) |
| `public.entity_flag` | `status` | `ACTIVE` | Active Flag | Active impediment or advisory attached to domain entity. | `RESOLVED`, `WAIVED` |
| `public.entity_flag` | `status` | `RESOLVED` | Formally Resolved | Flag cleared with recorded justification and authorized officer sign-off. | None (Terminal) |
| `public.entity_flag` | `status` | `WAIVED` | Competent Authority Waiver | Waived by General Manager under recorded statutory discretionary power. | None (Terminal) |
| `public.outbox_events` | `status` | `PENDING` | Awaiting Outbox Relay | Transactional outbox event queued for reliable asynchronous dispatch. | `PROCESSING`, `FAILED` |
| `public.outbox_events` | `status` | `PROCESSING` | Actively Relaying | EventDispatcher actively delivering payload to message bus or BullMQ worker. | `PROCESSED`, `FAILED` |
| `public.outbox_events` | `status` | `PROCESSED` / `DELIVERED` | Successfully Relayed | Dispatched and confirmed by downstream subscribers with zero message loss. | None (Terminal) |
| `public.outbox_events` | `status` | `FAILED` | Dispatch Failed | Delivery failed after retry threshold; dead-letter alert raised. | `PENDING` (manual retry) |
| `public.outbox_events` | `access_mode` | `user` / `system` | Outbox Originator Mode | Distinguishes human operator actions from automated database trigger dispatches. | None (Static) |
| `public.outbox_events` | `event_name` | `FILE_UPLOADED` / `CHECKLIST_UPDATED` / `FILE_ASSIGNED` / `SECTION_COMPLETED` / `COST_CALC_SUBMITTED` / `PAF_SUBMITTED` / `USER_LOGIN_OTP` / `CLAIM_APPROVED` / `CHECKLIST_STAGE_SATISFIED` / `GENERIC_OTP_REQUESTED` / `DOCUMENT_VOIDED` | Event Registry | Authoritative catalog of domain events published across the application event bus. | None (Static) |
| `public.background_job` | `status` | `QUEUED` / `PROCESSING` / `COMPLETED` / `FAILED` / `CANCELLED` | Background Job States | Governed by `JobDispatcherService` (in-process in dev, BullMQ/Redis in prod). | None (Dynamic) |
| `public.notification_template` / `notification_log` | `channel` | `SMS` / `EMAIL` / `IN_APP` | Notification Channels | Statutory delivery mechanisms for sending claim and appointment alerts. | None (Static) |
| `public.notification_log` | `status` | `PENDING` / `DELIVERED` / `READ` / `FAILED` | Notification Delivery | End-to-end receipt tracking for citizen mobile SMS and officer system notifications. | None (Dynamic) |
| `public.sys_config` | `category` | `NOTIFICATIONS` / `SYSTEM` / `AUTHENTICATION` / `UPLOAD` / `WORKFLOW` | Config Domain Categories | Groupings for validated enterprise configuration values. | None (Static) |
| `public.sys_config` | `type` | `BOOLEAN` / `STRING` / `NUMBER` / `JSON` | Primitive Data Types | Enforces strong typing on dynamic system configuration settings. | None (Static) |
| `public.user` | `status` | `ACTIVE` | Active Enterprise User | Authorized enterprise staff member permitted to log in and claim workflow tasks. | `SUSPENDED`, `INACTIVE` |
| `public.user` | `status` | `SUSPENDED` | Account Suspended | Temporarily disabled pending administrative inquiry or disciplinary review. | `ACTIVE`, `INACTIVE` |
| `public.user` | `status` | `INACTIVE` | Account Deactivated | Former employee (transferred, retired, or resigned). Authentication barred. | None (Terminal) |
| `public.user` | `status` | `UNVERIFIED` | Initial Invitation | User account provisioned; pending initial password setup and mobile OTP pairing. | `ACTIVE` |
| `public.user_org_scope` | `scope_level` | `UNIT` | Colliery Unit Office | Operational scope bounded to a single colliery mine (e.g. Unit Surveyor, Colliery Manager). | None (Static Scope) |
| `public.user_org_scope` | `scope_level` | `AREA` | Area Administrative Office | Operational scope spanning all mines in an Area (e.g. Area Land Officer, Area GM). | None (Static Scope) |
| `public.user_org_scope` | `scope_level` | `HQ` | Corporate Headquarters | Corporate scope spanning entire subsidiary (operating officers of L&RE and GM L&RE). | None (Static Scope) |
| `public.auth_session` | `is_revoked` | `false` | Active Session Cookie | Valid enterprise JWT session cookie active in browser. | `true` (logout / expiry) |
| `public.auth_session` | `is_revoked` | `true` | Session Revoked | Logged out or revoked by security administrator. Prevents session replay. | None (Terminal) |
| `public.manual_milestone` | `milestone_type` | `DIRECTOR_CONSENT` | Functional Director Consent | Written offline approval from Director (Technical) or Director (Personnel). | None (Milestone) |
| `public.manual_milestone` | `milestone_type` | `CMD_SANCTION` | CMD Sanction Order | Formal administrative sanction signed by Chairman & Managing Director. | None (Milestone) |
| `public.manual_milestone` | `milestone_type` | `BOARD_RESOLUTION` | Corporate Board Resolution | Formal sanction minute approved during ECL/CIL Corporate Board meeting. | None (Milestone) |
| `public.manual_milestone` | `milestone_type` | `GAZETTE_PUBLICATION` | Official Gazette Notification| Printed notification published in Gazette of India (e.g. S.4, S.7, S.9, S.11). | None (Milestone) |
| `public.manual_milestone` | `milestone_type` | `S4_NOTIFICATION` | CBA Section 4 Gazette | Notification of intention to prospect for coal. First statutory step in CBA acquisition. | None (Milestone) |
| `public.manual_milestone` | `milestone_type` | `S7_NOTIFICATION` | CBA Section 7 Gazette | Notification of intention to acquire land or rights in land. Blocks unapproved construction. | None (Milestone) |
| `public.manual_milestone` | `milestone_type` | `S9_DECLARATION` | CBA Section 9 Gazette | Statutory declaration of acquisition. Cuts off property rights; unlocks Form-I intake. | None (Milestone) |
| `public.manual_milestone` | `milestone_type` | `S11_VESTING` | CBA Section 11 Gazette | Central Government order transferring acquired land and vesting title in ECL. | None (Milestone) |
| `public.manual_milestone` | `milestone_type` | `S19_DECLARATION` | RFCTLARR Section 19 Award | Collector publication declaring acquisition award under RFCTLARR Act 2013. | None (Milestone) |
| `public.manual_milestone` | `milestone_type` | `DEED_REGISTRATION` | Registered Sale/Lease Deed | Final conveyance deed executed and registered before District Sub-Registrar. | None (Milestone) |
| `public.manual_milestone` | `milestone_type` | `FORM_IV_POSSESSION` | Form-IV Handover Certificate| Physical land occupancy certificate signed jointly with District Collector. | None (Milestone) |
| `public.manual_milestone` | `milestone_type` | `AWARD_PUBLICATION` | Award Determination Notice | Formal notice of compensation award determination published for raiyats. | None (Milestone) |
| `public.manual_milestone` | `milestone_type` | `APPOINTED` | Appointment Order Milestone | Formal appointment letter issued to nominee following 21-day notice expiry. | None (Milestone) |
| `public.manual_milestone` | `outcome` | `SANCTIONED` / `APPROVED` | Milestone Satisfied | Physical document scrutinized; milestone satisfied; unblocks workflow progression. | None (Terminal) |
| `public.manual_milestone` | `outcome` | `RETURNED_WITH_REMARKS` | Returned for Clarification | Milestone rejected due to defective reference number, missing date, or blurred PDF. | `SANCTIONED` (re-try) |
| `public.manual_milestone` | `outcome` | `REJECTED` | Milestone Disallowed | Proposed sanction formally rejected by competent authority. | None (Terminal) |
| `public.manual_milestone` | `outcome` | `WITHDRAWN` | Voluntarily Withdrawn | Milestone submission withdrawn prior to approval determination. | None (Terminal) |
| `public.timeline_event` | `event_category` | `SIGNATURE` / `TRANSITION` / `SUBMISSION` / `MILESTONE` / `SYSTEM` | Visual Timeline Categories | Groupings for rendering comprehensive colliery project audit trails in the UI. | None (Visual Trait) |

---

#### 3.8.11 Schema: `audit` (Immutable Enterprise Security & Activity Streams)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `audit.application_log` | `level` | `INFO` | Standard Operational Event | Routine business operations, API requests, and successful state transitions. | None (Immutable Log) |
| `audit.application_log` | `level` | `WARN` | System Warning | Non-blocking issues (e.g. slow query performance, retryable third-party API timeout). | None (Immutable Log) |
| `audit.application_log` | `level` | `ERROR` | Application Error | Handled exceptions, validation failures, or rejected workflow operations. | None (Immutable Log) |
| `audit.application_log` | `level` | `FATAL` | Critical System Error | Unhandled process crash, database connection drop, or encryption key failure. | None (Immutable Log) |
| `audit.application_log` | `level` | `DEBUG` | Detailed Debug Trace | Diagnostic trace telemetry for troubleshooting dev/staging environments. | None (Immutable Log) |
| `audit.activity_log` | `action` | `CREATE` / `UPDATE` / `DELETE` | CRUD Entity Mutations | Captures table, entity ID, actor identity, IP address, and before/after JSON diffs. | None (Immutable Log) |
| `audit.activity_log` | `action` | `SUBMIT` / `APPROVE` / `REJECT` / `VERIFY` | Workflow Action Logging | Captures business approvals, rejections, and multi-tier endorsements across modules. | None (Immutable Log) |
| `audit.activity_log` | `action` | `LOGIN` / `LOGOUT` | Session Access Events | Captures enterprise user session starts and terminations with client user-agent strings. | None (Immutable Log) |
| `audit.security_event` | `event_type` | `LOGIN_SUCCESS` | Successful Authentication | Enterprise officer successfully authenticated via password and 2FA. | None (Immutable Event) |
| `audit.security_event` | `event_type` | `LOGIN_FAILED` | Authentication Failure | Bad password or invalid username. Multiple triggers account lock. | None (Immutable Event) |
| `audit.security_event` | `event_type` | `PASSWORD_RESET` | Credential Change | User initiated password reset via verified email OTP. | None (Immutable Event) |
| `audit.security_event` | `event_type` | `UNAUTHORIZED_ACCESS_ATTEMPT` | RBAC Security Breach | User attempted action outside granted `hasPermission` or `user_org_scope` bounds. | None (Immutable Event) |
| `audit.security_event` | `event_type` | `TOKEN_EXPIRED` | Session Token Expired | Session TTL elapsed; user redirected to login. | None (Immutable Event) |
| `audit.security_event` | `event_type` | `SENSITIVE_DATA_EXPORT` | PII / Valuation Export | Officer exported landowner PANs, Aadhaar hashes, or bank accounts to CSV/Excel. | None (Immutable Event) |
| `audit.security_event` | `event_type` | `PAYROLL_SEALED` | Compensation Award Sealed | Permanent award number minted; payroll docket locked against modifications. | None (Immutable Event) |
| `audit.security_event` | `event_type` | `LEDGER_REVERSAL_TRIGGERED` | Compensating Ledger Entry | Inverted delta appended to Form-D or entitlement ledger following payment cancellation. | None (Immutable Event) |
| `audit.security_event` | `event_type` | `XOR_BREACH_ATTEMPT` | BR-2 Entitlement Violation | Attempted to pledge share to nominee pool that was already compensated monetarily. | None (Immutable Event) |
| `audit.security_event` | `event_type` | `QUOTA_OVERDRAW_BLOCKED`| Over-Quota Appointment Block | Blocked appointment transaction that exceeded project sanctioned employment limit. | None (Immutable Event) |
| `audit.security_event` | `severity` | `LOW` | Routine Informational | Standard login, profile view, or low-risk operational update. | None (Static) |
| `audit.security_event` | `severity` | `MEDIUM` | Warning / Threshold Event | Repeated failed login attempts, password change, or session timeout. | None (Static) |
| `audit.security_event` | `severity` | `HIGH` | Potential Breach Event | Unauthorized RBAC access attempt or bulk PII data export. | None (Static) |
| `audit.security_event` | `severity` | `CRITICAL` | Statutory / Ledger Breach | Quota overdraw, XOR burn violation, or hash-chain tampering attempt. | None (Static) |
| `audit.signed_url_log` | `purpose` | `VIEW` / `DOWNLOAD` / `UPLOAD` / `PRINT` | Storage URL Purpose | Justification for generating short-lived pre-signed AWS S3 / MinIO storage URLs. | None (Static) |
| `audit.signed_url_log` | `action` | `GENERATED` / `ACCESSED` / `EXPIRED` | Signed URL Lifecycle | Tracks creation, client consumption, and expiration of pre-signed URLs. | None (Static) |

---

#### 3.8.12 Schema: `citizen` (Public Portal Identity, Accounts & DPDP Act Consents)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `citizen.account` | `status` | `ACTIVE` | Active Citizen Account | Citizen authenticated via mobile OTP. Permitted to file claims and view awards. | `SUSPENDED`, `LOCKED` |
| `citizen.account` | `status` | `SUSPENDED` | Temporarily Suspended | Account held for administrative identity re-verification. | `ACTIVE`, `LOCKED` |
| `citizen.account` | `status` | `LOCKED` | Account Locked | Locked after exceeding maximum failed OTP attempts or fraud alert. | `ACTIVE` (after unlock) |
| `citizen.account` | `kyc_status` | `PENDING` | KYC Verification Pending | Mobile verified; PAN and Aadhaar identity details pending verification. | `VERIFIED`, `MANUAL`, `REJECTED` |
| `citizen.account` | `kyc_status` | `VERIFIED` | KYC Verified | Identity matched against State Land Records of Rights (RoR). Unlocks claim filing. | None (Terminal) |
| `citizen.account` | `kyc_status` | `MANUAL` | Manual Verification Required | Minor name spelling variance requiring colliery officer manual document review. | `VERIFIED`, `REJECTED` |
| `citizen.account` | `kyc_status` | `REJECTED` | KYC Rejected | Identity rejected due to counterfeit identification document or invalid Aadhaar. | `PENDING` (upon re-try) |
| `citizen.consent` | `consent_type` / `purpose` | `KYC_AND_CLAIM_SUBMISSION` | Claim Processing Consent | Explicit consent for Aadhaar/PAN verification and land claim processing under DPDP Act. | None (Static) |
| `citizen.consent` | `consent_type` / `purpose` | `AADHAAR_VERIFICATION` | UIDAI Aadhaar Verification | Explicit consent to perform biometric or OTP verification through UIDAI gateway. | None (Static) |
| `citizen.consent` | `consent_type` / `purpose` | `BANK_DISBURSEMENT` | Direct Benefit Transfer Consent | Consent to share bank account details with PFMS / RTGS corporate banking gateway. | None (Static) |
| `citizen.consent` | `status` | `GRANTED` | Consent Granted | Valid digital consent given by citizen; stamped with timestamp, IP, and policy version. | `REVOKED`, `EXPIRED` |
| `citizen.consent` | `status` | `REVOKED` | Consent Revoked | Citizen formally withdrew data processing consent under DPDP Act Section 6. | None (Terminal) |
| `citizen.consent` | `status` | `EXPIRED` | Consent Expired | Consent validity expired following statutory retention window expiration. | `GRANTED` (re-consent) |
| `citizen.session` | `status` | `ACTIVE` / `EXPIRED` / `TERMINATED` | Citizen Portal Session | Tracks 24-hour cookie session lifecycle for authenticated public citizens. | None (Dynamic) |

---

#### 3.8.13 Schema: `edx` (External Data Exchange & Statutory Valuation Certificates)

| Schema.Table | Column | Code / Value | Human Meaning | Business Invariant & Lifecycle Impact | Valid Next States |
|---|---|---|---|---|---|
| `edx.exchange` | `status` | `DISPATCHED` | Exchange Request Dispatched | Formal requisition packet dispatched to external department (Revenue, Forest, Legal). | `RECORDED`, `CANCELLED` |
| `edx.exchange` | `status` | `RECORDED` | Statutory Response Received | External certificate received, vetted, and sealed with official dispatch reference. | None (Workflow Unblocked) |
| `edx.exchange` | `status` | `CANCELLED` | Exchange Cancelled | Requisition cancelled due to proposal realignment or duplicate inquiry. | None (Terminal) |
| `edx.exchange` | `exchange_type` | `STATE_REVENUE_VALUATION` | State Revenue Circle Rates | Requisition for official Mouza Circle Rates and land valuation from District Sub-Registrar. | None (Static) |
| `edx.exchange` | `exchange_type` | `DISTRICT_COLLECTOR_CIRCLE_RATE`| Collector Assessment Order | Requisition for land acquisition market assessment order under RFCTLARR Act 2013. | None (Static) |
| `edx.exchange` | `exchange_type` | `FOREST_DEPARTMENT_VALUATION` | Forest NPV Assessment | Requisition for Forest Net Present Value (NPV) and compensatory afforestation costs. | None (Static) |
| `edx.exchange` | `exchange_type` | `LEGAL_TITLE_SEARCH` | Advocate Title Search | Formal 30-year non-encumbrance search conducted by empaneled colliery advocate. | None (Static) |
| `edx.exchange` | `exchange_type` | `SUB_REGISTRAR_ENCUMBRANCE` | Sub-Registrar Search Report | Certified non-encumbrance search report from District Sub-Registrar Office. | None (Static) |
| `edx.valuation_certificate` | `certificate_type` | `STATE_REVENUE_VALUATION` | State Revenue Circle Rate | Formal circle rate schedule issued by District Sub-Registrar. | None (Static) |
| `edx.valuation_certificate` | `certificate_type` | `DISTRICT_COLLECTOR_CIRCLE_RATE`| District Collector Rate | Official circle rate notification for land compensation calculation. | None (Static) |
| `edx.valuation_certificate` | `certificate_type` | `FOREST_DEPARTMENT_VALUATION` | Forest NPV Valuation | Forest Department valuation certificate for compensatory afforestation. | None (Static) |
| `edx.valuation_certificate` | `certificate_type` | `PWD_PLINTH_RATE_INDEX` | PWD Plinth Rate Index | State Public Works Department schedule for structural asset valuation. | None (Static) |
| `edx.valuation_certificate` | `certificate_type` | `AGRICULTURE_DIRECTORATE_CROP_COMPENSATION`| Crop / Tree Valuation Rate | Directorate of Agriculture schedule for standing timber, fruit, and crop compensation. | None (Static) |
| `edx.valuation_certificate` | `status` | `DRAFT` | Certificate Intake | Valuation certificate intake drafted by surveyor. | `ISSUED` |
| `edx.valuation_certificate` | `status` | `ISSUED` | Formally Issued | Certificate issued with external reference number, seal, and issuing officer sign-off. | `VERIFIED` |
| `edx.valuation_certificate` | `status` | `VERIFIED` | Verified & Linked | Vetted by Area Land Officer and linked to compensation payroll valuation lines. | `SUPERSEDED`, `EXPIRED` |
| `edx.valuation_certificate` | `status` | `SUPERSEDED` | Superseded by Revised Rate | Replaced by updated or re-assessed valuation order. | None (Terminal) |
| `edx.valuation_certificate` | `status` | `EXPIRED` | Certificate Expired | Validity period expired (e.g. circle rates superseded by annual revision). | `DRAFT` (fresh intake) |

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

### 4.6 Mathematical Calculation Closure & Cross-Table Arithmetic Invariant Triggers

The database engine executes automated pre- and post-operation triggers to eliminate calculation drift, rounding divergence, and arithmetic inconsistencies between child line items, parent aggregate headers, and statutory project quotas.

#### `claims.trg_sync_form_i_claim_plots_sync`
- **Trigger**: `trg_form_i_claim_plots_sync` AFTER INSERT OR UPDATE OF `own_share_acres` OR DELETE ON `claims.form_i_claim_plot`.
- **Target Table**: `claims.form_i_claim_plot` $\to$ synchronizes `claims.form_i_claim`.
- **Business Invariant**: Parent-Child Cadastral Acreage Calculation Closure.
- **Step-by-Step Logic**:
  1. Identifies the affected claim ID (`COALESCE(NEW.form_i_claim_id, OLD.form_i_claim_id)`).
  2. Computes the exact aggregate sum of parcel shares claimed:
     $$A_{\text{total}} = \sum_{\text{plots}} \text{own\_share\_acres}$$
  3. Updates parent header `claims.form_i_claim(own_share_acres)` if `own_share_acres IS NULL` or $| \text{own\_share\_acres} - A_{\text{total}} | > 0.0001\text{ Ac}$.
  4. Eliminates calculation drift or rounding disparities between itemized parcel shares and the claim intake header.

#### `acquisition.chk_cross_proposal_plot_capacity()`
- **Trigger**: `trg_cross_proposal_plot_capacity` BEFORE INSERT OR UPDATE OF `plot_id`, `to_be_acquired_area`, `acq_status`, `del_ts` ON `acquisition.plot_schedule`.
- **Target Table**: `acquisition.plot_schedule`.
- **Business Invariant**: Multi-Proposal Cadastral Capacity Ceiling (BR-9 / BR-30).
- **Step-by-Step Logic**:
  1. Filters active parcel schedules (`del_ts IS NULL AND acq_status NOT IN ('CANCELLED', 'WITHDRAWN', 'CLOSED', 'DROPPED')`).
  2. Queries the cadastral plot's gross RoR area $T$ from `master.land_plot(total_ror_area)`.
  3. Sums all scheduled acquisition areas for that physical `plot_id` across **ALL** active proposals in the database:
     $$A_{\text{scheduled}} = \sum_{\text{proposals}} \text{to\_be\_acquired\_area}$$
  4. If $(A_{\text{scheduled}} + \text{NEW.to\_be\_acquired\_area}) > (T + 0.0001\text{ Ac})$, aborts the transaction with:
     `Cross-Proposal Over-Acquisition Violation (BR-9/BR-30): Total scheduled acquisition across all proposals (% Ac) exceeds gross plot area (% Ac) on plot_id %`.
  5. Prevents overlapping proposals from double-purchasing or over-acquiring the same cadastral parcel.

#### `disbursement.chk_project_job_quota_limit()`
- **Trigger**: `trg_project_job_quota_limit` BEFORE INSERT OR UPDATE OF `delta_type`, `proj_cd` ON `disbursement.entitlement_ledger`.
- **Target Table**: `disbursement.entitlement_ledger`.
- **Business Invariant**: BR-7 (Sanctioned Project Employment Quota Hard Backstop).
- **Step-by-Step Logic**:
  1. Fires whenever a permanent ledger row is written with `delta_type = 'JOB_CONSUMED'`.
  2. Queries the statutory sanctioned quota $Q$ from `master.project(proj_cd).total_emp_sanctioned`.
  3. Counts all previously committed `JOB_CONSUMED` records for that project:
     $$N_{\text{consumed}} = \text{COUNT}(*) \quad \text{WHERE } \text{proj\_cd} = \text{NEW.proj\_cd} \land \text{delta\_type} = \text{'JOB\_CONSUMED'}$$
  4. If $(N_{\text{consumed}} + 1) > Q$, aborts with:
     `Statutory Quota Overdraw (BR-7): Project % has % sanctioned jobs; cannot allocate job #%`.
  5. Provides a permanent database backstop preventing employment quota allocation overflows under race conditions.

#### `employment.chk_application_project_job_quota()`
- **Trigger**: `trg_chk_application_project_job_quota` BEFORE INSERT OR UPDATE OF `state`, `job_serial_no`, `proj_cd` ON `employment.application`.
- **Target Table**: `employment.application`.
- **Business Invariant**: BR-7 (Pre-Appointment Quota Enforcement).
- **Step-by-Step Logic**:
  1. Fires when an application transitions to `state = 'APPOINTED'` or is assigned a permanent `job_serial_no`.
  2. Queries `master.project(proj_cd).total_emp_sanctioned`.
  3. Counts existing appointed candidates:
     $$N_{\text{appointed}} = \text{COUNT}(*) \quad \text{WHERE } \text{proj\_cd} = \text{NEW.proj\_cd} \land (\text{state} = \text{'APPOINTED'} \lor \text{job\_serial\_no IS NOT NULL})$$
  4. If $(N_{\text{appointed}} + 1) > Q$, aborts with:
     `Statutory Employment Quota Exceeded (BR-7): Project % has % sanctioned jobs; cannot appoint candidate #%`.

#### `disbursement.chk_order_line_amount_vs_award()`
- **Trigger**: `trg_order_line_amount_vs_award` BEFORE INSERT OR UPDATE OF `amount`, `payroll_line_id`, `source_module` ON `disbursement.order_line`.
- **Target Table**: `disbursement.order_line`.
- **Business Invariant**: BR-3 (Statutory Award Payout Ceiling).
- **Step-by-Step Logic**:
  1. When an order line is linked to `source_module = 'COMPENSATION_PAYROLL'`, queries the determined statutory award $W$ from `payroll.compensation_payroll_line(total_award)` via `payroll_line_id`.
  2. If $\text{NEW.amount} > (W + 0.01)$, raises exception:
     `Statutory Award Overdraw (BR-3): Disbursement order line amount (₹%) exceeds determined compensation award (₹%) on payroll line %`.
  3. Combined with `uq_dol_once` (`UNIQUE (payroll_line_id)`), guarantees that no awardee can be disbursed more than their legally determined award amount.

#### `disbursement.chk_prevent_double_reversal()`
- **Trigger**: `trg_prevent_double_reversal` BEFORE INSERT ON `disbursement.form_d_ledger`.
- **Target Table**: `disbursement.form_d_ledger`.
- **Business Invariant**: BR-6 (Append-Only Financial Ledger Single-Reversal Invariant).
- **Step-by-Step Logic**:
  1. Inspects incoming rows where `idempotency_key LIKE 'REV:%'`.
  2. Queries `disbursement.form_d_ledger` for any existing row matching that exact reversal idempotency key.
  3. If found, raises exception:
     `Double Reversal Rejected (BR-6): Reversal entry % already exists in Form-D financial ledger`.
  4. Prevents duplicate credit reversals or accounting calculation anomalies from double-crediting balances.

#### `employment.chk_nominee_not_previously_appointed()`
- **Trigger**: `trg_nominee_candidate_not_appointed` BEFORE INSERT OR UPDATE OF `nominee_pan_hash`, `status` ON `employment.nominee_pool`.
- **Target Table**: `employment.nominee_pool`.
- **Business Invariant**: BR-1 (Early-Intake Nominee Appointment Lock).
- **Step-by-Step Logic**:
  1. Validates candidate's HMAC-SHA256 hash (`nominee_pan_hash`) on pool creation or modification.
  2. Queries `employment.application` for any existing record with that PAN hash where `state = 'APPOINTED' OR job_serial_no IS NOT NULL`.
  3. If exists, aborts immediately:
     `Statutory Invariant Violation (BR-1): Candidate with PAN hash % has already received a lifetime employment appointment and cannot be nominated in a new pool`.
  4. Prevents duplicate employment processing at the earliest possible stage (nominee intake), long before dossier compilation.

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

### 5.3 Mathematical Closure & Failed Calculation Prevention Constraints

The database engine enforces mathematical closure and non-negative boundaries across all monetary and cadastral columns using declarative PostgreSQL `CHECK` constraints, unique keys, and stored generated columns:

| Constraint Name | Target Table | Type & Expression | Calculation Protected & Invariant Enforced |
|---|---|---|---|
| `chk_cpl_mathematical_closure` | `payroll.compensation_payroll_line` | CHECK: `land_value >= 0.00 AND asset_value >= 0.00 AND solatium_amount >= 0.00 AND escalation_amount >= 0.00 AND total_award >= 0.00 AND ABS(total_award - (land_value + asset_value + solatium_amount + escalation_amount)) <= 0.02` | **Award Formula Closure**: Guarantees total award identically equals the sum of land, assets, solatium, and escalation within 2 paise tolerance. Eliminates rounding drift and manual entry discrepancies. |
| `chk_order_component_sum` | `disbursement.order` | CHECK: `total_amount >= 0.00 AND ABS(total_amount - (COALESCE(amount_land, 0.00) + COALESCE(amount_rnr, 0.00))) <= 0.02` | **Payout Component Closure**: Guarantees disbursement order total matches the exact sum of land and R&R allocations within 2 paise tolerance. |
| `chk_rnr_payroll_line_amounts` | `rnr.payroll_line` | CHECK: `amount >= 0.00 AND (quantity IS NULL OR quantity >= 0.00) AND (rate_per_unit IS NULL OR rate_per_unit >= 0.00)` | **R&R Allowance Non-Negative Bounds**: Prevents negative multiplier calculations, inverted quantities, or corrupt grant payouts. |
| `chk_plot_schedule_area_capacity` | `acquisition.plot_schedule` | CHECK: `to_be_acquired_area > 0.0000 AND (to_be_acquired_area + previously_purchased_area) <= (total_ror_area + 0.0001)` | **Golden Capacity Invariant (BR-9)**: Guarantees scheduled acquisition area plus prior purchases does not exceed gross registered RoR area. |
| `available_area` (Stored Generated) | `acquisition.plot_schedule` | GENERATED ALWAYS AS `(total_ror_area - previously_purchased_area) STORED` | **Annexure Cadastral Availability**: Engine-calculated remaining acreage with zero floating-point calculation drift. |
| `annexure_state` (Stored Generated) | `acquisition.plot_schedule` | GENERATED ALWAYS AS `(CASE WHEN previously_purchased_area = 0 THEN 'ANNEXURE_A' WHEN previously_purchased_area >= total_ror_area THEN 'ANNEXURE_B' ELSE 'ANNEXURE_C' END) STORED` | **Annexure Golden Invariant ($B + C \equiv T$)**: Categorizes parcel into statutory statements with 100% mathematical precision. |
| `uq_dol_once` | `disbursement.order_line` | UNIQUE: `(payroll_line_id)` | **Single Disbursement Invariant (BR-3)**: Physically guarantees that a compensation payroll line can be disbursed at most once in history. |
| `uq_acq_proposal_deed_reg_no` | `acquisition.acq_proposal` | Partial Unique: `(UPPER(TRIM(deed_reg_no))) WHERE (deed_reg_no IS NOT NULL AND btrim(deed_reg_no) <> '' AND del_ts IS NULL)` | **Direct Purchase Deed Deduplication**: Prevents reusing the same registered sale deed across multiple acquisition proposals. |
| `chk_acq_proposal_deed_non_empty` | `acquisition.acq_proposal` | CHECK: `deed_reg_no IS NULL OR length(btrim(deed_reg_no)) > 0` | Rejects blank or whitespace-only deed registration strings. |
| `chk_pslt_area_to_acquire_non_negative` | `acquisition.plot_schedule_land_type` | CHECK: `area_to_acquire >= 0.0000` | Rejects negative soil/land-type classification areas. |
| `chk_fic_own_share_non_negative` | `claims.form_i_claim` | CHECK: `own_share_acres IS NULL OR own_share_acres >= 0.0000` | Rejects negative claim acreage declarations. |
| `chk_fcp_own_share_positive` | `claims.form_i_claim_plot` | CHECK: `own_share_acres > 0.0000` | Rejects zero or negative parcel claim items. |
| `chk_npc_share_acres_positive` | `employment.nominee_pool_contribution` | CHECK: `share_acres > 0.0000` | Rejects zero or negative nominee pool contributions. |
| `chk_nominee_pool_acreage_non_negative` | `employment.nominee_pool` | CHECK: `pooled_acreage >= 0.0000` | Rejects negative cumulative pool acreage sums. |
| `chk_do_amounts_valid` | `disbursement.order` | CHECK: `total_amount >= 0.00 AND COALESCE(amount_land, 0.00) >= 0.00 AND COALESCE(amount_rnr, 0.00) >= 0.00` | Rejects negative financial payout order totals or components. |
| `chk_dol_amount_positive` | `disbursement.order_line` | CHECK: `amount > 0.00` | Rejects zero or negative payout order lines. |
| `chk_khatian_total_area_positive` | `master.khatian` | CHECK: `total_area >= 0.0000` | Rejects negative khatian document areas. |
| `chk_khatian_plot_share_acres_positive`| `master.khatian_plot` | CHECK: `plot_share_acres >= 0.0000` | Rejects negative khatian parcel allocations. |
| `chk_khatian_share_acres_positive` | `master.khatian_share` | CHECK: `share_acres >= 0.0000` | Rejects negative co-owner tenancy shares. |
| `chk_land_plot_ror_area_positive` | `master.land_plot` | CHECK: `total_ror_area >= 0.0000` | Rejects negative cadastral parcel gross RoR areas. |

---

### 5.4 The 4-Layer Mathematical Precision & Failed Calculation Prevention Framework

To achieve complete mathematical closure and eliminate calculation failures, COALRR deploys a defense-in-depth architecture spanning four deterministic layers:

```
┌────────────────────────────────────────────────────────────────────────┐
│ Layer 1: Hardware-Level Stored Generated Columns (Zero Drift SSoT)      │
│  - acquisition.plot_schedule.available_area                            │
│  - acquisition.plot_schedule.annexure_state                            │
├────────────────────────────────────────────────────────────────────────┤
│ Layer 2: Fixed-Point Currency & Cadastral Decimal Datatypes           │
│  - Monetary: NUMERIC(15,2) / NUMERIC(18,2) [IEEE-754 Float Banned]    │
│  - Cadastral: NUMERIC(12,4) [0.0001 Acre = 0.4046 m² Precision]       │
├────────────────────────────────────────────────────────────────────────┤
│ Layer 3: Declarative Mathematical Closure Checks                       │
│  - Award Closure: |total_award - (land + asset + solatium + esc)| ≤ 0.02│
│  - Order Closure: |total_amount - (amount_land + amount_rnr)| ≤ 0.02   │
│  - Capacity Closure: (to_be_acquired + previously_purchased) ≤ total   │
├────────────────────────────────────────────────────────────────────────┤
│ Layer 4: Cross-Table Aggregate Reconciliation Triggers                 │
│  - Parent-Child Claim Acreage Sync (trg_form_i_claim_plots_sync)       │
│  - Cross-Proposal Cadastral Capacity (trg_cross_proposal_plot_capacity)│
│  - Sanctioned Quota Backstops (trg_project_job_quota_limit)           │
│  - Award Disbursement Ceiling (trg_order_line_amount_vs_award)        │
└────────────────────────────────────────────────────────────────────────┘
```

#### 1. Financial Arithmetic Closure & The $\pm 0.02$ Tolerance Rule
- **The Floating-Point Problem**: Standard IEEE-754 double precision (`FLOAT`, `DOUBLE PRECISION`) introduces binary rounding artifacts (e.g. $0.1 + 0.2 = 0.30000000000000004$), which can cause financial ledgers to reject valid transactions or leak paise.
- **Strict Fixed-Point Datatypes**: All monetary amounts in COALRR use PostgreSQL `NUMERIC(15,2)` or `NUMERIC(18,2)` with banker's rounding applied explicitly at calculation boundaries.
- **The $\pm 0.02$ Boundary**: In multi-line compensation calculations involving statutory solatium (30% CBA / 100% RFCTLARR) and statutory annual escalation (12% per annum calculated per diem from notification date), rounding individual terms can produce a 1 or 2 paise variance against a monolithic formula calculation. The check constraint:
  $$\text{ABS}(\text{total\_award} - (\text{land\_value} + \text{asset\_value} + \text{solatium\_amount} + \text{escalation\_amount})) \le 0.02$$
  accommodates genuine mathematical rounding while decisively rejecting any operator override, truncated calculation, or algorithmic error exceeding 2 paise.

#### 2. Cadastral Acreage Mathematical Closure & Multi-Tier Bounding
Land in India is measured in Acres to four decimal places ($0.0000\text{ Ac}$), where $0.0001\text{ Ac} \approx 0.4046\text{ m}^2$ ($4.356\text{ sq ft}$). COALRR enforces a multi-tier bounding cascade from the revenue cadastre down to citizen claims:
1. **Gross Cadastral Ceiling**: `master.land_plot.total_ror_area` represents the physical ground reality recorded in the Record of Rights (RoR).
2. **Khatian Breakdown**: `master.chk_khatian_plot_total_area_limit()` ensures the sum of all khatian tenancy allocations claiming a parcel does not exceed the gross RoR area ($T + 0.0001$).
3. **Co-Owner Slices**: `master.chk_khatian_share_aggregate_limit()` ensures the sum of active co-owner fractional shares within a khatian does not exceed the khatian's allocated plot share ($S + 0.0001$).
4. **Acquisition Scheduling**: `acquisition.chk_cross_proposal_plot_capacity()` ensures the cumulative scheduled acreage across **all** active acquisition proposals does not exceed the gross cadastral parcel area.
5. **Soil/Land-Type Breakdown**: `acquisition.chk_plot_schedule_land_type_area_limit()` ensures the sum of soil classification breakdown areas equals the scheduled parcel area.
6. **Citizen Claims & Share Register**: `claims.chk_share_register_plot_area_limit()` and `claims.trg_sync_form_i_claim_plots_sync` guarantee that individual citizen claims and share register allocations never drift from the underlying cadastral schedule.

#### 3. Statutory Employment Quota Arithmetic & Sequential Allocation
- **Quota Hard Backstop**: Under BR-7, project employment sanctioned limits are immutable statutory quotas established by Coal India / Ministry approvals. Both `disbursement.entitlement_ledger` and `employment.application` enforce hard triggers verifying that cumulative allocated jobs do not exceed `master.project(proj_cd).total_emp_sanctioned`.
- **Atomic Serial Allocation**: Job serial codes (`JOB/<proj_cd>/<seq>`) are generated under an exclusive row-level lock (`SELECT ... FOR UPDATE` on `master.project`) inside stored procedure `employment.appoint_nominee()`, preventing concurrent workers from allocating duplicate serials or exceeding sanctioned quotas.
- **Nomination Pooling Threshold Calculation**: Nominee pools aggregate small landowner fractional shares. Trigger `employment.fn_update_pool_progress()` continuously evaluates $\sum \text{share\_acres} \ge 2.0000\text{ Ac}$, automatically locking the pooling threshold calculation without requiring client-side calculation trust.

#### 4. Disbursement Ceiling & Financial Ledger Reconciliation
- **Pre-Payment Convergence Gate**: `disbursement.check_convergence()` verifies that physical land possession is locked (`SIGNED_LOCKED`), statutory 21-day notice window has expired, and zero unresolved grievances exist before payment orders can transition to `CONVERGENCE_VERIFIED`.
- **Single Disbursement Per Line**: `disbursement.order_line.payroll_line_id` carries `UNIQUE` constraint `uq_dol_once`, eliminating any possibility of paying out a compensation payroll line multiple times.
- **Statutory Award Cap**: Trigger `disbursement.chk_order_line_amount_vs_award()` ensures payout amounts cannot exceed the legally published award amount ($W + 0.01$).
- **Append-Only Reversal Mathematics**: If a payment is reversed, `disbursement.append_ledger_reversal()` creates a linked entry with exact negated values (`-abs(amount)`), preserving zero-sum balance sheet reconciliation without manual ledger editing.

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
