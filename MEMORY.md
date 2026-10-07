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
- **ECL Review & Approval Columns** (Migration `20260925140000_add_ecl_approval_columns_to_form_i_claim`):
  - `ecl_approval_status` (`VARCHAR(50)`, default `'PENDING'`)
  - `ecl_approved_at` (`TIMESTAMP(6)`)
  - `ecl_approved_by` (`VARCHAR(64)`)
- **State Machine Invariant**: Legal claim approval (`ecl_approval_status = 'APPROVED'`, `state = 'APPROVED'`) requires 100% of linked `claims.form_i_claim_plot` records to have `title_approval_status = 'APPROVED'`.
- **Active State / Consumers**: `PrismaClaimRepository`, `FormIResolver`, `FormIIResolver`, `FormIIIResolver`, `PrismaPossessionRepository`, `PrismaDisbursementRepository`, `/api/claims/[id]/approve-claim`.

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
  - `share_reg_id` -> `claims.share_register(share_reg_id)`
  - *(Note: In PostgreSQL database `employment.nominee_pool_contribution` only has foreign keys to `employment.nominee_pool` and `claims.share_register`. There is no direct physical foreign key constraint to `claims.form_i_claim`, so Prisma does not have a `form_i_claim` relation on `employment_nominee_pool_contribution`.)*
- **Unique Invariants**: `uq_contribution_pool_share` (`pool_id`, `share_reg_id`)
- **Canonical read (Option i, schema-honest, 2026-10-01)**: `include: { share_register: true }` + one batched `form_i_claim.findMany({ where: { id: { in: ids } } })` keyed by `form_i_claim_id ?? share_register.claim_id` (`include: { form_i_claim }` is invalid — no `@relation`). Applied in employment list/`[id]`/apply routes, nomination-form-d, `PrismaClaimRepository.findAll`, `FormAResolver`; `npx tsc --noEmit` clean.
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

