# COALRR — Product Requirements Document

## Land Acquisition & Rehabilitation Management System

---

## Document Control

| | |
|---|---|
| **Product Name** | COALRR (Coal Rehabilitation & Resettlement) |
| **Version** | 3.0 |
| **Date** | 2026-10-28 |
| **Owner** | Eastern Coalfields Limited (ECL) / Coal India Limited (CIL) |
| **Status** | Ratified & Approved |
| **Classification** | Internal Statutory |
| **Supersedes** | PRD v2.1 (2026-09-24), Phase-I Process Flow v1.0, PRD v2.0 |
| **Architectural Baseline** | Decisions DEC-1 through DEC-39, Business Invariants BR-1 through BR-47 |

---

## Table of Contents

1. Executive Summary
2. Vision & Objectives
3. Stakeholders & User Personas
4. System Architecture
5. Module M1 — Project Master & Colliery Baselines
6. Module M2 — Land Acquisition Proposal & Workflow Simplification
7. Module M3 — Citizen Claims & Land Registry Intake
8. Module M4 — Land Compensation Valuation & Award Engine
9. Module M5 — Physical Possession & Boundary Demarcation
10. Module M6 — PAF Census & 16-Digit Identity Platform
11. Module M7 — R&R Asset Payroll & Entitlement Engine
12. Module M8 — Disbursement, 4-Way Convergence & Form-D Ledger
13. Module M9 — Nominee Pool Aggregation
14. Module M10 — Employment Verification & Quota Appointment
15. Cross-Module Requirements & Event Bus
16. External Integration (EDX) & Paper Governance
17. Non-Functional Requirements
18. Database Design Standards & Catalog Governance
19. Security Requirements & Canonical RBAC Architecture
20. UI/UX Requirements
21. Testing & Verification Requirements
22. Compliance & Statutory Frameworks
23. Glossary
24. Appendices
    - Appendix A: Canonical Permission Matrix
    - Appendix B: Statutory Valuation & Entitlement Rate Configurations
    - Appendix C: Naming Convention & Key Identity Enforcement
    - Appendix D: Database Schema Overview & Catalog Health Baseline
    - Appendix E: Inter-Module Data Availability Contract Master Matrix (C1–C15)
    - Appendix F: Architectural Decisions Registry (DEC-1 through DEC-39)
    - Appendix G: Business Invariants Master Index (BR-1 through BR-47)

---

## 1. Executive Summary

### 1.1 What COALRR Is

COALRR is an enterprise-grade, statutory web platform orchestrating the **complete lifecycle of coal mine land acquisition, compensation determination, physical possession handover, rehabilitation & resettlement (R&R), and employment entitlement** for Eastern Coalfields Limited (ECL), a subsidiary of Coal India Limited (CIL). 

The platform guarantees statutory compliance across multiple legal acquisition regimes:
- **Coal Bearing Areas (Acquisition and Development) Act 1957 (CBA Act)**: Central Government statutory gazette chain (Sections 4, 7, 9, 11).
- **Right to Fair Compensation and Transparency in Land Acquisition, Rehabilitation and Resettlement Act 2013 (RFCTLARR Act)**: State LA chain, multiplication factors, 100% solatium, and Schedule II R&R entitlements.
- **Consensual Direct Purchase (DP)**: Private negotiation, title scrutiny, registered sale deed execution, and direct compensation settlement.
- **Government Transfer & Forest Land Diversion**: Inter-departmental land transfer and Forest Conservation Act 1980 (Stage-I / Stage-II) clearances.

### 1.2 The Core Architecture: Fork-Join with 4-Way Convergence

The system's defining architectural paradigm is **fork-join with per-payee convergence**:

```
M1 (Project Baseline Lock)
  → M2 (Acquisition Proposal Notification)
     ├── M3 (Citizen Claims Intake) ──── M4 (Land Compensation Award) ─┐
     ├── M6 (PAF Census Lock) ────────── M7 (R&R Entitlement Payroll) ──┼── M8 (4-Way Convergence & Payment)
     ├── M5 (Physical Possession) ──────────────────────────────────────┘
     └── M9 (Nominee Pool ≥ 2.0000 ac) ── M10 (Employment Appointment)
```

1. **The Fork**: Triggered upon statutory acquisition notification (`ACQUISITION_NOTIFIED`: CBA S.9 Gazette, RFCTLARR S.19 Notice, or Direct Purchase registered deed execution). This spawns:
   - **Land Track (M3 $\to$ M4)**: Share register pre-population, citizen title claims, public notice windows, and statutory land awards.
   - **R&R Track (M6 $\to$ M7)**: Socio-economic census survey, 16-digit Verhoeff PAF Card generation, census lock, and statutory R&R payroll compilation.
   - **Possession Track (M5)**: Boundary pillar demarcation, geodetic loop closure ($\le 0.50\text{ m}$), PAF structure demolition checks, and Form-IV joint certification.
2. **The 4-Way Convergence Join**: Occurs at disbursement (M8), where all statutory tracks converge per-payee before payment release:
   $$\text{Convergence} \iff \text{AwardPublished} \land \text{PaymentEligible} \land (\text{Possession TAKEN} \lor \text{Mode 6 DP Bypass}) \land \text{PAF Census LOCKED}$$
   Plots carrying active unauthorized encroachments immediately fail Pillar 3 with `ENCROACHMENT_ACTIVE_BLOCKER` (BR-47).
3. **The Employment Tail (M9 $\to$ M10)**: Commences strictly post-payment. Land losers contribute compensated, non-exhausted land shares toward family nominee pools until reaching the statutory threshold ($\ge 2.0000$ acres), unlocking employment appointment under atomic project row-lock.

### 1.3 Authoritative Platform Invariants

The platform enforces 22 foundational statutory, financial, and architectural invariants:

| # | Invariant | Statutory / Technical Basis | Enforcement Layer |
|---|---|---|---|
| 1 | **One Job per PAN Lifetime Limit** | CIL R&R Policy 2012 / BR-1 | Append-only `employment.entitlement_ledger` + DB trigger + `master.project FOR UPDATE` row lock |
| 2 | **Money OR Job Entitlement Burn (XOR)** | BR-2, DEC-17 | Atomic payment execution burning pooled acreage to `AREA_EXHAUSTED_MONETARY` when cash-in-lieu is opted |
| 3 | **Single Payment per Line (Idempotency)** | BR-3, BR-44, DEC-34 | Cryptographic SHA-256 idempotency key on `disbursement.form_d_ledger` (`UNIQUE(idempotency_key)`) |
| 4 | **Possession Before Payment (Except DP)** | BR-4, BR-33, DEC-33 | 4-way convergence join verifying `plot_schedule.poss_status = 'TAKEN'` before payment batch release |
| 5 | **Per-Payee Convergence Isolation** | BR-5, DEC-33 | Convergence evaluated per payee line item; disputes on one parcel never freeze unrelated clear parcels |
| 6 | **Append-Only Immutable Financial Ledger** | BR-6, BR-44, DEC-34 | PostgreSQL `REVOKE UPDATE, DELETE ON disbursement.form_d_ledger` + SHA-256 hash chaining |
| 7 | **Permanent Job Serial Allocation** | BR-7, DEC-17 | Atomic allocation `JOB/<projCd>/<LPAD(seq,4,'0')` inside project row lock; permanent and non-reusable |
| 8 | **Statutory 21-Day Publication Window** | BR-8, CBA / RFCTLARR | `workflow_freeze` + automated BullMQ background sweep jobs (`compensationWindowSweep.job.ts`) |
| 9 | **Annexure Golden Invariant ($B + C \equiv T$)** | BR-9, DEC-28 | Stored generated columns on `acquisition.plot_schedule` enforcing $\sum B + \sum C \equiv \sum T$ with 0.0000 Δ |
| 10 | **Nominee Pool Aggregation Threshold** | BR-10, CIL R&R Policy | Nominee pool status advances to `THRESHOLD_MET` iff active pooled acreage $\ge 2.0000$ acres |
| 11 | **Dual Sign-Off Form-IV Possession** | BR-16, BR-45, DEC-35 | Joint digital signature of Colliery Manager and District Collector on ₹10 statutory stamp paper |
| 12 | **FK Column Name Identity Convention** | BR-19, DEC-6 | $\text{Column Name}(\text{FK}) \equiv \text{Column Name}(\text{Target PK})$ across all 100 foreign keys (zero violations) |
| 13 | **Single Possession-Taken Writer** | BR-33 | `poss_status = 'TAKEN'` written EXCLUSIVELY by DB trigger `possession.on_possession_locked()` |
| 14 | **Contract-Driven Data Availability** | BR-34, DEC-26 | All inter-module handoffs governed strictly by ratified Data Availability Contracts C1–C15 |
| 15 | **Mandatory Routing Justification ($\ge 20$ ch)** | BR-35, DEC-27 | Immutable `public.workflow_routing_action` requiring $\ge 20$ non-whitespace chars on forward/return |
| 16 | **16-Digit CSPRNG Verhoeff PAF ID** | BR-36, DEC-25, DEC-31 | Canonical `4-11-1` structure (4 Area, 11 CSPRNG, 1 Verhoeff check digit), pure numeric string representation |
| 17 | **Complete-Task Assignment Pinning** | BR-37, DEC-27 | Tasks completable solely by assigned user, scoped role, or wildcard `*` administrator (fail-loud 403) |
| 18 | **One-Owner Architecture SSoT** | BR-38, DEC-28 | Exactly one owning table and resolution mechanism per state, mutability, route, and section query |
| 19 | **Review-Only Never Advances State** | BR-40, DEC-27 | Advisory reviews spawn non-blocking tasks (`is_blocking = false`) without advancing phase or modifying state |
| 20 | **Section Completion is Derived, Never Stored** | BR-41, DEC-28 | Subsections evaluated dynamically on demand via `SectionRegistry`; static boolean flags strictly banned |
| 21 | **Banker's Rounding (`HALF_EVEN`) SSoT** | BR-42, BR-46, DEC-34 | All awards, solatium, escalation, and R&R grants rounded to 2 decimal places using Banker's Rounding |
| 22 | **Zero-Tolerance Active Encroachment Blocker**| BR-47, DEC-37 | Active PP Act 1971 encroachments halt Pillar 3 physical possession in 4-way convergence join |

> [!NOTE]
> **Catalog Verification Baseline (Post-M78 / October 2026 Baseline)**:
> The active PostgreSQL catalog comprises exactly **13 schemas, 131 base tables, 8 views, and 100 foreign keys** (with zero phantom models, verified in `.agent-memory/schema-map.md`). The legacy static table `master.checklist` (226 rows) and legacy tracking columns (`current_stage_cd`, `plots_locked`) have been permanently dropped and purged under DEC-28.

---

## 2. Vision & Objectives

### 2.1 Vision

> *"One PAN, one verified plot schedule, one tamper-evident award, one permanent payment, one job — irrevocably recorded, cryptographically sealed, and provable forever."*

### 2.2 Objectives & Key Results (OKRs)

| # | Objective | Technical Implementation | Target Metric |
|---|---|---|---|
| 1 | **End-to-End Digital Lifecycle** | Full Clean Architecture execution across all 10 modules | 100% digital trace; zero offline spreadsheets |
| 2 | **Mathematical Calculation Precision** | Arbitrary-precision `decimal.js` + Banker's Rounding (`HALF_EVEN`) | Zero roundoff bias; exact ₹0.00 valuation reconciliation |
| 3 | **Zero Duplicate Payments** | SHA-256 Idempotency Key + DB-level `REVOKE UPDATE, DELETE` | Duplicate payments = 0 across all colliery projects |
| 4 | **Statutory Publication Integrity** | Automated BullMQ notice sweeps + `workflow_freeze` locking | 100% adherence to 21-day statutory notice windows |
| 5 | **Per-Payee Convergence Isolation** | Per-payee schedule containment (`@>`) in `ConvergenceGate` | Undisputed land losers receive payment within 48h of award |
| 6 | **Statutory Boundary Closure** | WGS84 Geodesic Haversine chaining ($\le 0.50\text{ m}$ misclosure) | 100% perimeter closure compliance prior to Form-IV sign-off |
| 7 | **Employment Quota Guarantee** | Atomic appointment under `master.project FOR UPDATE` | 100% compliance with CIL 2.0000-acre threshold; zero double jobs |
| 8 | **Anti-Fraud Identity Verification** | 16-digit CSPRNG Verhoeff PAF ID + HMAC-SHA256 PAN hashing | Zero identity collisions; 100% transposition error detection |

