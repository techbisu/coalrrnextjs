# System Memory (MEMORY.md)

**Single Source of Truth (SSoT) for Database Topology, Business Invariants, and Schema Registry**
*Maintained in compliance with the AGENT DEVELOPMENT PROTOCOL in `AGENTS.md` and PRD v2.1.*

---

## 1. Schema Registry

### `claims.form_i_claim`
- **Description**: SSoT for verified land loser Form-I claims, citizen intake, statutory declarations, and KYC attachments.
- **Primary Key (PK)**: `id` (`text`) via `pk_claims_form_i_claim`
- **Foreign Keys (FK)**:
  - `proposal_id` -> `master.acq_proposal(proposal_id)`
  - `owner_id` -> `master.land_owner(owner_id)`
  - `citizen_id` -> `citizen.account(id)`
- **Unique Invariants**: `uq_claims_claim_code` on `claim_code`
- **Active State / Consumers**: `PrismaClaimRepository`, `FormIResolver`, `FormIIResolver`, `FormIIIResolver`, `PrismaPossessionRepository`, `PrismaDisbursementRepository`.

### `claims.form_i_claim_plot`
- **Description**: Stores individual land plots and land shares linked to a Form-I claim.
- **Primary Key (PK)**: `id` (`character varying`) via `pk_claims_form_i_claim_plot`
- **Foreign Keys (FK)**:
  - `form_i_claim_id` -> `claims.form_i_claim(id)` [ON DELETE: CASCADE]
  - `plot_schedule_id` -> `acquisition.plot_schedule(schedule_id)`
- **Unique Invariants**: Indexed by `(form_i_claim_id)`, `(plot_schedule_id)`
- **Active State / Consumers**: `PrismaClaimRepository`, `FormAResolver`, `FormIWizardView`, `FormIStatutoryDocumentView`, `ClaimReviewCertifyView`.

### `claims.grievance`
- **Description**: Domain table for dispute records, complaints, statutory window claims, and resolution outcomes.
- **Primary Key (PK)**: `id` (`text`) via `pk_claims_grievance`
- **Foreign Keys (FK)**:
  - `publication_id` -> `claims.notification_publication(publication_id)`
  - `claim_id` -> `claims.form_i_claim(id)`
  - `form_i_claim_plot_id` -> `claims.form_i_claim_plot(id)`
- **Unique Invariants**: Indexed by `(publication_id)`, `(claim_id)`
- **Active State / Consumers**: `PrismaDashboardRepository`, `GrievanceService`.

### `acquisition.plot_schedule`
- **Description**: Cadastral parcel schedule holding acquired, vested, and disputed land parcel records.
- **Primary Key (PK)**: `schedule_id` (`varchar(64)`) via `pk_plot_schedule`
- **Foreign Keys (FK)**:
  - `proposal_id` -> `master.acq_proposal(proposal_id)`
  - `mouza_id` -> `master.mouza_master(mouza_id)`
- **Unique Invariants & Generated Columns**:
  - `available_area`: `GENERATED ALWAYS AS (total_area - COALESCE(annexure_b_area, 0) - COALESCE(annexure_c_area, 0)) STORED` (Migration M53)
  - `annexure_state`: `GENERATED ALWAYS AS (...) STORED` (`UNENCUMBERED`, `PARTIAL_DISPUTE`, `TOTAL_DISPUTE`)
  - **Annexure Golden Invariant**: Annexure B (vested/possessed) + Annexure C (encumbered/disputed) $\le$ Total Area ($B + C \equiv T$).
- **Active State / Consumers**: `PlotScheduleRepository`, `FormIResolver`, `FormIIResolver`, `PossessionService`.

### `acquisition.mode_fork_reaction`
- **Description**: Mode configuration and execution reactions for land acquisition intake paths (CBA, LARR, Direct Purchase).
- **Primary Key (PK)**: `acq_mode_id`, `intake_event`
- **Unique Invariants**: Sole authoritative reaction matrix.
- **Active State / Consumers**: `LandAcqWorkflowService`, `ProposalWorkflowState`.

### `payroll.award_sequence`
- **Description**: Atomic sequential counter for generating legal compensation award codes.
- **Primary Key (PK)**: `project_id` (`varchar(64)`)
- **Active State / Consumers**: `PrismaPayrollsRepository`, `CreatePayrollUseCase`.

### `employment.nominee_pool`
- **Description**: Pools land loser acreage contributions towards the statutory 2.0-acre employment threshold.
- **Primary Key (PK)**: `pool_id` (`uuid`)
- **Active State / Consumers**: `PrismaNomineePoolRepository`, `NominationFormDRoute`, `FormAResolver`.