8. **Workflow Task Identity, Role Gating & Spawn Idempotency (M2 machines)**:
   - **Authorization is server-resolved only**: transition/snapshot/task endpoints use the authenticated user's DB roles (`model_has_role` → `role`) and permissions. The client `role` body field is ignored; the `x-user-role` header may only SELECT among the user's own roles, never inject one. All role comparison goes through canonical RBAC helpers (`src/core/authorization/utils/auth-user-guards.ts`) and tier permissions via `RoleHierarchyResolver` — never raw string heuristics, email checks, or static alias maps.
   - **Phase role gate**: `workflow_task.assigned_role` values of the current phase define who may forward/return (snapshot `isAllowed` + server 403 in `/api/workflow/transition`, privileged override preserved). Apex roles (director/cmd/board) never execute digital transitions; paper sanctions are recorded by vetting/nodal officers.
   - **Spawn idempotency**: `TaskWorkflowEngine.spawnPhaseTasks` skips when the phase already has tasks (paired partial unique index `uq_workflow_task_phase_spawn` in M56); previously 528 duplicate rows accumulated on one proposal.
   - **Completion-event idempotency (spam root cause, fixed at source 2026-09-25)**: `TaskWorkflowEngine.completeTask` was an unconditional update+event — with pre-M56 duplicate PENDING tasks present, every auto-complete trigger (`onAdjacentMinesSelected`, `onCostCalcSubmitted`, checklist saves) grabbed the NEXT duplicate via `findFirst(PENDING)` and wrote its own `TASK_COMPLETED` event → 386 events (×188 'Select Adjacent Mines', ×187 'Submit Estimated Cost') on one proposal. Fixed: completion is now an ATOMIC conditional claim (`updateMany WHERE status='PENDING'`); `count===0` → idempotent no-op and ONLY the winner records the timeline event — one task can never yield two events, regardless of double-clicks/races/retries. `completeTask` is the SINGLE `TASK_COMPLETED` writer (grep-verified). Reader-side dedupe (snapshot) remains as defense-in-depth; M57 cleaned the historical rows.
   - **Timeline assignment identity**: snapshot assignment nodes carry the REAL per-phase assignee (resolved `workflow_task.assigned_user_id` → user name/designation, else `assigned_role`), never the viewer's identity.
   - **Terminal states — gate vs run-completion split (H1/H2 fixed, 2026-10-06)**: DP/RFCTLARR chains end at `AdministrativeApproved`. M56 only UPDATEd flags; M56 Part 3's check passed vacuously because NO 'AdministrativeApproved' rows existed — hence **M58** was delivered to flip `is_terminal=true` on the 3 canonical `AdministrativeApproval` rows (still ⏳ manual execution as of this write). After M58 runs, `ConfigCacheService.getTerminalStates()` (DB `workflow_states WHERE is_terminal=true`, 5-min TTL) will include `AdministrativeApproval` on all three LAND_SCHEDULE machines. That DB flag is AUTHORITATIVE but does NOT mean the run is complete: M58 only closes the apex SANCTION GATE; the run continues through gazette/deed/mutation. Two consumers previously interpreted the DB terminal flag as run-completion and were fixed:
     - `WorkflowSnapshotQueryService.getSnapshot` (L465): now computes `isGateTerminal` vs `isRunCompleteTerminal` separately. `isTerminal` (used for forward/return gating at L470/499/538/573/638/879 and display) = `isRunCompleteTerminal || currentPhase==='COMPLETED'`, where `isRunCompleteTerminal` = membership in `LAND_SCHEDULE_RUN_COMPLETION_TERMINALS` = `{Published, Rejected}` (within this file's scope; the broader `LandAcqWorkflowService.RUN_COMPLETION_TERMINAL_STATES` also includes 'Cancelled'). `isGateTerminal` (display-only) recognizes `AdministrativeApproval` on a LAND_SCHEDULE machine via the shared constant `LAND_SCHEDULE_GATE_STATE_CODE`.
     - `PrismaAcqProposalRepository.workflowPhaseToState`: after M58, `AdministrativeApproval` would otherwise map to domain `'Approved'` (because `terminalStates.has(phaseCd) && phaseCd !== 'Rejected'/'Cancelled'` falls through to `'Approved'`). Fixed: a dedicated gate branch returns `'InApproval'` for the LAND_SCHEDULE gate terminal, guarded by `LAND_SCHEDULE_GATE_TERMINALS` (the 3 machine codes from `WORKFLOW_CODES`, NOT a raw set literal). Only `Published`/`Rejected`/`Cancelled` (and any non-LAND_SCHEDULE DB-seeded terminal) map to domain `'Approved'`.
     - `LandAcqWorkflowService.forwardToPhase` was ALREADY correct before this fix: it uses `RUN_COMPLETION_TERMINAL_STATES` (incl. 'Cancelled') and explicitly does not close the instance at AdministrativeApproval (L591–595).
     - **No bare `'AdministrativeApproval'` literal at any live terminality comparison site** across the three affected files: the gate terminal is resolved from the shared constant `LAND_SCHEDULE_GATE_STATE_CODE` (snapshot) and matched via `LAND_SCHEDULE_GATE_TERMINALS.has(phaseCd)` (repo); the run-completion set is `LAND_SCHEDULE_RUN_COMPLETION_TERMINALS` (snapshot) / `RUN_COMPLETION_TERMINAL_STATES` (LandAcqWorkflowService). Comments may still name the state for reader clarity.
     - **Caveat**: `ADMINISTRATIVE_APPROVAL_IS_TERMINAL_AFTER_M58` = true only AFTER M58 is manually executed + the ConfigCacheService TTL (5 min) expires or the dev server restarts. Until then, these fixes are latent and the old (buggy) behavior persists (snapshot + repo treat AdministrativeApproval as non-terminal / not-approved because it is NOT in the DB terminal set yet).
     - Verified: `npx tsc --noEmit` exit 0; `tests/unit/core/workflow/MultiRoleWorkflowSimulation.test.ts` 6/6 pass; `tests/unit/migrations/migration-status-gate.test.ts` 8 pass / 2 skip.
   - **Review-task completion**: REVIEW/APPROVAL tasks complete via `POST /api/workflow/tasks/complete` (assignee/role/privileged guarded) — previously GM parallel reviews had no completion path and dead-ended HQ review.
   - **Timeline event dedupe (Action History)**: the legacy spawn/self-heal loop wrote one `TASK_COMPLETED` `timeline_event` per duplicate `workflow_task` row (386 events, distinct `task_id`s, SAME semantic task) — dedupe key is therefore `(event_type + lowercased task label/description/message)`, NEVER `task_id`. Implemented in `WorkflowSnapshotQueryService.getSnapshot` phaseActions (keep earliest; task_id-less PHASE_TRANSITION events are never collapsed). Verified live: Action History 390 → 17. At-rest cleanup: `db/migrations/M57_timeline_event_semantic_dedupe.sql` (⏳ manual execution; same key, keep-earliest, target-instance scoped, PHASE_TRANSITION preserved, fail-visible; optional whole-DB census/sweep commented in-file).
   - **Proposal header = live workflow phase**: detail-page AND list-page status badges read `process_instance.current_phase` (ACTIVE instance), NOT `acq_proposal.overall_status`/`current_stage_cd` — the machine columns only advance at terminal and legacy rows go stale. `PrismaAcqProposalRepository.getProposalDetailsWithPlots` overlays the live phase onto `current_stage_cd` (parallel `findFirst`); `getAllProposals` does the same for list rows via ONE batched `findMany({ entity_id: { in: proposalIds } })` — NO N+1, and NO Prisma relation exists between `acq_proposal` and `process_instance` (polymorphic `entity_type`+`entity_id` only, so `include`/`process_instances` is forbidden). Both use cases map `state: current_stage_cd || overall_status`. `StateBadge.DEFAULT_STATE_META` carries phase-code labels for DP/RFCTLARR/CBA/INITIATION/Section4-11 codes (`DP_PREPARATION`, `AdministrativeApproved`, `CBA_PREPARATION`, ...). Verified live: header 'Drafting' → 'Administrative Approved'; list API rows show live phases with honest `overall_status` fallback when no instance exists.
   - **List visibility (pre-existing, unchanged)**: the RSC `/proposals` list applies userContext OR-filters (entry_by / PENDING task assignment / timeline_event participation), so HQ/Super Admin sees only proposals they created or acted on — `/api/schedules` (different auth context) can return MORE rows than the page renders. Not a regression; scope-policy decision to revisit separately.
   - **Transition sync chokepoint (confirmed)**: `/api/workflow/transition` LAND_SCHEDULE macro-phase routing goes through `LandAcqWorkflowService.forwardToPhase`, whose `$transaction` already updates `current_stage_cd` on every forward + `overall_status` at terminal via `ConfigCacheService.getTerminalStates()` — no bypass, no extra sync needed there.
   - **Dev-server operational hazard**: a transient parse error can wedge the Turbopack dev watcher into serving its cached build-error page for EVERY route (even untouched/new files), surviving content-identical `touch`es. Remedy: fix the file, then fully restart the dev server (`npm run dev`); also removes stale React Query/session state (browser re-login may be required).
   - **Snapshot Resiliency & Pure Read-Only GET Queries**: `WorkflowSnapshotQueryService.getSnapshot()` is strictly read-only with zero mutation side-effects, eliminating poll-induced writes, latency spikes, and concurrent race conditions on snapshot GET. If an active process instance is missing, it returns a domain-aware fallback snapshot.
   - **Controlled Workflow Repair & Self-Healing**: Self-healing, workflow initialization, and stage task auto-completion (adjacent mines, cost sheets) are decoupled into `WorkflowRepairService` (`src/core/workflow/services/WorkflowRepairService.ts`). Repair operations are executed only through explicit controlled flows: dedicated endpoints (`POST /api/workflow/repair`, `POST /api/workflow/snapshot/.../repair`) or background jobs (`workflowRepair` dispatched via `JobDispatcherService`).

7. **Physical Possession Gate (M5) & PATTA Claim Verification**:
   - For Government Transfer (Mode 3) and Lease (Mode 4), Form-II (13-Point Land Use Certificate) verification is required if the acquisition proposal includes patta-holder land or patta claims.
   - `hasPattaClaims` evaluates:
     1. Plot land classification: `acquisition.plot_schedule.land_type_id` joined to `master.land_type` matching `type_name LIKE '%PATTA%'` or `category = 'PATTA'`.
     2. Claim records: Strictly scoped to `fic.proposal_id = proposalId` AND plot schedule membership (`fic.plot_id` or `claims.form_i_claim_plot.plot_schedule_id`), checking `fic.ownership_source LIKE '%PATTA%'`, `claims.share_register.owner_type = 'PATTA_HOLDER'`, or `master.land_owner.owner_type LIKE '%PATTA%'`. Broad OR predicates across unrelated proposal claims are disallowed.

### Edge Security & Cross-Cutting Architecture
1. **Next.js Edge Middleware (`src/middleware.ts`) & Security Headers (`SecurityHeadersStage`)**:
   - **Clickjacking Protection, Granular CSP `frame-src`, `object-src`, & Chromium PDF Viewer Compatibility**:
     - Strict anti-framing defaults on standard routes: `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `object-src 'none'`, and `frame-src 'self'` (WITHOUT `blob:`). This permits embedding same-origin document previews (`/api/files/.../download?preview=true`) within entity pages while keeping the page un-frameable from outside and preventing arbitrary blob URL embedding.
     - Document & workspace routes, and download endpoints (`/documents`, `/document-workspace`, `/api/document-engine`, `/api/documents`, `/api/files/*/download`, `/api/claims/*/download`, `/api/proposals/*/documents/*`, and preview endpoints): `X-Frame-Options: SAMEORIGIN`, `frame-ancestors 'self'`, `frame-src 'self'`, and `object-src 'self'` (allowing browser PDF plugin rendering without external plugin execution).
     - Specific blob viewer route strictly limited to `/documents/viewer`: `X-Frame-Options: SAMEORIGIN`, `frame-ancestors 'self'`, `frame-src 'self' blob:`, `object-src 'self' blob:`.
     - Chromium PDF Viewer Compatibility & Iframe Sandboxing: In Chromium-based browsers (Chrome/Edge), applying any `sandbox` attribute to an iframe rendering a PDF disables the internal PDF plugin, resulting in "This page has been blocked by Chrome". Native PDF preview iframes (`FilePreview.tsx`, `DocumentEngine.tsx`) omit the `sandbox` attribute by default (`DOCUMENT_PREVIEW_IFRAME_SANDBOX = undefined`), relying on `SAMEORIGIN` framing headers, strict CSP `frame-ancestors 'self'`, and `nosniff`. Untrusted arbitrary HTML content uses `UNTRUSTED_HTML_IFRAME_SANDBOX = 'allow-scripts allow-same-origin allow-popups'`.
     - Directives and allowed paths are centrally configured in `src/core/config/security.config.ts` (`securityConfig.headers.framing`, `securityConfig.headers.blobViewerRoutes`, `securityConfig.headers.documentRoutes`, `DOCUMENT_PREVIEW_IFRAME_SANDBOX`, `UNTRUSTED_HTML_IFRAME_SANDBOX`).
   - Enforces enterprise Content-Security-Policy (CSP), anti-host header poisoning (`appConfig.allowedHosts`), and strips server fingerprints (`X-Powered-By`, `Server`).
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

### Post-Migration Verification Pass (2026-09-25, after user executed M55+M56+M57)
- [x] **M55 VERIFIED APPLIED**: zero legacy/NULL `document_template_signature.workflow_state` rows; every state resolves to a live `process_step_group` code; FORM_XVI surveyor+manager+agent present for all 3 mode phases.
- [x] **M56 VERIFIED APPLIED (with gap)**: `uq_workflow_task_phase_spawn` live; zero duplicate PENDING task groups; legacy `AdministrativeApproval` neutralized — BUT the canonical `AdministrativeApproved` rows were never INSERTed (UPDATE-only migration) → **M58 delivered** (⏳ manual execution) to close the terminal-detection gap.
- [x] **M57 VERIFIED APPLIED**: target instance 13 TASK_COMPLETED (exact dry-run prediction) + 4 PHASE_TRANSITION; zero semantic dupes; no task-less events; whole-DB census clean (no other spammed instances).
- [x] **prisma db pull + generate EXECUTED** (user-ordered): schema conformed to physical reality (74+/94− lines; no model add/remove; `form_i_claim` nullability + `pk_claims_form_i_claim` + `form_i_claim_plot` cascade captured). RESULT: 17 typecheck errors in employment/claims/citizen domain (8 files) — the old schema file carried hand-added relations (`form_i_claim` include on `employment_nominee_pool_contribution`, `nominee_pool` on `employment_application`) with **NO physical FKs** (FK audit: only `form_i_claim_plot→form_i_claim` exists; `employment_nominee_pool_contribution` table missing entirely; `nominee_pool` duplicated in `employment` AND `public` schemas). These relations were hand-written in schema.prisma by a concurrent workstream and the pull reverted them to DB truth — remediation (add FKs or drop the includes) belongs to that workstream. All M2/workflow files typecheck clean.
- [x] **Database Foreign Key Topology (`employment.nominee_pool_contribution`)**: In PostgreSQL database, `employment.nominee_pool_contribution` only has foreign keys to `employment.nominee_pool` and `claims.share_register` (no direct physical foreign key constraint to `claims.form_i_claim`). Consequently, Prisma does not have a `form_i_claim` relation on `employment_nominee_pool_contribution`, so `include: { form_i_claim: ... }` cannot be used; any claim data must be looked up manually via scalar `form_i_claim_id` or resolved via `claims.share_register`.
- [x] **M65 DOCX→PDF Pipeline Optimization (2026-10-05, APPLIED & VERIFIED)**:
  - **Schema Migration**: `db/migrations/M65_document_instance_pdf_pipeline.sql` executed and verified. Added `pdf_file_id`, `pdf_fingerprint`, `pdf_status`, `pdf_generated_ts`, `pdf_error_details` to `public.document_instance` with `idx_document_instance_pdf_lookup` and partial `idx_document_instance_pdf_status`.
  - **Prisma Synchronized**: Ran `prisma db pull && prisma generate`, updated schema memory (`.agent-memory/schema-map.md`, 101 foreign keys).
  - **Primary Viewing Artifact Contract**: PDF is the primary viewing artifact, pre-baked with statutory watermarks (`DRAFT` vs `APPROVED` / `SIGNED`) and verification QR code. Served directly from browser/HTTP cache on open.
  - **Content Fingerprint on Open**: Checked on open via `GET /api/document-engine/instances/[instanceId]/preview` and `/api/files/[fileId]/download`. Fingerprint mismatches return stale PDF immediately with `X-Coalrr-Doc-Status: REGENERATING` header and trigger non-blocking atomic background generation.
  - **Statutory Signature Integrity Gate (BR-28 / Plan Ref: BR-27)**: Any form content change post-attestation invalidates all prior signatures (`signature_data_json = []`), resets status to `DRAFT`, and marks reviews invalidated in `save-form/route.ts` and `GenerateDocumentUseCase`.
  - **Mammoth Removal**: Client-side `mammoth` and `isomorphic-dompurify` removed entirely from `FilePreview.tsx` and `package.json`, replaced with native PDF iframe embed, regenerating badge, and realtime SSE refresh on `DOCUMENT_PDF_READY`.