---

## 3. Stakeholders & User Personas

### 3.1 Enterprise Roles (20 Canonical Roles across 4 Tiers & External)

COALRR establishes 20 canonical statutory roles configured in `prisma/seed/role.seed.ts` across 4 administrative tiers and external claimants:

| Tier | Canonical Role (Title Case) | Identity Key | Primary Statutory Responsibilities |
|---|---|---|---|
| **Unit** | Land Clerk | `'Land Clerk'` | Plot entry, tenancy certificates, Form-VII initial preparation & signing |
| **Unit** | Surveyor | `'Surveyor'` | Demarcation, boundary pillar chaining, Form-XVI & Form-VII survey certifications |
| **Unit** | Colliery Manager | `'Colliery Manager'` | Form-XVI 5-point compliance, Form-VII colliery reconciliation, Form-IV possession signing |
| **Unit** | Project Agent | `'Project Agent'` | Unit-level executive authority; endorses Form-XVI/Form-VII for transmission to Area |
| **Unit** | Unit Officer | `'Unit Officer'` | Operational unit officer; desk review and task routing |
| **Unit** | Deo | `'Deo'` | Data Entry Operator; view-only operational access across modules |
| **Area** | Area Land Officer | `'Area Land Officer'` | 13-year title search vetting, Form-VII review, Form-XXII title clearance |
| **Area** | Area Land Cell Member | `'Area Land Cell Member'` | Multi-disciplinary committee clearance on Form-XXII (statutory/valuation) |
| **Area** | Area General Manager | `'Area General Manager'` | Area head; approves Form-VII cross-colliery reconciliation and Form-XXII vetting |
| **Area** | Area Finance Manager | `'Area Finance Manager'` | Reviews/approves disbursement orders, reconciles RTGS scrolls, manages annuity/ledger |
| **Area** | Area Officer | `'Area Officer'` | Area operational officer; area land vetting and committee recommendations |
| **HQ** | Land Officer LRE | `'Land Officer LRE'` | HQ technical verification of acquisition proposals, compensation, gazette drafts |
| **HQ** | GM LRE | `'GM LRE'` | HQ head of Land & Revenue; sanctions land proposals, Form-XXII, and compensation |
| **HQ** | GM Planning | `'GM Planning'` | Production programme check, PR schemes, baseline limits, GIS bounds |
| **HQ** | GM Finance | `'GM Finance'` | Financial concurrence (Form-XXIII), budget ceilings, disbursement sanction |
| **HQ** | GM Safety | `'GM Safety'` | Safety zone compliance, mine boundary clearances, DGMS compliance |
| **Board / Apex** | Director | `'Director'` | Apex corporate executive (CMD / Director); sanctions board deviations & S.11 gazettes |
| **Board / Apex** | Super Administrator | `'Super Administrator'` | Full system administrative control over users, roles, workflows, and configurations |
| **External** | Citizen | `'Citizen'` | Public portal access for Form-I claims, Form-A pooling, Form-V employment tracking |

> [!IMPORTANT]
> **Privilege Separation Invariant (BR-15 / ADR DEC-6)**:
> `Super Administrator` is the **SOLE** role in the entire platform holding the `'*'` wildcard permission. `Director` holds comprehensive operational and executive authority across all business modules, but does NOT hold `'*'` or `'role.manage'`, preserving strict separation of duty between operational governance and system RBAC security administration.

### 3.2 External Statutory Parties (EDX Paper Exchange)

External statutory entities interact through compiled physical dossiers and External Dossier Exchange (`edx.exchange`) tracking:
- **Ministry of Coal (MoC)**: Central Government gazette publication (CBA Sections 4, 7, 9, 11).
- **State Revenue Department & Land Acquisition Collector**: State notifications (RFCTLARR S.11, S.19) and Form-IV joint possession.
- **District Sub-Registrar / Registration Office**: Consensual Direct Purchase registered sale deed execution.
- **Nationalised Banks (RTGS Rails)**: Bank batch file transmission, UTR reconciliation, and beneficiary account credit.
- **Competent Court / Land Acquisition Tribunal**: Section 14/17 CBA / Section 64 RFCTLARR reference deposits for disputed ownerships.

---

## 4. System Architecture

### 4.1 Technology Stack & Architectural Boundaries

| Layer | Technology | Architectural Invariants |
|---|---|---|
| **Frontend** | Next.js 16.1.1 (App Router), React 19, TypeScript, Tailwind CSS, shadcn/ui, TanStack Table | Real-time SSE updates via `useDashboardRealtime`, strict Client/Server component boundaries |
| **Domain Layer** | Pure TypeScript domain entities, value objects, domain events, repository interfaces | Zero dependencies on Prisma, Next.js, or external drivers (DEC-2) |
| **Application Layer** | Clean Architecture Use Cases orchestrating domain rules and DTOs | Atomic transactions managed via `ITransactionManager` (DEC-17) |
| **Infrastructure Layer** | Prisma 7.10.0 (`@prisma/adapter-pg` driver adapter), Node.js native crypto, Pizzip / Docxtemplater | Direct DB access encapsulated exclusively within repositories (`src/infrastructure/`) |
| **Database** | PostgreSQL 15+ partitioned across 13 domain schemas | 131 base tables, 8 views, 100 foreign keys, append-only ledgers, trigger-enforced states |
| **Caching & Queuing** | Redis + L1 Process RAM (`ConfigCacheService`), BullMQ | Zero inline `process.env.NODE_ENV` branching; centralized `JobDispatcherService` (DEC-5) |
| **Document Generation** | `DocxGeneratorEngine` backed by `docxtemplater` and `pizzip` | Tamper-evident Word/PDF statutory exports (Form-XXII, Form-IV, PAF Cards) (DEC-32, DEC-35) |
| **Cryptographic Rails** | AES-256-GCM, HMAC-SHA256, Verhoeff $D_5$ group arithmetic | DPDP Act 2023 compliance, deterministic PAN hashing, checksum-verified PAF IDs (DEC-31) |

```
                                  PRESENTATION LAYER
      Next.js 16 App Router | React 19 UI Components | Route Handlers (/api/*)
                                         │ (DTOs)
                                         ▼
                                  APPLICATION LAYER
             Use Cases | RoutingActionService | TaskWorkflowEngine | SectionRegistry
                                         │ (Domain Interfaces)
                                         ▼
                                    DOMAIN LAYER
        Entities | Value Objects (PafId) | BoundaryDemarcationService | RnrEntitlementEngine
                                         │ (Inversion of Control)
                                         ▼
                                INFRASTRUCTURE LAYER
    Prisma Repositories | DocxGeneratorEngine | JobDispatcherService | ITransactionManager
                                         │ (Adapter-PG Driver)
                                         ▼
                                 POSTGRESQL DATABASE
   13 Schemas | 131 Base Tables | 100 FKs | Append-Only Form-D Ledger | DB Triggers
```

### 4.2 Multi-Schema Catalog Topology

The PostgreSQL database catalog is strictly partitioned across 13 domain schemas (DEC-1, DEC-6, DEC-14, DEC-39):

| Schema | Domain Scope | Authoritative Tables & Responsibilities |
|---|---|---|
| `public` | Platform Orchestration & RBAC | `user`, `role`, `permission`, `workflow_states`, `workflow_transitions`, `workflow_task`, `workflow_routing_action`, `process_instance`, `process_step_group`, `process_step_definition`, `milestone_definition` |
| `master` | Master Data & Land Cadastre | `project`, `colliery`, `area`, `land_plot`, `khatian`, `khatian_plot`, `khatian_share`, `land_owner`, `comp_rate_config`, `bank_account`, `mutation` |
| `acquisition` | Acquisition Proposals & Cadastre | `acq_proposal`, `plot_schedule`, `plot_schedule_history`, `mode_fork_reaction` |
| `claims` | Citizen Claims & Land Registry | `form_i_claim`, `form_i_claim_plot`, `share_register`, `notification_publication`, `grievance` |
| `citizen` | Citizen Identity (Isolated Realm) | `account`, `session`, `consent` (DPDP Act 2023 compliance) |
| `payroll` | Land Compensation Valuation | `compensation`, `compensation_line`, `award_sequence` |
| `possession` | Physical Demarcation & Handover | `record`, `encroachment`, `mobile_device`, `sync_outbox` |
| `paf` | PAF Census & Resettlement Cadastre | `paf_family`, `paf_family_member`, `paf_asset`, `paf_card` |
| `rnr` | R&R Statutory Entitlements | `rnr_award_payroll`, `payroll_line`, `colony_plot`, `vulnerability_rate` |
| `disbursement` | Financial Settlement & Ledgers | `disbursement_order`, `disbursement_order_line`, `disbursement_batch`, `form_d_ledger`, `entitlement_ledger`, `annuity_schedule`, `workflow_freeze` |
| `employment` | Nominee Pooling & Appointments | `nominee_pool`, `nominee_pool_contribution`, `application`, `application_sequence`, `job_serial_sequence` |
| `edx` | External Paper Dossier Exchanges | `exchange` (SLA tracking, gazette dispatches, tribunal deposits) |
| `audit` | Cryptographic Security Auditing | `activity_log`, `application_log` |

---

## 5. Module M1 — Project Master & Colliery Baselines

### 5.1 Purpose & Enterprise Cadastre

Module M1 establishes the authoritative, immovable Single Source of Truth (SSoT) for project feasibility baselines: approved land limits (tenancy, government, forest), compensation budget ceilings, and sanctioned employment quotas. No acquisition proposal can be initiated until a project's baseline is formally locked.

### 5.2 Colliery Hierarchy & Geofencing Architecture

1. **Administrative Organizational Hierarchy**:
   $$\text{Company (ECL)} \longrightarrow \text{Area (e.g. Bankola)} \longrightarrow \text{Colliery / Unit Mine} \longrightarrow \text{Project} \longrightarrow \text{Revenue Mouza (LGD-coded)}$$
2. **Geofencing & Boundary Cadastre**:
   - Stores authoritative GeoJSON boundary polygons representing approved mining leaseholds.
   - Vector coordinate verification executes via in-memory ray-casting algorithms (`Turf.js` / TypeScript) in `PrismaPossessionRepository` and spatial boundary services.
   - Fail-closed evaluation: proposals attempting to include land plots outside the project's sanctioned geofence boundary are rejected during initiation.

### 5.3 Baseline Locking Lifecycle & Immutability

```
Drafting → Baseline Review → Form-XXII Sanction Submitted → Form-XXII Approved → Baseline Locked ★ (Irreversible)
```

- **Locking Invariant**: Baseline locking is irreversible (`master.project.status = 1`, `locked_at IS NOT NULL`). Post-lock parameter adjustments require formal Board escalation and are recorded as append-only `master.proj_aprv` records.
- **Production Data Sanitization (DEC-29 / Migration M76)**: Verified clean production baseline across all ECL projects (e.g., Mugma OCP parameters ratified at 140 sanctioned jobs, ₹4.20 Cr land budget, ₹1.80 Cr R&R budget; zero synthetic E2E artifacts or orphan references).

### 5.4 Data Availability Contract (M1.9)

| # | Downstream Requirement | Source Column | Required Value | Grade & Implementation Evidence |
|---|---|---|---|---|
| C1 | Create Proposal under Project | `master.project.status`, `locked_at` | `status = 1` $\land$ `locked_at IS NOT NULL` | **VERIFIED** — `CreateProposalUseCase.ts`, `Project.ts`, Contract C1 |
| C1b | Enforce Project Ceiling Caps | `master.project.totalApprovedArea` | Cumulative proposal acres $\le$ `totalApprovedArea` | **VERIFIED** — `ProjectLimitService.ts`, `SubmitProposalUseCase.ts` |

---

## 6. Module M2 — Land Acquisition Proposal & Workflow Simplification