### `employment.nominee_pool_contribution`
- **Description**: Individual plot and claim share contributions towards a nominee pool.
- **Primary Key (PK)**: `id` (`uuid`)
- **Foreign Keys (FK)**:
  - `pool_id` -> `employment.nominee_pool(pool_id)`
  - `form_i_claim_id` -> `claims.form_i_claim(id)`
- **Unique Invariants**: `uq_contribution_pool_share` (`pool_id`, `share_reg_id`)
- **Active State / Consumers**: `PrismaNomineePoolRepository`, `nomination-form-d`.

### `document.document_template_signature`
- **Description**: Statutory digital signature matrix defining required signers, phases, and acquisition mode applicability per statutory document template. One row per `(sig_permission, workflow_state)`: acquisition modes (CBA/DP/RFCTLARR) share permission keys but are keyed by mode-scoped phase codes (e.g. `form_xvi.sign.surveyor` under `CBA_PREPARATION` / `DP_PREPARATION` / `RFCTLARR_PREPARATION`).
- **Primary Key (PK)**: `signature_rule_id` (`varchar(64)`)
- **Foreign Keys (FK)**:
  - `template_code` -> `document.document_template(template_code)`
- **Unique Invariants**: Natural uniqueness on `(template_code, sig_permission, workflow_state)` (enforced idempotently by M55 + seeder upsert); composite index on `(template_code, role_id, step_index)`.
- **Active State / Consumers**: Migration M55, `document_template_signature.seed.ts`, `SignatureService`, `DocumentEngine`, `DocumentSignatureRequirementResolver`, `/api/document-engine/workspace`.

### `disbursement.form_d_ledger`
- **Description**: SSoT permanent compensation disbursement ledger enforcing append-only immutability and SHA-256 cryptographic hash-chaining.
- **Primary Key (PK)**: `entry_id` (`uuid`)
- **Foreign Keys (FK)**:
  - `payment_order_id` -> `disbursement.payment_order(order_id)`
  - `claim_id` -> `claims.form_i_claim(id)`
- **Unique Invariants**: SHA-256 hash-chain sequence with verifiable `previous_hash` and `current_hash`. Reversals append signed negative balancing records (`REVERSAL`).
- **Active State / Consumers**: `AppendLedgerEntryUseCase`, `ListLedgerEntriesUseCase`, `PrismaDisbursementRepository`.

### `disbursement.payment_order` & `disbursement.payment_order_line`
- **Description**: Module 8 financial execution orders managing the 6-state payment lifecycle (`Draft` -> `PendingApproval` -> `FinanceApproved` -> `Processing` -> `Paid` / `Failed` / `Reversed`).
- **Primary Key (PK)**: `order_id` (`varchar(64)`), `line_id` (`varchar(64)`)
- **Active State / Consumers**: `useDisbursementActions`, `DisbursementWorkspaceView`, `PrismaDisbursementRepository`.

---

## 2. Business Rules Engine

### State Machine Invariants
1. **Form-I Claim Lifecycle**:
   - `Drafting` -> `Submitted` -> `UnderReview` -> `TitleApproved` -> `ECLApproved` -> `PaymentEligible` -> `TribunalDeposited` / `Disbursed`.
   - Immutable upon transition to `PaymentEligible`.
2. **Nomination & Employment Threshold**:
   - Minimum acreage threshold = `2.0000` acres.
   - `apply_button_unlocked` flips to `true` when `pooled_acreage >= 2.0`.
   - XOR Enforcement: If cash compensation payout is disbursed for a plot share, corresponding job pool contributions are revoked (`revoked_reason='XOR_CASH_PAYOUT'`).
3. **Annexure Invariant (Migration M53)**:
   - Cadastral plot classification enforces: Total Area ($T$) $\equiv$ Annexure B ($B$, possessed/unencumbered) $+$ Annexure C ($C$, disputed/encumbered).
   - `available_area` is a database-enforced generated column.
4. **Disbursement 6-State Lifecycle & Cryptographic Reversal**:
   - `Draft` -> `PendingApproval` -> `FinanceApproved` -> `Processing` -> `Paid` / `Failed` / `Reversed`.
   - Reversal cannot overwrite original records; it appends a signed compensating entry to `disbursement.form_d_ledger`.
5. **RBAC & Authorization Invariants**:
   - 20 canonical seeded enterprise roles structured across 4 organizational tiers (Unit, Area, HQ, Apex) plus external citizen.
   - Invariant A2: `Super Administrator` is the sole role holding the `'*'` wildcard permission. `Director` holds operational executive authority across business modules and does not hold `'*'` or `'role.manage'`.