### 6.1 Purpose & Statutory Regimes

Module M2 manages the acquisition schedule cadastre from initial drafting through multi-tier vetting to gazette notification or deed execution across three statutory regimes:
1. **CBA Act 1957 (`LAND_SCHEDULE_CBA`)**: 23 states. Central Government gazette chain ($S.4 \to S.7 \to S.9 \to S.11$).
2. **Direct Purchase (`LAND_SCHEDULE_DP`)**: 19 states. Consensual private negotiation, rate finalization, and registered sale deed execution ($S.14$).
3. **RFCTLARR Act 2013 (`LAND_SCHEDULE_RFCTLARR`)**: 17 states. Social Impact Assessment, State LA application, cost deposit, and Section 19 declaration.

### 6.2 Workflow Simplification Architecture (DEC-28 / Migrations M72–M75)

Under DEC-28, the workflow engine underwent a strict "Simplification-by-Deletion" refactoring, eliminating over 1,200 lines of redundant fallback paths and eradicating parallel state columns:
1. **Single-Writer Spine (`TaskWorkflowEngine`) (M72)**:
   - Dropped legacy column `current_stage_cd` from `acquisition.acq_proposal`.
   - `TaskWorkflowEngine` is the **SOLE** authorized writer to `public.process_instance.current_phase` and `acquisition.acq_proposal.overall_status`. Zero competing background worker writes.
2. **Sole Mutability Authority (M73)**:
   - Dropped legacy entity flag `plots_locked`.
   - Mutability is governed exclusively by `public.workflow_states.allows_edit`. If `allows_edit = false`, all write APIs reject mutations fail-closed.
3. **Dynamic Section Evaluation via `SectionRegistry` (M74 / BR-41)**:
   - Subsection readiness (`PLOT_SCHEDULE`, `RATES`, `CHECKLIST`, `DOCUMENTS`, `SOCIO_ECONOMIC`) is computed dynamically on demand from live domain tables.
   - Storing static boolean completion flags is strictly forbidden, eradicating cache synchronization drift.
4. **Zero `OR` Branches on State Decisions**:
   - Every state resolution query resolves against exactly ONE authoritative source (`process_instance.current_phase` via `resolveCurrentState.ts`). Zero defensive fallback `a || b` conditions.

### 6.3 Canonical Routing Action Pipeline (`public.workflow_routing_action`) (M75 / DEC-27)

All workflow forward, return, and review hops are governed by the canonical append-only routing ledger:
- **Canonical Action Types (BR-35)**: `FORWARD`, `RETURN`, `ESCALATE`, `REVIEW_REQUEST`, `REVIEW_RESPONSE`, `RE_EXECUTE`.
- **Mandatory Justification (BR-35)**: Every action requires a non-empty comment of at least 20 non-whitespace characters (`validation.justification_min_length`).
- **Review-Only Non-Advancement (BR-40)**: `REVIEW_REQUEST` forwards for advisory review without advancing `process_instance.current_phase`. Spawns non-blocking tasks (`is_blocking = false`). `REVIEW_RESPONSE` completes advisory review without triggering state transitions.
- **Complete-Task Assignment Pinning (BR-37)**: Tasks are completable strictly by: (a) assigned user (`assigned_user_id === user.id`), (b) scoped role holder, or (c) wildcard `*` administrator. Unauthorized completion fails loud with HTTP 403.
- **Safe Re-Execution Protocol (BR-37, BR-39)**: Correcting a routing error requires: zero tasks completed in target phase, zero subsequent submissions, and original actor identity. Atomically marks previous action `SUPERSEDED`, reverts workflow phase, cancels target tasks, and re-executes with `supersedes_id`.

### 6.4 Master-Slice Ownership Cadastre (DEC-23, DEC-24, BR-32)

- **Decoupled Plot-Khatian M:N Junction (M73)**: Multi-plot Khatians resolve via `master.khatian_plot` (`khatian_plot_id`, `khatian_id`, `plot_id`, `plot_share_acres`), completely decoupling `plot_id` from `master.khatian`.
- **Plot-Extent Share Uniqueness (M74 / DEC-24)**: Unique index `uq_khatian_plot_owner_active` on `master.khatian_share(khatian_plot_id, owner_id) WHERE status = 'ACTIVE'`. Eliminates multi-plot khatian insertion collisions.
- **Clean Plot Numbering & Composite BigInt Formula (BR-32)**:
  - `plot_id` (BIGINT) stores 64-bit integer composite code: `state_lgd + mouza_lgd + plot_ty + plot_number + bata_no`.
  - `plot_number` (VARCHAR(15)) stores clean filtered plot string (e.g. `'101'`).
  - `khatian_id` $= \text{mouza\_lgd} + \text{khatian\_type} + \text{khatian\_number}$.

### 6.5 Annexure A/B/C Plot Classification & Golden Invariant (BR-9)

Let $T$ be gross RoR area (`total_ror_area`) and $P$ be ECL's prior purchases (`previously_purchased_area`).

| Annexure | Legal Classification | Operative Area | Database Storage Enforcement |
|---|---|---|---|
| **A** | Fresh / 100% Unencumbered ($P = 0$) | Full RoR area $T$ | Stored generated column `annexure_state = 'A'` |
| **B** | Prior ECL Purchases Excluded ($P > 0$) | Prior purchased area $P$ | Stored generated column `annexure_state = 'B'`; dropped if $P \ge T$ |
| **C** | Operative Net Acquisition ($T - P > 0$) | Net available balance $T - P$ | Stored generated column `available_area = GREATEST(0, T - P)` |

$$\text{Golden Invariant: } \sum \text{Annexure B Area} + \sum \text{Annexure C Area} \equiv \sum \text{Gross RoR Area } (T) \quad (B + C \equiv T)$$

### 6.6 Data Availability Contract (M2.9)

| # | Downstream Requirement | Source Column | Required Value | Grade & Implementation Evidence |
|---|---|---|---|---|
| C2 | Statutory Acquisition Notification Fork | `acquisition.acq_proposal.overall_status` | CBA: `GazetteS9Published`<br>RF: `Sec19Published`<br>DP: `DeedExecuted` | **VERIFIED** — `ManualMilestoneService.ts`, Contract C2 |
| C3 | Plots Eligible for Share Register | `plot_schedule.acq_status`, `annexure_state` | `acq_status NOT IN ('DROPPED')` $\land$ `annexure_state != 'B'` $\land$ `available_area > 0` | **VERIFIED** — `share-register/route.ts`, BR-9, Contract C3 |
| C4 | Plot Capacity Guard for Compensation | `plot_schedule.available_area` | Compensated share acres $\le$ `available_area` | **VERIFIED** — `AddPayrollLineUseCase.ts` (`PAY-EXCEEDS-AVAILABLE-AREA`), Contract C4 |

---

## 7. Module M3 — Citizen Claims & Land Registry Intake

### 7.1 Purpose & Realm Boundary Separation (DEC-38, DEC-3)

Module M3 governs citizen land title claims and provides the verified ownership bridge connecting acquisition proposals (M2) to compensation payroll (M4). 

- **Strict Intake Realm Isolation (DEC-38)**: The Citizen Portal (`/citizen`) is strictly and exclusively the intake interface for displaced land losers filing Form-I claims (authenticated via mobile OTP and DPDP consent).
- **Internal Panel is Registry Only**: The internal enterprise dashboard at `/claims` is exclusively the Claims Registry, inquiry management, and share register administration console. In `ClaimsPageClient.tsx`, `FormIWizardView` forces `allowApply={false}`, hiding the "New Form-I Claim" action and barring internal staff from fabricating claims.

### 7.2 Share Register Bridge & Tally Matching Engine (DEC-23)

The share register (`claims.share_register`) is the pre-populated bridge linking land cadastre to claimants:
1. **Slices Pre-Population**: RoR schedule ingestion materializes atomic share slices (`khatian_share_id`, `pan_hash`, `share_status`, `uq_share_register_proposal_slice`) initialized in `UNCLAIMED` status.
2. **Tally Matching Engine (`ClaimTallyService`)**:
   - Compares declared citizen claims against registered slices.
   - Hard key exact match (`declared_khatian == slice.khatian_no` $\land$ `declared_acres == slice.share_acres`) evaluates to Tier 1 `MATCH` ($1.0000$), enabling immediate auto-claim.
   - Discrepancies route to Tier 2 `PENDING_REVIEW` for surveyor verification.
3. **First-Write-Wins PAN Backfill**: Title scrutiny (`ApproveClaimUseCase`) backfills verified claimant PANs onto unverified RoR `master.land_owner` records in place, preventing identity fragmentation. PAN collisions trigger fail-loud rejection.

### 7.3 Public Notice Window & Tribunal Transformation (BR-8, BR-13)

- **21-Day Statutory Notice Window**: Title clearance triggers Form-III public website publication. Claims are frozen in `PublicWindow` state for 21 calendar days for public objections.
- **Tribunal Transformation for Disputed Claims (BR-13)**: Disputed claims (unresolved boundary or title litigation) transform `payee_type` $\to$ `'TRIBUNAL'` and strip encrypted bank details. Funds are deposited into Court / Tribunal escrow under Section 14/17 CBA / Section 64 RFCTLARR, absolving ECL and unfreezing physical possession without halting coal production.

### 7.4 Data Availability Contract (M3.9)

| # | Downstream Requirement | Source Column | Required Value | Grade & Implementation Evidence |
|---|---|---|---|---|
| C5 | Share Register Locked before Award | `claims.share_register.register_locked_ts` | `register_locked_ts IS NOT NULL` | **VERIFIED** — `LockShareRegisterUseCase.ts`, Contract C5 |
| C6 | Claim Payment Eligibility | `claims.form_i_claim.claim_state` | `claim_state = 'PaymentEligible'` (or `TribunalDeposited`) | **VERIFIED** — `ConvergenceGate.ts`, Contract C6 |
| C15 | Claimant Auto-Promotion to PAF Census | `claims.form_i_claim.claim_state` | `PaymentEligible` $\implies$ Auto-create `paf.paf_family` | **VERIFIED** — `onClaimPaymentEligible.reaction.ts`, Contract C15 |

---

## 8. Module M4 — Land Compensation Valuation & Award Engine

### 8.1 Purpose & Statutory Valuation Engine (BR-42, DEC-32)

Module M4 determines legally enforceable land compensation awards across statutory regimes, executing arbitrary-precision valuation math and generating formal Form-XXII award documentation.

### 8.2 Statutory Formulation Matrix

| Regime | Land Base Valuation Formulation | Solatium Rate | Statutory Escalation Rate |
|---|---|---|---|
| **RFCTLARR Act 2013** | $\text{Circle Rate} \times \text{Multiplication Factor (1.00–2.00)} \times \text{Acres}$ | 100% on (Land Base + Valuation Assets) | 12% p.a. on Land Base from S.19 notification date to award date |
| **CBA Act 1957 (Standard)** | $\text{Market Value at S.9 Date} \times \text{Acres}$ | 30% on (Land Base + Valuation Assets) | 12% p.a. on Land Base from S.9 Gazette publication date to award date |
| **CBA Act 1957 (Sec 14(1) Agreed)**| $\text{Agreed Rate} \times \text{Acres}$ | 30% on (Land Base + Valuation Assets) | 12% p.a. on Land Base from S.9 date to award date |
| **Direct Purchase (Mode 6)** | $\text{Negotiated Private Rate} \times \text{Acres}$ | 0% (Lump sum negotiated consideration) | 0% |

- **Multiplication Factor Scope**: Multiplication factors ($1.00$ to $2.00$) apply strictly to RFCTLARR 2013 based on distance from urban limits. Bypassed ($1.00$) for CBA and Direct Purchase by statute.
- **Escalation Precision**: Calculated strictly on Land Base Value using exact calendar day math ($0.12 \times \text{Years}$) without floating-point degradation.
- **Banker's Rounding (`HALF_EVEN`)**: All currency awards are computed via `decimal.js` and rounded to 2 decimal places using Banker's Rounding (`roundToBankers(amount, 2)` / IEEE 754-2008 `HALF_EVEN`), eliminating cumulative roundoff bias and ensuring exact ₹0.00 valuation reconciliation.
- **Immutable Rate Snapshot**: Every compensation line item persists a complete JSONB `rate_snapshot` capturing base rates, circle rates, solatium percentage, escalation years, and timestamp for perpetual audit defense.