6. **Signature Rule Phase-Keying & Mode-Affinity Resolution**:
   - Signature rules are keyed by **process phase codes** (`process_instance.current_phase`: `CBA_PREPARATION`, `DP_PREPARATION`, `RFCTLARR_PREPARATION`, ...), NOT by `acq_proposal.current_stage_cd` (`Drafting`/`Submitted` machine-state namespace).
   - Consumers (`/api/document-engine/workspace`, `DocumentSignatureRequirementResolver`) dedupe/select per `(normalized sig_permission, workflow_state)` with a shared affinity rank: exact current phase = 0, same mode prefix (`state.split('_')[0]`) = 1, universal (`workflow_state IS NULL`) = 2, foreign mode = 3; ties -> lower `display_order`.
   - Legacy pre-M55 rows (`UnitVerification`, `CrossCollieryVerification`, mixed casing) resolve via the same rank as mode-affine fallbacks until M55 canonicalizes them.

### Edge Security & Cross-Cutting Architecture
1. **Next.js Edge Middleware (`src/middleware.ts`)**:
   - Enforces enterprise Content-Security-Policy (CSP), anti-host header poisoning (`appConfig.allowedHosts`), and strips server fingerprints (`X-Powered-By`).
   - In-memory sliding-window rate limiting via `EdgeRateLimiter` (Auth: 5 req/min, Citizen: 60 req/min, Unauthenticated: 30 req/min).
   - Session inactivity timeouts (30 min enterprise, 60 min citizen) evaluated via `coalrr_session_ts`.
2. **Cross-Module Event Bus (`src/core/jobs/handlers/processDomainEvent.job.ts`)**:
   - Zero orphaned outbox events: all published domain events route to concrete reaction handlers or typed audit sinks.
   - Transactional outbox transition to `PROCESSED` with `processed_at = now()`.

---

## 3. Deprecation & Cleanup Audit Log

### Executed Removals & Schema Consolidations (September 2026)
- [x] **`public.form_i_claim`** [DELETED]: Monolithic prototype table dropped. Upgraded to `claims.form_i_claim` (SSoT) with `PRIMARY KEY (id)`.
- [x] **`public.grievance`** [DELETED]: Legacy prototype table dropped. Consolidated into `claims.grievance` (SSoT) with `PRIMARY KEY (id)`.
- [x] **`claims.mode_fork_reaction`** [DELETED]: Dead 0-row duplicate dropped. SSoT is `acquisition.mode_fork_reaction` (6 active rows).
- [x] **`rnr.award_sequence`** [DELETED]: Inactive 0-row duplicate dropped. SSoT is `payroll.award_sequence` (1 active row).
- [x] **`form_ii_claim`** [DELETED]: Phantom model in Prisma removed (0 physical DB tables).
- [x] **`nominee_plot_contribution`** [DELETED]: Phantom model in Prisma removed. Callers migrated to `employment_nominee_pool_contribution` and `form_i_claim_plot`.
- [x] **`form_i_claim_plot`** [RE-SCHEMAED]: Shifted from `public` to `claims` schema with `pk_claims_form_i_claim_plot` and foreign key cascading.
- [x] **`land_loser_master`** [DELETED]: Phantom model in Prisma removed (0 physical DB tables). Single Source of Truth for land losers/owners is `master.land_owner`.
- [x] **`public.compensation_payroll_line`** [FK REPOINTED]: Foreign key constraint `compensation_payroll_line_claim_id_fkey` repointed to `claims.form_i_claim(id)`.
- [x] **M51 Legacy Drops (`db/migrations/drop_legacy_tables.sql`)** [EXECUTED]: Dropped legacy compatibility views (`public.form_d_ledger_entry`, `public.v_annexure_b`, etc.) and deprecated `*_legacy` / `_old` tables.
- [x] **Documentation Archival (`docs/archive/`)** [EXECUTED]: Isolated obsolete pre-M51 documentation (`COALRR_Technical_Documentation_legacy.md`, `database_analysis_2026_09_16.md`, `security_audit_remediation_pre_m51.md`) with explicit deprecation alert headers.
- [x] **PRD v2.1 Living Document Alignment** [EXECUTED]: Updated 9 living doc files (`README.md`, `docs/prd.md`, `docs/developer_handbook.md`, `docs/user-management.md`, `docs/possession.md`, `docs/architecture/modules_ledger.md`, `docs/disbursement.md`, `docs/payrolls.md`, `docs/testing_and_configuration_guide.md`, `docs/architecture/modules_paf.md`).