### 8.3 Form-XXII Award Document Generation (`DocxGeneratorEngine`) (DEC-32)

1. **Dynamic Templating Engine**: Generated from `src/lib/engines/docx/templates/Form-XXII-Template.docx` using `DocxGeneratorEngine` (`src/lib/engines/docx/generator.ts`) backed by `docxtemplater` and `pizzip`.
2. **Domain Data Resolution (`FormXXIIResolver`)**: Resolves project ceilings, plot cadastre, claimant share schedules, and detailed valuation breakdowns.
3. **Permanent Award Sequence Naming (`AWD/<PROJ>/<YYYY>/<SEQ:5>`)**: Allocated atomically via stored procedure `payroll.allocate_award_no` from sequence table `payroll.award_sequence`.
4. **CMD Sanction Execution Gate**: Permanent award allocation and document generation are gated strictly on `CmdSanction` state in `PublishAwardUseCase`. Intermediate drafts cannot mint award numbers or publish statutory Form-XXII notices.

### 8.4 Data Availability Contract (M4.9)

| # | Downstream Requirement | Source Column | Required Value | Grade & Implementation Evidence |
|---|---|---|---|---|
| C7 | Statutory Compensation Award Published | `payroll.compensation.state` | `state = 'AwardPublished'` (or `AWARD_GENERATED`) | **VERIFIED** — `PublishAwardUseCase.ts`, `ConvergenceGate.ts`, Contract C7 |
| C7b | 21-Day Award Notice Window Clearance | `claims.notification_publication.is_window_clear` | `is_window_clear = TRUE` (`FORM_XI` / Award Notice) | **VERIFIED** — `compensationWindowSweep.job.ts`, Contract C7b |

---

## 9. Module M5 — Physical Possession & Boundary Demarcation

### 9.1 Purpose & Statutory Mandates

Module M5 establishes legal and physical custody of acquired land under Section 10 of the CBA Act 1957 and Section 16 of the RFCTLARR Act 2013, proving ECL has unobstructed ground control prior to compensation disbursement.

### 9.2 Statutory Handover: Physical vs Symbolic

- **Physical Possession (Statutory Standard)**: Mandatory for CBA Act (Mode 1) and RFCTLARR Act (Mode 2). Requires on-ground pillar demarcation, perimeter traverse closure verification, verification that residential structures are demolished or vacated, and execution of Form-IV joint possession certificate.
- **Symbolic Transfer (Direct Purchase Bypass)**: In consensual Direct Purchase (Mode 6), physical possession pre-payment is statutorily bypassed per BR-4. Verification of registered private sale deed execution (`deed_reg_no IS NOT NULL`) legally permits consideration payout.

### 9.3 Boundary Demarcation Pillar Chaining & Closure Tolerance (DEC-35, BR-45)

Boundary demarcation is validated by pure domain service `BoundaryDemarcationService`:
1. **WGS84 Geodesic Standard**: Inter-pillar distances computed using the great-circle Haversine formula on the WGS84 ellipsoid ($R = 6,371,000\text{ m}$).
2. **GPS Positional Accuracy**: Every boundary demarcation GPS pillar coordinate must satisfy an accuracy threshold of $\le 3.0\text{ m}$ (`MAX_ACCURACY_THRESHOLD_METERS = 3.0`). Any coordinate exceeding $3.0\text{ m}$ uncertainty halts certification fail-closed.
3. **Strict Perimeter Closure Tolerance ($\le 0.50\text{ m}$)**: Boundary demarcation requires a closed traverse of at least 3 non-collinear pillars ($P_1, P_2, \dots, P_n$). The geodesic closure error between terminal pillar $P_n$ and origin pillar $P_1$ must satisfy:
   $$\Delta_{\text{closure}} = d(P_n, P_1) \le 0.50\text{ m} \quad (\text{`MAX_CLOSURE_ERROR_METERS = 0.5`})$$
   Demarcations with $\Delta_{\text{closure}} > 0.50\text{ m}$ fail validation loud with `CLOSURE_ERROR_EXCEEDS_TOLERANCE`.
4. **Pillar Structural Integrity**: Every pillar records physical condition (`INSTALLED_INTACT`, `DAMAGED`, `DISPLACED`, `MISSING`). Damaged or missing pillars halt statutory Form-IV generation.

### 9.4 Web-First Demarcation & Multi-Source Coordinates (DEC-19)

- Multi-source coordinate ingestion: manual coordinate tables, spatial vector uploads (**KML** / **GeoJSON**), and live W3C Geolocation API capture from web browsers.
- Real PAF census structure demolition checks: cross-references census structures from `paf.paf_family` / `paf.paf_asset` (`DEMOLISHED`, `VACATED`, `STANDING`, `NOT_FOUND`). Structures marked `STANDING` automatically set status to `INCOMPLETE`, blocking Form-IV execution until families vacate.

### 9.5 Form-IV Joint Inspection Certificate & Single-Writer Invariant (DEC-35, BR-16, BR-33)

- **Form-IV Joint Inspection Word Template**: Generated on ₹10 statutory stamp paper via `DocxGeneratorEngine` and `FormIVPossessionResolver`, featuring dual digital signatures: Colliery Manager / Project Officer and District Collector / Competent Authority.
- **Single-Writer Invariant (BR-33)**: Physical possession status `acquisition.plot_schedule.poss_status = 'TAKEN'` is written **EXCLUSIVELY** by PostgreSQL trigger `possession.on_possession_locked()` upon `possession.record.status = 'SIGNED_LOCKED'`. No application route, script, or seeder may write `'TAKEN'` directly.

### 9.6 Encroachment Eviction State Machine under PP Act 1971 (DEC-37, BR-47)

Unauthorized encroachments progress through the Public Premises (Eviction of Unauthorised Occupants) Act 1971 statutory lifecycle:
$$\text{DETECTED} \longrightarrow \text{PP_ACT_NOTICE_1_SERVED} \longrightarrow \text{EVICTION_ORDERED} \longrightarrow \text{POLICE_REQUISITIONED} \longrightarrow \text{DEMOLISHED_VACATED} \longrightarrow \text{CLOSED}$$

- **Zero-Tolerance Convergence Blocker (BR-47)**: Active encroachment statuses (`DETECTED`, `PP_ACT_NOTICE_1_SERVED`, `EVICTION_ORDERED`, `POLICE_REQUISITIONED`) immediately fail Pillar 3 (Physical Possession) in the 4-way convergence join with error code `ENCROACHMENT_ACTIVE_BLOCKER`. Payment is strictly barred until resolved (`DEMOLISHED_VACATED` or `CLOSED`).

### 9.7 Data Availability Contract (M5.9)

| # | Downstream Requirement | Source Column | Required Value | Grade & Implementation Evidence |
|---|---|---|---|---|
| C8 | Physical Possession Taken (Master Unlock) | `acquisition.plot_schedule.poss_status` | `poss_status = 'TAKEN'` (trigger written) | **VERIFIED** — `possession.on_possession_locked()`, Contract C8 |
| C8b | Form-IV Handover Record Locked | `possession.record.status` | `status = 'SIGNED_LOCKED'` | **VERIFIED** — `LockPossessionUseCase.ts`, Contract C8b |

---

## 10. Module M6 — PAF Census & 16-Digit Identity Platform

### 10.1 Purpose & Census Stepper Cadastre

Module M6 compiles the authoritative socio-economic census register of every Project Affected Family (PAF) residing on or dependent on acquired land, managing family head verification, member demographics, asset inventories, and biometric/identity cards.

### 10.2 16-Digit CSPRNG Verhoeff PAF Identifier (DEC-25, DEC-31, BR-36)

Every PAF across the platform is issued a canonical 16-digit numeric identifier:
1. **Canonical `4-11-1` Structure**:
   - **Digits 1–4 (`area_cd`)**: Zero-padded 4-digit ECL Area Code (e.g. `'4101'` for Bankola Area).
   - **Digits 5–15 (Entropy)**: 11 CSPRNG decimal digits generated via `crypto.randomInt(0, 10)` ($10^{11}$ entropy space per area).
   - **Digit 16 (Check Digit)**: Verhoeff check digit computed over digits 1–15 using Dihedral group $D_5$ permutations (`src/lib/utils/verhoeff.ts`), detecting 100% of single substitutions and adjacent transpositions.
2. **Single Stored Form (SSoT)**: Stored strictly as a pure 16-character numeric string (`'4101847293051647'`) in `paf.paf_family.paf_id`, API parameters, query strings, and QR codes.
3. **Render-Only Aadhaar Spacing**: Display grouping `'4101 8472 9305 1647'` (4-4-4-4 spacing) is produced exclusively by presentation layer `PafCardFormatter.formatDisplay()`.
4. **Strict String-Type Invariant**: `paf_id` must remain typed strictly as `string`. Casting to JavaScript `number` via `Number()` or `parseInt()` is forbidden due to IEEE-754 53-bit integer overflow ($10^{16} > 2^{53} - 1$).
5. **Multi-Layer Uniqueness Protections**:
   - *Layer 1 (Entropy)*: $10^{11}$ combinations per area code.
   - *Layer 2 (Lookahead)*: `allocatePafId` queries DB before assigning candidate ID.
   - *Layer 3 (Atomic Insert Retry)*: `PrismaPafFamilyRepository.create` retries up to 3 times on `paf_family_pkey` / `P2002` collisions on `paf_id` with fresh re-allocation.
   - *Layer 4 (In-Batch Deduplication)*: `importAgencyCensus.job.ts` tracks `seenPafIdsInBatch`, rejecting duplicates via `validation.duplicate_paf_id_in_batch`.
6. **Obituary of Legacy Slash & Hex Workarounds**: Legacy slash formats (`PAF/<PROJ>/<SEQ>`) and interim hex formats are permanently decommissioned; all URL `decodeURIComponent` workarounds and catch-all routes (`[...pafId]`) are excised.

### 10.3 Census Lifecycle & Lock Prerequisites

- Two creation paths: Form-I claim auto-promotion (Contract C15) and field survey 5-step stepper.
- Census Lock prerequisites: all family heads `pan_verified = true`, zero unresolved flagged assets, PAF cards finalized in `ACTIVE` status. Census lock emits `CENSUS_LOCKED` event, unlocking M7 R&R payroll compilation.

### 10.4 Data Availability Contract (M6.9)

| # | Downstream Requirement | Source Column | Required Value | Grade & Implementation Evidence |
|---|---|---|---|---|
| C9 | PAF Census Locked & Identity Verified | `paf.paf_family.census_state`, `pan_verified`| `census_state = 'LOCKED'` $\land$ `pan_verified = TRUE` | **VERIFIED** — `LockPafCensusUseCase.ts`, Contract C9 |
| C9b | Active PAF Digital Card Issued | `paf.paf_card.status` | `status = 'ACTIVE'` (Card Version: `FULL`) | **VERIFIED** — `GeneratePafCardUseCase.ts`, Contract C9b |

---

## 11. Module M7 — R&R Asset Payroll & Entitlement Engine

### 11.1 Purpose & Policy Frameworks (DEC-36, BR-46)

Module M7 computes statutory rehabilitation, resettlement, shifting, and vulnerability packages under the Coal India R&R Policy 2012 and RFCTLARR Act 2013 Schedule II, operating on an independent track with zero dependencies on land compensation (M4).

### 11.2 Pure Domain Entitlement Engine (`RnrEntitlementCalculationService`)

Non-discretionary statutory entitlement rules are encapsulated in `RnrEntitlementCalculationService`:
1. **Displaced Family Homestead Loss Invariant (BR-46)**: A Project Affected Family (PAF) is classified as **Displaced** strictly upon the loss of their residential dwelling / homestead structure. Families losing only agricultural or tenancy land are classified as **Affected** and are statutorily barred from housing packages and shifting allowances.
2. **Statutory Benefit Scale**:
   - **Housing Entitlement (Displaced)**: Developed Resettlement Colony House Plot ($100\text{ m}^2$ in rural areas, $50\text{ m}^2$ in urban areas) OR Cash-in-Lieu of House (₹3,00,000 rural / ₹5,00,000 urban).
   - **Transportation / Shifting Allowance (Displaced)**: Flat ₹50,000 per family.
   - **Subsistence Allowance (Displaced)**: Flat ₹36,000 (₹3,000/month for 12 months) per family.
   - **Cattle Shed / Artisan Grant**: ₹25,000 for families owning livestock, dairy, cattle shed, or artisan assets.
   - **Additional Vulnerability Grants (per-flag, DB-backed)**: Per-family statutory vulnerability grants sourced from `rnr.vulnerability_rate` — Female-headed ₹25,000, Disabled Member ₹30,000, SC/ST ₹20,000, BPL ₹15,000. No flat ₹50,000 vulnerability grant is created; eligibility is determined by `rnr.vulnerability_rate` flags, not by a flat domain-service amount.
3. **Resettlement Colony 1-Plot-per-PAF Invariant (BR-46)**: Resettlement colony plots (`rnr.colony_plot`) are allotted strictly at most once per displaced PAF family head (`paf_id`). Re-allotment attempts fail closed with `FAMILY_ALREADY_ALLOTTED`.
4. **Banker's Rounding (`HALF_EVEN`)**: All cash entitlements are computed via `decimal.js` with Banker's Rounding (`ROUND_HALF_EVEN`) to exactly 2 decimal places.

### 11.3 Data Availability Contract (M7.9)

| # | Downstream Requirement | Source Column | Required Value | Grade & Implementation Evidence |
|---|---|---|---|---|
| C10 | R&R Award Approved for Convergence | `rnr.rnr_award_payroll.state` | `state = 'RnRAwardApproved'` | **VERIFIED** — `ApproveRnrAwardPayrollUseCase.ts`, Contract C10 |
| C10b| Single Line per Asset Idempotency | `rnr.rnr_payroll_line.paf_asset_id` | `UNIQUE(paf_asset_id)` enforced in DB | **VERIFIED** — `schema.prisma:rnr_payroll_line`, Contract C10b |

---

## 12. Module M8 — Disbursement, 4-Way Convergence & Form-D Ledger

### 12.1 Purpose & Financial Execution Rails

Module M8 executes multi-party financial settlement across banking rails (RTGS/NEFT), verifies statutory 4-way convergence per payee, enforces monetary XOR entitlement burns, and permanently seals every transaction into the append-only Form-D statutory ledger.

### 12.2 Statutory 4-Way Convergence Verification Join (DEC-33, BR-43, Contract C8)

No compensation payment line or disbursement batch may be created, released, or paid unless all 4 statutory pillars are verified:

$$\text{Convergence} \iff \text{AwardPublished} \land \text{PaymentEligible} \land (\text{Possession TAKEN} \lor \text{Mode 6 DP Bypass}) \land \text{PAF Census LOCKED}$$

```
                                  4-WAY CONVERGENCE GATE
                                 (ConvergenceGate.assertConverged)
                                                │
         ┌───────────────────────┬──────────────┴──────────────┬───────────────────────┐
         ▼                       ▼                             ▼                       ▼
    [PILLAR 1]              [PILLAR 2]                    [PILLAR 3]              [PILLAR 4]
   M4 Land Award          M3 Citizen Claim              M5 Possession           M6 PAF Census
 `AwardPublished`       `PaymentEligible`            `poss_status = 'TAKEN'`       `LOCKED`
 (CMD Sanctioned        (Title Cleared &             (Pillar Chaining ≤ 0.5m    (PAN Verified &
  & 21d Notice)          21d Notice Done)             & 0 Encroachments)         Zero Flagged)
                                                               │
                                                 [Mode 6 DP Registered Deed Bypass]
```

- **Pillar 1 (Award)**: `payroll.compensation_payroll.state = 'AwardPublished'` (or `AWARD_GENERATED`).
- **Pillar 2 (Claim)**: `claims.form_i_claim.claim_state = 'PaymentEligible'` (or `TribunalDeposited` for court escrow).
- **Pillar 3 (Possession & Encroachment Zero-Tolerance)**:
  - *CBA (Mode 1) & RFCTLARR (Mode 2)*: Verified via per-payee schedule containment (`@>`), requiring `poss_status = 'TAKEN'` or `'SIGNED_LOCKED'` AND zero active PP Act 1971 encroachments (`ENCROACHMENT_ACTIVE_BLOCKER` fail-closed) (BR-47).
  - *Direct Purchase (Mode 6)*: Physical possession and encroachment blockers bypassed upon verified registered deed (`deed_reg_no IS NOT NULL`).
- **Pillar 4 (PAF Census)**: `paf.paf_family.census_state = 'LOCKED'`.
- **Fail-Closed Diagnostics**: `ConvergenceGate.assertConverged()` validates candidates and throws `ConvergenceError` fail-closed with detailed `missing_pillars` enumeration (`AWARD_NOT_PUBLISHED`, `CLAIM_NOT_PAYMENT_ELIGIBLE`, `POSSESSION_NOT_TAKEN`, `CENSUS_NOT_LOCKED`, `ENCROACHMENT_ACTIVE_BLOCKER`).

### 12.3 Form-D Append-Only Ledger & SHA-256 Idempotency Key (DEC-34, BR-44, BR-6)

1. **Database-Level Immutability**: `REVOKE UPDATE, DELETE ON disbursement.form_d_ledger` enforced at the PostgreSQL database grant level. Financial records are permanent and append-only. Corrections require negative-value reversal entries with `REV:` prefixed keys.
2. **Authoritative SHA-256 Idempotency Key**: Every financial transaction computes a cryptographic idempotency key:
   $$\text{IdempotencyKey} = \text{SHA-256}(\text{batchId} : \text{lineId} : \text{claimId} : \text{amount.toFixed(2)} : \text{ifsc})$$
   Backed by database constraint `CONSTRAINT form_d_ledger_idempotency_key_key UNIQUE (idempotency_key)`. Duplicate release requests return existing records idempotently (`already_existed = true`), mathematically eliminating duplicate payments.
3. **3-Stage Batch Lifecycle**: `DRAFT` $\to$ `RELEASED` $\to$ `SETTLED`.
   - *Release* (`ReleaseDisbursementBatchUseCase`): Authorizes release, sets Form-D ledger records to `RELEASED`, and generates RFC 4180 bank batch transmission file.
   - *Settle* (`SettleDisbursementBatchUseCase`): Records bank UTR references, sets ledger and batch states to `SETTLED`, and automatically promotes linked `claims.form_i_claim` to `Paid` in the same transaction.
4. **RFC 4180 Banking File Export**: 7-column CSV layout (Line Seq, Beneficiary Name, Account Number, IFSC, Banker's rounded Amount, Transaction Reference, Narration) and whole-batch SHA-256 `batch_hash` for banking portal validation.
5. **Ambient Database Transactions (`ITransactionManager`) (DEC-17)**: Order creation, payment release, ledger appending, XOR burns, and outbox events execute inside atomic database transactions (`runInTransaction`), preventing orphaned records on partial failure.

### 12.4 Monetary In-Lieu XOR Entitlement Burn (BR-2)

On payment completion where claimant opted for cash in lieu of employment (`opted_monetary_in_lieu = true`):
- `employment.entitlement_ledger` appends `AREA_EXHAUSTED_MONETARY`.
- Any existing nominee pool contributions from this share are marked `REVOKED`.
- `claims.share_register.share_status` transitions to `EXHAUSTED_MONETARY`.
- Permanently bars the land share from being contributed toward employment nomination.

### 12.5 Data Availability Contract (M8.9)

| # | Downstream Requirement | Source Column | Required Value | Grade & Implementation Evidence |
|---|---|---|---|---|
| C11 | Bank Settlement Completed for Nomination | `disbursement.disbursement_order.status` | `status IN ('EXECUTED', 'RECONCILED')` | **VERIFIED** — `ExecuteDisbursementPaymentUseCase.ts`, Contract C11 |
| C12 | Form-D Ledger Row Sealed & Idempotent | `disbursement.form_d_ledger.idempotency_key` | `NOT NULL` $\land$ `UNIQUE(idempotency_key)` | **VERIFIED** — `FormDLedgerService.ts`, Contract C12 |
| C13 | Monetary In-Lieu XOR Burn Registered | `employment.entitlement_ledger.event_type` | `AREA_EXHAUSTED_MONETARY` (if opted in Form-I) | **VERIFIED** — `ExecuteDisbursementPaymentUseCase.ts`, Contract C13 |

---

## 13. Module M9 — Nominee Pool Aggregation

### 13.1 Purpose & Family Aggregation Cadastre

Module M9 manages the aggregation of compensated, paid, and non-exhausted land shares from displaced families until the statutory entitlement threshold ($\ge 2.0000$ acres) is achieved to sponsor a family nominee for a mining job.

### 13.2 Statutory Eligibility Gates for Contributions

Every contribution requires:
1. `claims.share_register.share_status IN ('CONFIRMED', 'PAID')`.
2. Contributing plot schedule has `poss_status = 'TAKEN'` (or Direct Purchase registered deed).
3. Zero `AREA_EXHAUSTED_MONETARY` records for that share in `employment.entitlement_ledger` (BR-2).
4. Nominee PAN has zero `JOB_CONSUMED` records across all ECL projects (BR-1).
5. Contributing claimant opted `opted_monetary_in_lieu = false` in Form-I.

### 13.3 Pool Lifecycle & Indefinite Accumulation

$$\text{FORMING} \longrightarrow \text{THRESHOLD_MET} \longrightarrow \text{CONSUMED ★ (Permanent)}$$

- **Indefinite Accumulation**: Nominee pools are never deleted; families can accumulate fractional acreage contributions across separate acquisitions and years until reaching 2.0000 acres.
- **Trigger-Maintained Progress**: Database trigger `trg_pool_progress` maintains `pooled_acreage` and updates pool status to `THRESHOLD_MET` iff active pooled acreage $\ge 2.0000$ acres (BR-10).

### 13.4 Data Availability Contract (M9.9)

| # | Downstream Requirement | Source Column | Required Value | Grade & Implementation Evidence |
|---|---|---|---|---|
| C14 | Nominee Pool Statutory Threshold Met | `employment.nominee_pool.status`, `pooled_acreage` | `status = 'THRESHOLD_MET'` $\land$ `pooled_acreage >= 2.0000` | **VERIFIED** — `CheckApplicationGatesUseCase.ts`, Contract C14 |
| C14b| Contributing Shares Active & Unrevoked | `employment.nominee_pool_contribution.status` | `status = 'ACTIVE'` (all contributing rows) | **VERIFIED** — `CheckApplicationGatesUseCase.ts`, Contract C14b |

---

## 14. Module M10 — Employment Verification & Quota Appointment

### 14.1 Purpose & Statutory Mandates

Module M10 verifies nominee eligibility, conducts statutory public objection windows, executes mandatory female nominee counselling, and appoints nominees to permanent mining positions from the project employment quota.

### 14.2 The 8 Fail-Closed Statutory Appointment Gates

All 8 statutory gates must pass before an appointment can occur:

| Gate | Statutory Verification Check | Source Table / Layer |
|---|---|---|
| 1 | Nominee pool $\ge 2.0000$ acres in `THRESHOLD_MET` state | `employment.nominee_pool` |
| 2 | All pool contributions in `ACTIVE` status (zero revoked/burned) | `employment.nominee_pool_contribution` |
| 3 | Application state is `WEBSITE_PUBLICATION` | `employment.application` |
| 4 | 21-day public website notice window cleared with zero open objections | `claims.notification_publication` |
| 5 | Mandatory pre-employment female counselling completed (if gender = 'F') | `employment.female_counselling_data` (BR-11) |
| 6 | Candidate PAN has zero prior appointments across all ECL projects | `employment.entitlement_ledger` (BR-1) |
| 7 | Project sanctioned employment quota available (`remaining_quota > 0`) | `master.project` + `entitlement_ledger` |
| 8 | Land possession verified (`poss_status = 'TAKEN'`) joining via `schedule_id` | `acquisition.plot_schedule` (BR-33) |

### 14.3 Atomic Appointment Transaction under Project Row Lock (DEC-17, BR-7)

Appointment executes inside a single atomic database transaction under `master.project FOR UPDATE` row lock:
1. Re-verifies all 8 gates inside the row lock.
2. Allocates permanent job serial atomically: `JOB/<projCd>/<LPAD(seq,4,'0')` from `employment.job_serial_sequence`.
3. Appends immutable records to `employment.entitlement_ledger`:
   - `JOB_CONSUMED` for candidate's PAN (permanently burning PAN from another job).
   - `AREA_CONSUMED` for the 2.0000 pooled acres.
4. Transitions pool and contributing shares to `CONSUMED`.
5. Promotes application status to `APPOINTED` with assigned serial.
6. Publishes `EMPLOYMENT_APPOINTED` domain event.

### 14.4 Land Cadastre Loop Closure: Mutation to ECL Ownership

Following employment appointment and compensation settlement, land parcels are mutated in State land records to ECL ownership. `master.khatian_share.status` transitions to `'MUTATED_TO_ECL'`. This mutated acreage feeds into `acquisition.plot_schedule.previously_purchased_area` ($P$) in subsequent acquisition proposals via `PriorPurchaseResolutionService`, closing the complete cradle-to-grave land cadastre cycle.

### 14.5 Data Availability Contract (M10.9)

| # | Downstream Requirement | Source Column | Required Value | Grade & Implementation Evidence |
|---|---|---|---|---|
| C15 | Employment Appointed & Serial Minted | `employment.application.status`, `quota_serial_no` | `status = 'APPOINTED'` $\land$ `quota_serial_no IS NOT NULL` | **VERIFIED** — `appoint_nominee` Stored Procedure, Contract C15 |
| C15b| Entitlement Ledger Permanently Burned | `employment.entitlement_ledger.event_type` | `JOB_CONSUMED` $\land$ `AREA_CONSUMED` recorded | **VERIFIED** — `appoint_nominee`, `entitlement_ledger` model |

---

## 15. Cross-Module Requirements & Event Bus

### 15.1 Domain Event Bus (`EventBus`) Architecture

Asynchronous cross-module coordination is mediated exclusively through `EventBus` (`src/core/notifications/EventBus.ts`) using the Transactional Outbox pattern (`public.outbox_events`) and dispatched via `JobDispatcherService` (DEC-5, DEC-22, DEC-30):

```
                                  TRANSACTIONAL EVENT BUS
                                  (EventBus.publish / outbox)
                                               │
         ┌───────────────────┬─────────────────┼───────────────────┬───────────────────┐
         ▼                   ▼                 ▼                   ▼                   ▼
  PROJECT_LOCKED    ACQUISITION_NOTIFIED  AWARD_PUBLISHED    POSSESSION_VERIFIED  DISBURSEMENT_SETTLED
   (M1 → M2)            (M2 → M3,M5,M6)     (M4 → M5,M8)       (M5 → M8,M9)         (M8 → M9,M10)
```

| Event Identifier | Publishing Domain | Consuming Use Cases & Handlers | Statutory Reaction |
|---|---|---|---|
| `PROJECT_LOCKED` | Module M1 | `CreateProposalUseCase` | Unlocks proposal creation against sanctioned project baseline |
| `ACQUISITION_NOTIFIED` | Module M2 | `share-register/route.ts`, `paf_family`, `compensation` | Spawns parallel Land Track (claims/awards) and R&R Track (census/payroll) |
| `CLAIM_WINDOW_CLEARED` | Module M3 | `PublishAwardUseCase`, `ConvergenceGate` | Promotes claims to `PaymentEligible`; clears notice window |
| `AWARD_PUBLISHED` | Module M4 | `DispatchPossessionUseCase`, `ConvergenceGate` | Establishes compensation quantum; opens 21-day award notice |
| `POSSESSION_VERIFIED` | Module M5 | `ConvergenceGate`, `ManualMilestoneService` | Writes `poss_status = 'TAKEN'` via trigger; unlocks convergence |
| `CENSUS_LOCKED` | Module M6 | `PopulateRnrPayrollLinesUseCase`, `ConvergenceGate` | Unlocks R&R payroll generation and Pillar 4 convergence |
| `RNR_PAYROLL_APPROVED` | Module M7 | `ConvergenceGate`, `CreateDisbursementBatchUseCase` | Authorizes R&R compensation inclusion in disbursement batches |
| `DISBURSEMENT_SETTLED`| Module M8 | `ClaimsPageClient`, `NomineePoolView`, HR | Promotes claims to `Paid`; burns cash-in-lieu XOR; unlocks nomination |
| `POOL_THRESHOLD_MET` | Module M9 | `CheckApplicationGatesUseCase` | Unlocks employment application intake and website notice |
| `EMPLOYMENT_APPOINTED`| Module M10 | `entitlement_ledger`, HR appointment systems | Burns PAN from lifetime jobs; burns pooled acreage; triggers mutation |

---

## 16. External Integration (EDX) & Paper Governance

### 16.1 Design Principle: Paper-World Integration

In compliance with statutory administrative procedure, external government and judicial authorities (Ministry of Coal, State Land Acquisition Collectors, District Registrars, Courts) interact via formal physical paper documents. COALRR compiles tamper-evident dossiers, records physical dispatches and returns, tracks statutory SLAs, and advances workflow states—without requiring external actors to authenticate directly into the platform.

### 16.2 Authoritative External Exchange Inventory

| Exchange Type | External Statutory Party | Statutory Action / Purpose | SLA | Owning Module |
|---|---|---|---|---|
| `MOC_GAZETTE_S4` | Ministry of Coal (MoC) | Section 4(1) CBA Preliminary Notification | 60 days | M2 |
| `MOC_GAZETTE_S7` | Ministry of Coal (MoC) | Section 7(1) CBA Intention to Prospect | 60 days | M2 |
| `MOC_GAZETTE_S9` | Ministry of Coal (MoC) | Section 9(1) CBA Substantial Acquisition Declaration | 90 days | M2 |
| `MOC_GAZETTE_S11` | Ministry of Coal (MoC) | Section 11(1) CBA Statutory Land Vesting | 90 days | M2 |
| `STATE_LA_APPLICATION` | State LA Collector | Formal statutory acquisition requisition under RFCTLARR | 60 days | M2 |
| `STATE_COST_DEPOSIT` | State Treasury / Collector | Deposit of 100% estimated acquisition cost | 5 days | M2 |
| `STATE_RFCTLARR_19` | State Revenue Dept | Section 19 RFCTLARR Declaration Gazette | 60 days | M2 |
| `DIRECT_SALE_DEED` | District Sub-Registrar | Consensual Direct Purchase registered sale deed execution | 15 days | M2 |
| `LAWYER_TITLE_SEARCH` | Empanelled Advocate | 13-year non-encumbrance title search certificate | 15 days | M3 |
| `VALUATION_FOREST/PWD` | Forest / PWD Valuers | Expert timber, structure, and crop valuation certificates | 15 days | M4 |
| `COLLECTOR_SIGNATURE` | District Collector | Joint signature on Form-IV physical possession certificate | 5 days | M5 |
| `AGENCY_CENSUS` | Independent Survey Agency| Digital import of field socio-economic survey dataset | 60 days | M6 |
| `BANK_RTGS_ACK` | Nationalised Bank | RTGS scroll acknowledgment & UTR settlement | 2 days | M8 |
| `COURT_TRIBUNAL_DEPOSIT`| Land Acquisition Tribunal | Section 14/17 CBA reference compensation deposit | 90 days | M8 |
| `EMPLOYMENT_NOTICE_PUB` | ECL Public Website / Notice | 21-day public notification for employment objections | 21 days | M10 |

---

## 17. Non-Functional Requirements

### 17.1 Performance Benchmarks

| Transaction / Capability | Maximum Latency SLA | Technical Enforcement |
|---|---|---|
| Portal Session Login & Capability Query | $< 200\text{ ms}$ | Cached permission resolution via `ConfigCacheService` (DEC-10) |
| Payee Lines Grid Render (1,000+ items) | $< 100\text{ ms}$ | TanStack Table virtualization, database-level pagination |
| Proposal Workspace Initial Hydration | $< 100\text{ ms}$ | Next.js Server Components, React Suspense, indexed queries |
| Dynamic Rule AST Condition Evaluation | $< 50\text{ ms}$ | In-process cached AST evaluator (`ConditionEvaluator.ts`) |
| Concurrent Peak Capacity | 100 enterprise + 1,000 citizens | Stateless containerized architecture, connection pooling |
| Background Job Dispatch | $< 1.0\text{ s}$ | In-process dev / Redis BullMQ prod (`JobDispatcherService`) |

### 17.2 Security & Data Protection (DPDP Act 2023)

- **PAN Storage**: Plaintext PANs are NEVER stored. Persisted strictly as deterministic HMAC-SHA256 hashes (`pan_hash`) with masked last-4 display strings (`••••••••1234`).
- **Bank Account Security**: All account numbers and IFSC details encrypted at rest using authenticated **AES-256-GCM** (`bank_details_enc`). Decryption is strictly logged in `audit.activity_log`.
- **Perimeter Edge Defense**: Next.js proxy middleware enforces edge rate limiting, CSRF protection, Content Security Policy (CSP), and strict filename sanitization against path traversal (DEC-18).
- **Date-Partitioned Storage**: File uploads are date-partitioned (`uploads/YYYY/MM/DD/...` for Local, `YYYY/MM/DD/<sha256>.<ext>` for S3). Entity folders are strictly prohibited on disk (DEC-18).

---

## 18. Database Design Standards & Catalog Governance

### 18.1 Universal Naming Convention & Foreign Key Identity (BR-19, DEC-6)

Every table, column, and foreign key constraint adheres strictly to `docs/database-naming-convention.md`:

$$\text{Column Name}(\text{FK}) \equiv \text{Column Name}(\text{Target PK})$$

- **Primary Key Explicit Identity**: Bare generic `id` columns are strictly prohibited. Every PK must be named `<entity>_id` (e.g. `user_id`, `role_id`, `file_id`, `workflow_task_id`) or use canonical business codes (`proj_cd`, `acq_mode_id`, `mouza_lgd`).
- **Strict Exception Whitelist**: Limited to self-referential chains (`parent_id`, `superseded_by`), actor tracking (`entry_by`, `updt_by`), and polymorphic checkables (`checkable_id`).
- **Catalog Verification**: 100 foreign keys across 131 base tables, 100% compliant with zero naming drift.

### 18.2 Immutable Ledgers & Database Permissions (BR-6, BR-44)

- **Form-D Permanent Ledger**: `REVOKE UPDATE, DELETE ON disbursement.form_d_ledger` permanently enforced. Adjustments require negative-value reversal rows.
- **Entitlement Ledger**: Append-only ledger recording `JOB_CONSUMED`, `AREA_CONSUMED`, and `AREA_EXHAUSTED_MONETARY`. Zero row mutations permitted.
- **Multi-Schema SQL Qualification (DEC-39)**: All PostgreSQL stored routines, triggers, and views must explicitly qualify schema names across all 13 schemas, accompanied by repository runtime fallbacks.

---

## 19. Security Requirements & Canonical RBAC Architecture

### 19.1 Enterprise Role-Based Access Control (RBAC) Standards

1. **Zero Inline Comparison Invariant**: Ad-hoc string comparisons (`user.role === 'Admin'`, `user.roles.includes(...)`, or regex matching) are strictly forbidden across UI and backend code.
2. **Canonical Guard Functions**:
   - `hasRole(user, roleName)`: Exact Title Case matching against `public.role.name`.
   - `hasPermission(user, permKey)`: Evaluates permission holding with `isPrivileged()` override.
   - `isPrivileged(user)`: Evaluates strictly to `true` iff the user holds the `'*'` wildcard permission.
   - `authorizeApi(permissionKey)`: API route middleware returning standard HTTP 401/403 responses.
3. **Title Case Role Invariant**: All role references must use canonical Title Case (`'Land Clerk'`, `'Area General Manager'`, `'Surveyor'`, `'Colliery Manager'`, `'Project Agent'`, `'GM LRE'`, `'Director'`, `'Super Administrator'`). Lowercase snake_case role strings are completely eradicated from catalog tables and code (DEC-16).
4. **Wildcard Privilege Separation (BR-15)**: Only `Super Administrator` holds `'*'`. Executive directors hold broad statutory domain permissions but are barred from wildcard and role management privileges.

---

## 20. UI/UX Requirements

### 20.1 Enterprise Workspace Architecture (12-Column Grid)

- **Header / ProcessActionCenter**: Dynamic state badge, allowed action buttons filtered by active FSM state and user role, SLA countdowns.
- **Left 8 Columns (Operational Canvas)**: Tabbed module workspace containing Cadastre Plot Schedule, Section Status Cards (`SectionStatusCards.tsx`), Dynamic Checklist (`GenericChecklistWorkspace`), Document Vault, and Milestones Timeline.
- **Right 4 Columns (Governance Rail)**: Multi-signatory Approval Panel, Immutable Workflow Timeline, Outbox SSE Real-time Feed, and Budget/Quota KPI Tiles.

### 20.2 Shared Component Standards & Utils Reuse-First (DEC-20)

- **Utils Reuse-First**: Strictly import from canonical utilities (`src/lib/utils/formatters.ts` for INR, dates, numbers; `src/shared/utils/plot.utils.ts` for clean plot numbers and BigInt composites). Local duplicate helpers and aliased re-imports are strictly banned.
- **Real-Time Synchronisation**: `useDashboardRealtime` listens to Server-Sent Events from `/api/workflow/realtime/stream`, invalidating React Query cache keys (`['dashboard']`, `['workflow-inbox']`) for instant multi-user synchronization without polling loops.

---

## 21. Testing & Verification Requirements

### 21.1 CI Verification Gates

| CI Gate | Command / Script | Verification Criteria |
|---|---|---|
| **TypeScript Compilation** | `npx tsc --noEmit` | Zero TypeScript errors across all modules, tests, and scripts |
| **Schema Memory Freshness** | `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts` | 100% cryptographic SHA-256 match between DB catalog and schema map |
| **Workflow State Drift** | `npx vitest run tests/unit/workflow/workflow-state-drift.test.ts` | Zero drift between `WORKFLOW_STATES` config and `public.workflow_states` |
| **Data Contract Guards** | `npx vitest run tests/integration/contracts/` | Two-sided contract verification (positive pass + negative fail-closed) |
| **Boundary Demarcation** | `npx vitest run tests/unit/possession/boundary-demarcation.test.ts` | Geodesic closure $\le 0.50\text{ m}$ and GPS accuracy $\le 3.0\text{ m}$ |
| **Verhoeff & PAF Identity**| `npx vitest run tests/unit/domain/PafId.test.ts` | 10,000 property iterations; 100% detection of transpositions |
| **Compensation Math** | `npx vitest run tests/unit/payrolls/compensation-math.test.ts` | Exact Banker's Rounding parity between TypeScript and PostgreSQL |

---

## 22. Compliance & Statutory Frameworks

| Statutory Instrument | Legal Scope | Platform Technical Enforcement |
|---|---|---|
| **CBA (A&D) Act 1957** | Central Govt Coal Land Acquisition | S.4, S.7, S.9, S.11 notifications, 30% solatium, 12% escalation, Section 10 possession |
| **RFCTLARR Act 2013** | State Land Acquisition & R&R | SIA notifications, multiplication factors, 100% solatium, Schedule II R&R entitlements |
| **CIL R&R Policy 2012** | Coal India Resettlement & Employment | 2.0000-acre threshold, 1-job-per-PAN, money/job XOR burn, 1-plot-per-PAF colony |
| **PP Act 1971** | Public Premises Eviction | 6-stage eviction state machine; active encroachments block convergence |
| **DPDP Act 2023** | Digital Personal Data Protection | HMAC-SHA256 PAN hashing, AES-256-GCM bank encryption, citizen consent logging |
| **Forest Conservation Act 1980** | Forest Land Diversion | Stage-I / Stage-II forest clearance tracking via EDX dossiers |

---

## 23. Glossary

| Term | Statutory & Technical Definition |
|---|---|
| **Annexure A/B/C** | Cadastral plot schedule classification: Annexure A (Fresh unencumbered land, $P = 0$), Annexure B (Prior ECL purchases excluded, $P > 0$), Annexure C (Operative net acquisition schedule, $T - P$). Golden Invariant: $\sum B + \sum C \equiv \sum T$. |
| **Banker's Rounding** | IEEE 754-2008 `ROUND_HALF_EVEN` rounding to nearest even digit, eliminating cumulative upward rounding bias across large financial payrolls. |
| **Convergence Gate** | Statutory 4-way join gate verifying Award Published, Claim Eligible, Possession Taken (or DP bypass), and Census Locked before releasing compensation funds. |
| **DocxGeneratorEngine**| Server-side document engine generating legally admissible DOCX/PDF statutory certificates (Form-XXII, Form-IV) from validated templates. |
| **EDX** | External Dossier Exchange; system subsystem tracking physical paper exchanges and SLAs with external government bodies. |
| **Encroachment Blocker**| Statutory gate rule (BR-47) barring compensation disbursement on parcels with active unauthorized occupants under the PP Act 1971. |
| **Form-D Ledger** | Permanent append-only statutory financial accounting ledger with database-level `REVOKE UPDATE, DELETE`. |
| **Idempotency Key** | Cryptographic SHA-256 hash identifying a financial payment line, preventing duplicate payouts upon network retries. |
| **PAF ID (16-Digit)**| 16-digit numeric civil identifier for Project Affected Families: 4-digit Area Code, 11 CSPRNG digits, and 1 Verhoeff check digit. |
| **SectionRegistry** | Pure domain evaluator dynamically deriving subsection completion from live database tables without storing boolean flags. |
| **Single-Writer Spine**| Architectural invariant wherein `TaskWorkflowEngine` is the sole authorized writer to workflow status columns. |
| **Verhoeff Algorithm** | Dihedral group $D_5$ check-digit algorithm detecting 100% of single-digit transcription errors and adjacent transpositions. |
| **XOR Burn** | Statutory rule burning a land loser's employment eligibility upon receiving monetary compensation in lieu of employment. |

---

## 24. Appendices

### Appendix A: Canonical Permission Matrix

All permissions are registered under the canonical `'web'` guard namespace:

| Permission Key | Guard | Authorized Canonical Roles |
|---|---|---|
| `project.view` | web | All enterprise roles |
| `project.create` | web | Land Clerk, Area Land Officer, Super Administrator |
| `project.lock` | web | Area General Manager, GM LRE, Director, Super Administrator |
| `proposal.view` | web | All enterprise roles |
| `proposal.create` | web | Land Clerk, Surveyor, Area Land Officer |
| `proposal.submit` | web | Land Clerk, Project Agent, Area Land Officer |
| `proposal.approve` | web | Colliery Manager, Area General Manager, GM LRE, Director |
| `claim.view` | web | Surveyor, Land Clerk, Area Land Officer, HQ Roles, Citizen (own) |
| `claim.scrutiny` | web | Area Land Officer, Legal Officer, GM LRE |
| `claim.publish` | web | Area General Manager, GM LRE |
| `payroll.view` | web | Surveyor, Area Land Cell Member, Area Finance Manager, GM Finance |
| `payroll.create` | web | Surveyor, Land Clerk |
| `payroll.award.publish` | web | Area General Manager, GM LRE, Director |
| `possession.dispatch` | web | Land Clerk, Area Land Officer, Area General Manager |
| `possession.sign_manager`| web | Colliery Manager, Project Officer |
| `paf.record` | web | Surveyor, Land Clerk |
| `paf.lock` | web | Area General Manager, GM LRE |
| `disbursement.execute` | web | Area Finance Manager, GM Finance |
| `employment.appoint` | web | HQ Personnel, Director, CMD |
| `edx.dispatch` / `record` | web | Land Officer LRE, GM LRE |
| `ledger.view` | web | All enterprise roles (read-only audit) |
| `role.manage` | web | Super Administrator (solely) |
| `*` (Wildcard) | web | Super Administrator (solely) |

### Appendix B: Statutory Valuation & Entitlement Rate Configurations

| Configuration Parameter | Regime / Module | Prescribed Statutory Value |
|---|---|---|
| `SOLATIUM_PCT_CBA` | CBA Act 1957 | 30% on (Land Base + Asset Valuation) |
| `SOLATIUM_PCT_RFCTLARR` | RFCTLARR Act 2013 | 100% on (Land Base + Asset Valuation) |
| `ESCALATION_PCT` | CBA / RFCTLARR | 12% per annum on Land Base from notification date |
| `MULTIPLICATION_FACTOR` | RFCTLARR Act 2013 | 1.00 (Urban) to 2.00 (Rural) |
| `DISPLACED_HOUSING_RURAL` | CIL R&R Policy 2012 | $100\text{ m}^2$ developed plot OR ₹3,00,000 cash-in-lieu |
| `DISPLACED_HOUSING_URBAN` | CIL R&R Policy 2012 | $50\text{ m}^2$ developed plot OR ₹5,00,000 cash-in-lieu |
| `DISPLACED_SHIFTING_GRANT`| CIL R&R Policy 2012 | Flat ₹50,000 per displaced family |
| `DISPLACED_SUBSISTENCE` | CIL R&R Policy 2012 | Flat ₹36,000 (₹3,000/month $\times$ 12 months) |
| `CATTLE_ARTISAN_GRANT` | CIL R&R Policy 2012 | ₹25,000 per eligible livestock/artisan family |
| `VULNERABILITY_GRANT` | CIL R&R Policy 2012 | Per-flag vulnerability grants (FEMALE_HEADED ₹25k, DISABLED_MEMBER ₹30k, SC_ST ₹20k, BPL ₹15k) sourced from `rnr.vulnerability_rate`; no flat ₹50,000 line |
| `NOMINEE_POOL_THRESHOLD` | CIL R&R Policy 2012 | $\ge 2.0000$ acres of compensated land per employment quota |

### Appendix C: Naming Convention & Key Identity Enforcement

| Catalog Entity | Primary Key Standard | Foreign Key Standard | Identity Rule |
|---|---|---|---|
| Business Entities | `<entity>_id` | `<entity>_id` | Identical match: $\text{FK} \equiv \text{Target PK}$ |
| Organizational Units | `<entity>_cd` | `<entity>_cd` | Identical match (e.g. `area_cd`, `mine_cd`) |
| Geographic Cadastre | `<entity>_lgd` | `<entity>_lgd` | Identical match (e.g. `state_lgd`, `mouza_lgd`) |
| Configuration Constants| `<entity>_code` | `<entity>_code` | Identical match (e.g. `state_code`, `module_code`) |
| Hash Identifiers | `<entity>_hash` | N/A (never FK) | SHA-256 / HMAC-SHA256 identity columns |
| Audit Trackers | Generic user FK | `<action>_by` | Approved exception (`entry_by`, `updt_by`) |
| Temporal Chains | Target entity PK | `superseded_by` | Approved exception (self-referential FK) |

### Appendix D: Database Schema Overview & Catalog Health Baseline

```
13 Schemas: acquisition, audit, citizen, claims, disbursement, edx,
            employment, master, paf, payroll, possession, public, rnr
131 Base Tables | 8 Views | 100 Foreign Keys | 0 Phantom Models
```

- **FK/PK Identity Compliance**: 98 direct identical FK matches, 2 approved self-referential exceptions (`parent_id`, `superseded_by`), 0 violations.
- **Legacy Catalog Purge (DEC-28)**: `master.checklist` (226 rows) permanently dropped. Columns `current_stage_cd` and `plots_locked` permanently dropped.
- **Multi-Schema SQL Qualification (DEC-39)**: All PostgreSQL functions and triggers explicitly qualify schema names across all 13 schemas.

### Appendix E: Inter-Module Data Availability Contract Master Matrix (C1–C15)

Authoritative reference matrix published in [`docs/module-data-contracts.md`](./module-data-contracts.md) and audited under DEC-26:

| # | Upstream Module | Downstream Module | Consuming Entry Point | Load-Bearing Status / Invariant | Status |
|---|---|---|---|---|---|
| **C1** | M1 Project Master | M2 Land Acquisition | `CreateProposalUseCase` | `master.project.status = 1` $\land$ `locked_at IS NOT NULL` | **VERIFIED** |
| **C2** | M2 Land Acquisition | M3 Citizen Claims | `share-register/route.ts` | CBA: `GazetteS9Published`; RF: `Sec19Published`; DP: `DeedExecuted` | **VERIFIED** |
| **C3** | M2 Land Acquisition | M3 Citizen Claims | `share-register/route.ts` | `plot_schedule.acq_status NOT IN ('DROPPED')` $\land$ `annexure_state != 'B'` | **VERIFIED** |
| **C4** | M2 Land Acquisition | M4 Compensation Payroll | `AddPayrollLineUseCase` | `annexure_state != 'B'` $\land$ `acq_status != 'DROPPED'` $\land$ `available_area > 0` | **VERIFIED** |
| **C5** | M3 Citizen Claims | M4 Compensation Payroll | `payroll.get_eligible_shares`| `share_register.register_locked_ts IS NOT NULL` $\land$ `status IN (UNCLAIMED, CLAIMED)` | **VERIFIED** |
| **C6** | M3 Citizen Claims | M8 Disbursement | `ConvergenceGate.ts` | `claims.form_i_claim.claim_state = 'PaymentEligible'` (or `TribunalDeposited`) | **VERIFIED** |
| **C7** | M4 Compensation Payroll| M5 Possession / M8 Disb | `PublishAwardUseCase.ts` | `payroll.compensation.state = 'AwardPublished'` $\land$ 21d notice cleared | **VERIFIED** |
| **C8** | M5 Physical Possession | M8 Disbursement | `possession.on_possession_locked` | `plot_schedule.poss_status = 'TAKEN'` (trigger written) $\land$ 0 active encroachments | **VERIFIED** |
| **C9** | M6 PAF Census | M7 R&R Asset Payroll | `PrismaRnrPayrollRepository` | `paf.paf_family.census_state = 'LOCKED'` $\land$ `pan_verified = TRUE` | **VERIFIED** |
| **C10**| M7 R&R Asset Payroll | M8 Disbursement | `ConvergenceGate.ts` | `rnr.rnr_award_payroll.state = 'RnRAwardApproved'` | **VERIFIED** |
| **C11**| M8 Disbursement | M9 Nominee Pool | `ExecuteDisbursementPaymentUseCase`| `disbursement_order.status IN ('EXECUTED', 'RECONCILED')` $\land$ Form-D sealed | **VERIFIED** |
| **C12**| M8 Disbursement | M9 Nominee Pool | `ExecuteDisbursementPaymentUseCase`| Cash-in-Lieu XOR: `opted_monetary_in_lieu = true` $\implies$ `EXHAUSTED_MONETARY` | **VERIFIED** |
| **C13**| M9 Nominee Pool | M10 Employment | `CheckApplicationGatesUseCase` | `nominee_pool.status = 'THRESHOLD_MET'` ($\ge 2.0000$ ac) $\land$ contributions ACTIVE | **VERIFIED** |
| **C14**| M10 Employment | Enterprise HR / Board | `appoint_nominee` (SP) | `application.status = 'APPOINTED'` under `master.project FOR UPDATE` row lock | **VERIFIED** |
| **C15**| M3 Citizen Claims | M6 PAF Census | `onClaimPaymentEligible.reaction`| `form_i_claim.claim_state = 'PaymentEligible'` $\implies$ Auto-create `paf.paf_family` | **VERIFIED** |

### Appendix F: Architectural Decisions Registry (DEC-1 through DEC-39)

- **DEC-1**: Incremental Development-On without Database Wipe & Re-baseline.
- **DEC-2**: Clean Architecture and Domain-Driven Design Layering across `src/`.
- **DEC-3**: Cryptographic & Architectural Separation of Citizen and Enterprise Realms.
- **DEC-4**: Database-Seeded Workflow State Machines as SSoT (`workflow_states`).
- **DEC-5**: Centralized Asynchronous Job Execution via `JobDispatcherService`.
- **DEC-6**: Universal Foreign Key & Primary Key Naming Identity ($\text{FK} \equiv \text{Target PK}$).
- **DEC-7**: Epoch-Second Time Convention and `nowEpoch()` Gate.
- **DEC-8**: PAF Identifier Sequence Keyed by Project Code (not Proposal).
- **DEC-9**: Dossier Seal at Apex Entry (CR4) — Whitelist Mutation-Set + Byte-Carrying ZIP.
- **DEC-10**: PermissionCache Freshness — Config-Driven TTL + Gated Admin Invalidation.
- **DEC-11**: M58/M60/M61 Pending Invariants & CR1/CR2 Coupling Requirements.
- **DEC-12**: Migration-Status CI Gate — README Registry vs Live DB Probes.
- **DEC-13**: Retiring Sequential PAF ID Sequence in Favor of Sample-Code PAF ID.
- **DEC-14**: Schema Alignment — Relocating Proposal Snapshots to `acquisition` and Logs to `audit`.
- **DEC-15**: Unified Document Instance Retrieval and Deprecation of Ad-Hoc Endpoints.
- **DEC-16**: Strict API Route Clean Architecture Layering & Outbox Real-Time SSE Pattern.
- **DEC-17**: Ambient Database Transaction & Rollback Management via `ITransactionManager`.
- **DEC-18**: Infrastructure Formalization — Date-Partitioned Storage, Container Slimming & Perimeter Defense.
- **DEC-19**: Web-First Physical Possession Architecture & Multi-Source Coordinates.
- **DEC-20**: Shared Utils Reuse-First — Canonical Formatting & Display SSoT.
- **DEC-21**: Universal Database-Driven Workflow State Machine & `state_code` Harmonization.
- **DEC-22**: Configurable Notification Subsystem & Outbox Repository Decoupling.
- **DEC-23**: M2/M3 Master-Slice Ownership Topology, Share Register Bridge & Tally Matching Engine.
- **DEC-24**: Khatian Share Uniqueness Scoped to Plot Extent (`master.khatian_plot`).
- **DEC-25**: 16-Digit Numeric Aadhaar-Style PAF Identifier with Embedded Area Traceability.
- **DEC-26**: Inter-Module Data Availability Contract Audit & Fail-Closed Guard Governance.
- **DEC-27**: Unified Workflow Routing Action Pipeline, Review-Only Forwarding & Pinning.
- **DEC-28**: Workflow Simplification Deletion Migration: No ORs, Single-Writer Spine, Net-Negative Result.
- **DEC-29**: M1 & M2 Production Data Sanitization & Orphan Purge (Migration M76).
- **DEC-30**: Domain Event Handler Decoupling & Elimination of Direct DB Calls in Jobs.
- **DEC-31**: Ratification of 16-Digit CSPRNG Verhoeff PAF ID (`4-11-1`) Structure.
- **DEC-32**: Form-XXII Award Document Generation & Templating via `DocxGeneratorEngine`.
- **DEC-33**: Statutory 4-Way Convergence Verification Join before Batch Allocation.
- **DEC-34**: Form-D Append-Only Ledger & Cryptographic Idempotency Key ($C9$).
- **DEC-35**: Boundary Demarcation Pillar Chaining, Geodesic Closure ($\le 0.50\text{ m}$) & Form-IV Certification.
- **DEC-36**: CIL R&R Policy 2012 / RFCTLARR Schedule II Entitlement Engine & 1-Plot Colony Invariant.
- **DEC-37**: Zero-Tolerance Active Encroachment Blocker on Statutory 4-Way Convergence Gate.
- **DEC-38**: Form-I Citizen Intake vs Internal ECL Registry Boundary Enforcement.
- **DEC-39**: Multi-Schema SQL Stored Procedure Qualification Invariant & Runtime Fallbacks.

### Appendix G: Business Invariants Master Index (BR-1 through BR-47)

- **BR-1**: One Job per PAN Lifetime Limit.
- **BR-2**: Money OR Job Entitlement Burn (XOR Invariant).
- **BR-3**: Single Payment per Payroll Line (Double-Pay Prevention).
- **BR-4**: Possession-Before-Payment Sequence (Direct Purchase bypass on registered deed).
- **BR-5**: Per-Payee Convergence Isolation (Order line containment evaluation).
- **BR-6**: Append-Only Immutable Financial Ledger (`REVOKE UPDATE, DELETE`).
- **BR-7**: Atomic Job Serial Allocation under Project Row-Lock (`master.project FOR UPDATE`).
- **BR-8**: Statutory 21-Day Publication Notice Window (Automated sweep sweeps).
- **BR-9**: Annexure A/B/C Plot Classification & Golden Invariant ($B + C \equiv T$).
- **BR-10**: Nominee Pool Aggregation Threshold Requirement ($\ge 2.0000$ Acres).
- **BR-11**: Mandatory Pre-Employment Female Nominee Counselling.
- **BR-12**: Four-Eyes Dual Control on Financial Payment Execution.
- **BR-13**: Tribunal Transformation for Disputed Ownership Claims (Court Escrow).
- **BR-14**: Sensitive PII Protection & Deterministic PAN Hashing (`pan_hash`).
- **BR-15**: Super Administrator Wildcard Privilege Separation (Invariant A2).
- **BR-16**: Form-IV Dual-Signoff Physical Possession Locking (Manager + Collector).
- **BR-17**: Satellite Baseline Freeze Anti-Fraud Gate.
- **BR-18**: PAF Family Census Lock Prerequisite for R&R Payroll.
- **BR-19**: Universal Foreign Key Column Name Identity ($\text{FK} \equiv \text{Target PK}$).
- **BR-20**: Mode-Specific Workflow State Machines as Database-Seeded SSoT.
- **BR-21**: Dossier Sealing at Apex Entry & Whitelist Mutation Control.
- **BR-26**: Database Configuration Consistency & Purge Invariants.
- **BR-27**: PAF Identifier Sequence Keyed by Project Code.
- **BR-28**: PDF Primary Viewing Artifact & Statutory Signature Integrity Gate.
- **BR-29**: Mandatory Justification Comment on Workflow Hops ($\ge 20$ chars).
- **BR-30**: RoR Ownership Mathematical Closure Invariant.
- **BR-31**: First-Write-Wins Title Scrutiny & Share Tally Invariant.
- **BR-32**: Land Plot Composite BigInt & Clean Plot Numbering / Khatian ID Formula.
- **BR-33**: Single Possession-Taken Writer Invariant (`possession.on_possession_locked()`).
- **BR-34**: Inter-Module Data Availability Contracts (Single Source of Truth).
- **BR-35**: Routing Action Invariants & Mandatory Justification Gate.
- **BR-36**: PAF Identifier 16-Digit Verhoeff-Checked Numeric Code (Single Stored Form).
- **BR-37**: Complete-Task Assignment Pinning & Safe Re-Execution Protocol.
- **BR-38**: One-Owner Architecture Table (SSoT State Resolution).
- **BR-39**: Routing Action Immutability & Supersede-Only Correction.
- **BR-40**: Review-Only Never Advances State (`REVIEW_REQUEST` / `REVIEW_RESPONSE`).
- **BR-41**: Section Completion is Derived, Never Stored (`SectionRegistry`).
- **BR-42**: Statutory Compensation Calculation Engine & Banker's Rounding (`HALF_EVEN`).
- **BR-43**: Statutory 4-Way Convergence Gate Verification Join before Payment.
- **BR-44**: Form-D Append-Only Financial Ledger & SHA-256 Idempotency Key.
- **BR-45**: Boundary Demarcation Closure Tolerance ($\le 0.50\text{ m}$) & GPS Accuracy ($\le 3.0\text{ m}$).
- **BR-46**: Displaced Family Homestead Loss Invariant & 1-Plot-per-PAF Colony Invariant.
- **BR-47**: Encroachment Zero-Tolerance Blocker on Pillar 3 Physical Possession.

---

*This document is the canonical Product Requirements Document for COALRR. All statutory mandates, architectural decisions, mathematical formulations, and operational state machine specifications are ratified herein. Any proposed deviation requires a formal change request referencing the affected section and corresponding architectural decision record.*
