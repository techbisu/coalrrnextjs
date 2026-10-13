# COALRR Business Rules & Invariants Registry

> **Protocol**: Append-Only. Rules once recorded are never deleted. If a rule is altered or retired by statutory amendment or PRD revision, record a formal `SUPERSEDED` entry referencing the change request.
> **Authoritative Single Source of Truth (SSoT)** for system business invariants, statutory mandates, calculation precision, and boundary gates.

---

## Active Business Rules (BR-1 through BR-20)

### BR-1: One Job per PAN Lifetime Limit
- **Category**: Statutory Employment / Anti-Fraud Invariant
- **Rule Statement**: A citizen identified by their permanent account number (PAN) is entitled to at most one employment appointment across all CIL subsidiaries, projects, mines, and calendar years for all time.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Table: `disbursement.entitlement_ledger` (`delta_type = 'JOB_CONSUMED'`)
  - Trigger Guard: `disbursement.trg_no_duplicate_job` invoking `chk_no_duplicate_job()`
  - Application Gate: `src/application/use-cases/employment/CheckApplicationGatesUseCase.ts` (Gate ⑥ rejects if `JOB_CONSUMED` count > 0)
  - Stored Procedure: `employment.appoint_nominee`
  - Integration Test: `tests/integration/employment/concurrent-appointment.test.ts`
- **Enforcement Layer**: Triple-layer (PostgreSQL Trigger + Stored Proc + Application Gate)
- **Last Verified**: 2026-09-28

---

### BR-2: Money OR Job Entitlement Burn (XOR Invariant)
- **Category**: Land Entitlement / Statutory Rights Protection
- **Rule Statement**: For any land share, accepting monetary compensation in lieu of employment irrevocably exhausts employment eligibility for that share (XOR: Money $\oplus$ Job). Claimants choosing statutory employment eligibility (`monetary_in_lieu = false`) retain nomination rights untouched upon receiving land valuation compensation.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Table: `disbursement.entitlement_ledger` (`delta_type = 'AREA_EXHAUSTED_MONETARY'`)
  - Share Register: `claims.share_register` (`status = 'EXHAUSTED_MONETARY'`)
  - Stored Procedure: `disbursement.exhaust_for_monetary(p_share_reg_id, p_proposal_id, p_actor, p_amount)`
  - Application Use Case: `src/application/use-cases/disbursement/ExecuteDisbursementPaymentUseCase.ts` (invokes XOR burn strictly on `line.monetary_in_lieu === true`; executed inside `ITransactionManager.runInTransaction` per DEC-17)
  - Unit Test: `tests/unit/employment/xor-revocation.test.ts`
- **Enforcement Layer**: Application Use Case + Entitlement Ledger Trigger + Ambient Transaction Boundary (DEC-17)
- **Last Verified**: 2026-09-28

---

### BR-3: Single Payment per Payroll Line (Double-Pay Prevention)
- **Category**: Financial Anti-Fraud / Ledger Invariant
- **Rule Statement**: A compensation payroll line or R&R payroll line can be paid exactly once. Re-executing an existing line or creating multiple payment orders for the same payee entitlement is rejected at the database level.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Constraint: `disbursement.form_d_ledger` carries `CONSTRAINT form_d_ledger_idempotency_key_key UNIQUE (idempotency_key)`
  - Statutory Certificate: 4-signature anti-duplication certificate signed via `src/application/use-cases/payrolls/SignAntiDuplicationCertUseCase.ts`
  - Unit Test: `tests/unit/payrolls/SignAntiDuplicationCertUseCase.test.ts`
- **Enforcement Layer**: PostgreSQL Unique Constraint + Anti-Duplication Certification Ceremony
- **Last Verified**: 2026-09-28

---

### BR-4: Possession-Before-Payment Sequence
- **Category**: Acquisition Sequence / Statutory Mandate
- **Rule Statement**: In statutory acquisition modes (CBA Act Mode 1 and RFCTLARR Mode 2), compensation disbursement cannot be released until physical land possession is formally executed and locked (`SIGNED_LOCKED`) on `possession.record`. For Direct Purchase (Mode 6), possession pre-condition is bypassed in favor of registered sale deed verification (`deed_reg_no IS NOT NULL`).
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - PostgreSQL Procedure: `disbursement.check_convergence(order_id)` checks `possession.record.status = 'SIGNED_LOCKED'` for all plot schedules in `order_line.plots`
  - Application Gate: `src/application/use-cases/disbursement/CheckConvergenceUseCase.ts`
  - Unit Test: `tests/unit/possession/possession-gate.test.ts`
- **Enforcement Layer**: PostgreSQL Convergence Guard + Use Case Validation
- **Last Verified**: 2026-09-28

---

### BR-5: Per-Payee Convergence Isolation
- **Category**: Disbursement Architecture / Pipeline Resilience
- **Rule Statement**: Payment convergence is evaluated strictly per-order and per-line. An unencumbered landowner's payment is never blocked by an unrelated family's R&R objection, dispute, or incomplete survey.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Query: `disbursement.check_convergence(order_id)` uses JSONB array containment (`plots @> '[{"schedule_id": ...}]'`) to isolate only the target payee's schedules
  - Application Use Case: `src/application/use-cases/disbursement/CheckConvergenceUseCase.ts`
  - Smoke Test: `tests/integration/payroll-fork-join.smoke.test.ts`
- **Enforcement Layer**: Stored Procedure Query Isolation
- **Last Verified**: 2026-09-28

---

### BR-6: Append-Only Immutable Financial Ledger
- **Category**: Accounting Integrity / Statutory Compliance
- **Rule Statement**: Financial ledgers (`disbursement.form_d_ledger` and `disbursement.entitlement_ledger`) are strictly append-only. No UPDATE or DELETE operations are permitted under any operational condition. Corrections require explicit append-only reversal entries with negative values and `REV:` prefixed idempotency keys.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Architecture: `REVOKE UPDATE, DELETE ON disbursement.form_d_ledger`
  - Cryptographic Chain: Trigger `trg_ledger_hash` calls `compute_ledger_hash()` calculating SHA-256 hash chaining `row_hash` from `prev_hash`
  - Application Architecture: Clean repository contracts contain no update/delete methods; atomic writes coordinated via `ITransactionManager` (DEC-17)
  - Unit Test: `tests/unit/documents/audit.test.ts`
- **Enforcement Layer**: PostgreSQL Privilege Grants + Cryptographic Hash Trigger + Application Repository + Ambient Transaction Manager (DEC-17)
- **Last Verified**: 2026-09-28

---

### BR-7: Atomic Job Serial Allocation under Project Row-Lock
- **Category**: Concurrency Control / Quota Integrity
- **Rule Statement**: Allocation of permanent employment serial codes (`JOB/<proj_cd>/<seq>`) must be executed within an atomic database transaction that acquires an exclusive row-level lock (`SELECT ... FOR UPDATE`) on `master.project(proj_cd)` to guarantee sequential numbers without race conditions or quota overruns.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Stored Procedure: `employment.appoint_nominee` acquires `FOR UPDATE` lock on `master.project`
  - Sequence Table: `employment.job_serial_sequence`
  - Concurrency Test: `tests/integration/employment/concurrent-appointment.test.ts`
- **Enforcement Layer**: PostgreSQL Row-Level Lock inside Stored Procedure
- **Last Verified**: 2026-09-28

---

### BR-8: Statutory 21-Day Publication Notice Window
- **Category**: Public Transparency / Due Process
- **Rule Statement**: All land acquisition compensation awards and nominee employment lists must remain published in the public domain for a minimum statutory notice period of 21 days before execution. During this window, `workflow_freeze` blocks premature payment or appointment.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Table: `disbursement.workflow_freeze` (`freeze_type IN ('COMPENSATION_FROZEN', 'EMPLOYMENT_FROZEN')`)
  - Background Jobs: `src/core/jobs/handlers/compensationWindowSweep.job.ts` and `employmentPublicationSweep.job.ts`
  - Unit Test: `tests/unit/employment/nomination-eligibility.test.ts`
- **Enforcement Layer**: Database Workflow Freeze Table + Scheduled Background Sweep Jobs
- **Last Verified**: 2026-09-28

---

### BR-9: Annexure A/B/C Plot Classification & Golden Invariant
- **Category**: Land Acquisition Invariant / Mathematical Precision
- **Rule Statement**: Every plot in a proposal's schedule is classified based on gross RoR area $T$ and prior purchases $P$: Annexure A ($P = 0$), Annexure B ($P > 0$), and Annexure C ($T - P$). Across all statements, the Golden Invariant $\sum \text{Annexure B Area} + \sum \text{Annexure C Area} \equiv \sum \text{Gross RoR Area } (T)$ holds with 0.0000 acre tolerance.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Stored Generated Columns: `acquisition.plot_schedule.available_area` (`is_generated = 'ALWAYS' AS (total_ror_area - previously_purchased_area) STORED`) and `annexure_state` (`is_generated = 'ALWAYS' AS (CASE WHEN previously_purchased_area = 0 THEN 'ANNEXURE_A' WHEN previously_purchased_area >= total_ror_area THEN 'ANNEXURE_B' ELSE 'ANNEXURE_C' END) STORED`)
  - Range Check: `chk_previously_purchased_area_range`
  - Unit Test: `tests/unit/modules/land-acquisition/AnnexureClassification.test.ts`
- **Enforcement Layer**: PostgreSQL Stored Generated Columns + DB CHECK Constraint
- **Last Verified**: 2026-09-28

---

### BR-10: Nominee Pool Threshold Requirement ($\ge 2.0000$ Acres)
- **Category**: Employment Entitlement / Land Pooling
- **Rule Statement**: Small landowners may pool contiguous or project-associated land shares into a collective nominee pool. A nominee application can only transition to `THRESHOLD_MET` when cumulative active pooled acreage reaches or exceeds exactly $2.0000$ acres.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Table: `employment.nominee_pool` (`pooled_acreage`, `status`)
  - Contribution Table: `employment.nominee_pool_contribution` (`share_acres`, `status = 'ACTIVE'`)
  - Trigger: `trg_nominee_pool_progress` auto-aggregates active contribution acreage
  - Unit Test: `tests/unit/employment/pool-threshold.test.ts`
- **Enforcement Layer**: PostgreSQL Trigger + Status Machine Check
- **Last Verified**: 2026-09-28

---

### BR-11: Mandatory Pre-Employment Female Nominee Counselling
- **Category**: Statutory Safeguard / Gender Protection
- **Rule Statement**: Where a nominated candidate for colliery employment is female (`nominee_gender = 'F'`), statutory Form-XXIII counselling by the General Manager must be conducted and documented in `female_counselling_data` before the appointment transaction is permitted.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Column: `employment.application.female_counselling_data`
  - Gate Evaluation: `src/application/use-cases/employment/CheckApplicationGatesUseCase.ts` (Gate ⑤)
  - Stored Procedure: `employment.appoint_nominee` raises `ERR_FEMALE_COUNSELLING_REQUIRED` if female nominee lacks counselling record
  - Unit Test: `tests/unit/employment/nomination-eligibility.test.ts`
- **Enforcement Layer**: PostgreSQL Stored Procedure + Application Gate
- **Last Verified**: 2026-09-28

---

### BR-12: Four-Eyes Dual Control on Payment Execution
- **Category**: Financial Governance / Segregation of Duties
- **Rule Statement**: Execution of disbursement orders strictly requires explicit prior approval from the Area Finance Manager (`status = 'FINANCE_APPROVED'`). Direct execution from `DRAFT`, `CONVERGENCE_VERIFIED`, or `FAILED_EXECUTION` states is rejected.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Application Gate: `src/application/use-cases/disbursement/ExecuteDisbursementPaymentUseCase.ts` enforces `order.status === 'FINANCE_APPROVED'`
  - Approval Use Case: `src/application/use-cases/disbursement/ApproveDisbursementOrderUseCase.ts`
  - Integration Test: `tests/integration/payroll-fork-join.smoke.test.ts`
- **Enforcement Layer**: Application Use Case State Machine Guard
- **Last Verified**: 2026-09-28

---

### BR-13: Tribunal Transformation for Disputed Claims
- **Category**: Dispute Handling / Operations Continuity
- **Rule Statement**: Disputed land claims (e.g. title lawsuits between heirs) must not halt physical possession for coal mining. Disputed orders are transformed to `TRIBUNAL` payee type, stripping personal bank details and routing funds into the District Legal Tribunal court account (`master.court_account`), updating claim status to `'TribunalDeposited'`.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Application Use Case: `src/application/use-cases/disbursement/TransformToTribunalUseCase.ts`
  - Database Table: `disbursement.order` (`payee_type = 'TRIBUNAL'`, `court_id`), `claims.form_i_claim` (`status = 'TribunalDeposited'`)
  - Unit Test: `tests/unit/workflow/WorkflowSnapshotRouteAndService.test.ts`
- **Enforcement Layer**: Application Transformation Service + DB Court Account
- **Last Verified**: 2026-09-28

---

### BR-14: Sensitive PII Encryption & Canonical PAN Hashing
- **Category**: Data Privacy / DPDP Act 2023 Compliance
- **Rule Statement**: Bank account details (account number, IFSC code, branch) must be encrypted using authenticated AES-256-GCM. PAN numbers must never be stored as plaintext; identity derivation is strictly deterministic HMAC-SHA256 (`pan_hash = sha256('PAN:' + upper(trim(pan)))`). PAN hash columns are never foreign-keyed.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Crypto Service: `src/core/security/IdentityCryptoService.ts`
  - Database Columns: `master.land_owner.pan_hash`, `citizen.account.pan_hash`, `disbursement.order.bank_details_enc`
  - Unit Test: `tests/unit/domain/value-objects/PanNumber.test.ts`
- **Enforcement Layer**: Cryptographic Domain Service + Zod Transformers
- **Last Verified**: 2026-09-28

---

### BR-15: Super Administrator Wildcard Privilege Separation
- **Category**: RBAC Security / Least Privilege
- **Rule Statement**: The `'*'` wildcard permission is strictly reserved for the `Super Administrator` system role. Executive roles (including `Director`) hold comprehensive domain authority but are strictly excluded from `'*'` and `'role.manage'`, maintaining strict segregation between operational authority and RBAC security administration.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Role Seed: `prisma/seed/role.seed.ts`
  - Authorization Guards: `src/core/authorization/utils/auth-user-guards.ts` (`isPrivileged`)
  - Unit Test: `tests/unit/core/authorization/rbac-invariants.test.ts`
- **Enforcement Layer**: RBAC Middleware + Seed Invariants
- **Last Verified**: 2026-09-28

---

### BR-16: Form-IV Dual-Signoff Physical Possession Locking
- **Category**: Physical Possession / Statutory Handover
- **Rule Statement**: Handing and taking over physical possession requires dual execution of Form-IV on ₹10 stamp paper: digital endorsement by the Colliery/Mine Manager followed by physical signing by the District Collector/Revenue Authority. Once dual sign-off is complete, `possession.record` transitions to immutable `SIGNED_LOCKED`. Any post-lock boundary corrections or resurveys must proceed through an atomic amendment chain (`SupersedePossessionRecordUseCase`, DEC-17).
- **Verification Status**: **HOLDS** (Re-verified 2026-10-09 post-Module 5 overhaul)
- **Code & Catalog Evidence**:
  - Database Table: `possession.record` (`status = 'SIGNED_LOCKED'`, `collector_signed`, `collector_signed_name`, `collector_signed_date`, `collector_proof_file_id`, `superseded_by`)
  - Application Use Cases: `DispatchPossessionUseCase.ts`, `RecordWebFieldInspectionUseCase.ts`, `VerifyGeotagUseCase.ts`, `RecordCollectorPaperSignUseCase.ts`, `LockPossessionUseCase.ts`, `SupersedePossessionRecordUseCase.ts`
  - UI Modals: `FieldInspectionModal.tsx`, `RecordCollectorSignModal.tsx`, `SignLockPossessionModal.tsx`
  - Unit Tests: `tests/unit/possession/lock-possession.test.ts` (6 tests), `tests/unit/possession/m5-usecases.test.ts` (12 tests)
- **Enforcement Layer**: Possession Record State Machine + Signature Audit (`Audit.logCustomAction`) + PostgreSQL Immutability Trigger (`on_possession_locked`)
- **Last Verified**: 2026-10-09

---

### BR-17: Satellite Baseline Freeze Anti-Fraud Gate
- **Category**: Anti-Fraud / Valuation & Possession Integrity
- **Rule Statement**: High-resolution satellite imagery captured at the Section 9/19 statutory notification date establishes the immovable baseline in `master.satellite_freeze`. Any physical structures erected after this freeze date detected via GIS differential analysis are disqualified from compensation. In Module 5 field inspection, on-ground PAF census structures are cross-referenced against `master.satellite_freeze` via PostGIS-free in-memory ray-casting; unvacated standing structures transition the record to `INCOMPLETE`, blocking Form-IV execution.
- **Verification Status**: **HOLDS** (Re-verified 2026-10-09 post-Module 5 overhaul)
- **Code & Catalog Evidence**:
  - Database Table: `master.satellite_freeze`, `possession.record` (`structure_check`, `freeze_diff`, `status`)
  - Repository & Use Cases: `PrismaPossessionRepository.checkFreezeDiff`, `RecordWebFieldInspectionUseCase.ts`, `LockPossessionUseCase.ts`
  - Unit Tests: `tests/unit/possession/possession-gate.test.ts` (14 tests), `tests/unit/possession/lock-possession.test.ts` (6 tests), `tests/unit/possession/m5-usecases.test.ts` (12 tests)
- **Enforcement Layer**: In-Memory Polygon Ray-Casting + Possession Record State Machine Guard + Valuation Checklist
- **Last Verified**: 2026-10-09

---

### BR-18: PAF Family Census Lock Prerequisite for R&R Payroll
- **Category**: Rehabilitation & Resettlement / Census Integrity
- **Rule Statement**: R&R compensation and entitlement lines can only be calculated and approved when the corresponding Project Affected Family record in `paf.paf_family` is in `LOCKED` status with verified family member census.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Table: `paf.paf_family` (`status = 'LOCKED'`), `paf.paf_card`
  - Application Use Case: `src/application/use-cases/rnr-payrolls/CreateRnrPayrollUseCase.ts`
  - Unit Test: `tests/unit/rnr-payrolls/rnr-calculation.test.ts`
- **Enforcement Layer**: R&R Payroll Use Case Validation
- **Last Verified**: 2026-09-28

---

### BR-19: Foreign Key Column Name Identity Convention
- **Category**: Database Architecture / Schema Consistency
- **Rule Statement**: Every foreign key column in the PostgreSQL catalog must identically match the column name of the target primary key it references: $\text{Column Name}(\text{FK}) \equiv \text{Column Name}(\text{Target PK})$. Bare `id` primary keys are forbidden; approved exceptions are strictly limited to self-referential hierarchies (`parent_id`, `superseded_by`) and actor tracking (`entry_by`, `updt_by`).
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Architectural Standard: `docs/database-naming-convention.md`
  - Migration Alignment: `db/migrations/M52_fk_name_identity_alignment.sql`
  - Catalog Verification: `.agent-memory/schema-map.md` Appendix A
  - Freshness Guard: `tests/unit/memory/schema-memory-fresh.test.ts`
- **Enforcement Layer**: Automated Schema Memory Freshness CI Test
- **Last Verified**: 2026-09-28

---

### BR-20: Mode-Specific State Machines as DB-Seeded SSoT
- **Category**: Process Platform / Workflow Engine
- **Rule Statement**: Workflow states and transitions for the three primary acquisition modes (CBA Act, Direct Purchase, RFCTLARR) are maintained in `public.workflow_states` and `public.workflow_transitions` as the authoritative Single Source of Truth. The workflow engine queries this configuration dynamically with multi-tier caching (`ConfigCacheService`), prohibiting hardcoded transition arrays in application code.
- **Verification Status**: **HOLDS** (Verified 2026-09-28)
- **Code & Catalog Evidence**:
  - Database Tables: `public.workflow_states` (101 rows), `public.workflow_transitions` (116 rows)
  - Engine: `src/core/workflow/TaskWorkflowEngine.ts`
  - Cache: `src/core/config/cache/ConfigCacheService.ts`
  - Unit Test: `tests/unit/modules/land-acquisition/LandAcqWorkflowDehardcoded.test.ts`
- **Enforcement Layer**: TaskWorkflowEngine Dynamic DB Configuration
- **Last Verified**: 2026-09-28

---

### BR-26: Database Configuration Consistency & Purge Invariants
- **Category**: Database Architecture / Configuration Consistency
- **Rule Statement**: The database configuration spine must remain 100% purged, canonicalized, and aligned across all 9 workflow machines:
  1. `workflow_state_code` on `public.process_step_group` must be non-null and resolve to a valid state in `public.workflow_states` (2-Level Hierarchical State/Phase Model).
  2. `required_permission` on `public.workflow_transitions` must be non-null and resolve to a valid permission in `public.permission`.
  3. Every step definition's `required_role` must identically match Title Case `public.role.name` (A8 tripwire).
  4. Milestone definitions must be partitioned by canonical machine codes (`LAND_SCHEDULE_CBA`, `_DP`, `_RFCTLARR`) with zero generic `LAND_SCHEDULE` or synonym duplicates.
  5. `document_template_signature.workflow_state` must reference canonical `workflow_states.state_code` rather than process step group codes.
  6. Checklist requirement rules must use standard AST grammar (`op`, `field`, `value`), and owning process definitions must declare all evaluated context fields in `config_json.context_fields`.
  7. Legacy remnants (`master.checklist`, obsolete step groups, duplicate synonym milestones) are permanently purged with zero dead rows.
- **Verification Status**: **HOLDS** (Verified 2026-09-29)
- **Code & Catalog Evidence**:
  - Migration: `db/migrations/M59_db_purge_and_reconcile_phase2.sql`
  - Automated CI Guard: `tests/unit/config/config-consistency.test.ts` (15/15 tests passing)
  - Baseline Snapshot: `scripts/audit/out/config-baseline.json`
- **Enforcement Layer**: Automated Config Consistency CI Guard (`tests/unit/config/config-consistency.test.ts`)
- **Last Verified**: 2026-09-29 (BR-26 baseline)

---

### BR-27: PAF Identifier Sequence Keyed by Project Code
- **Category**: Database Architecture / Identifier Allocation
- **Rule Statement**: PAF identifier uniqueness is scoped to the **project code**: `paf.paf_id_sequence` MUST be keyed by `proj_cd` (PK + FK → `master.project`) and `allocatePafId` MUST accept `proj_cd` only. Keying the counter by `proposal_id` re-opens `PAF/<PROJ_CD>/<SEQ>` collisions whenever two proposals share one project code. `paf.paf_family.proposal_id` and `paf.paf_family.proj_cd` MUST carry FKs (`fk_paf_family_proposal`, `fk_paf_family_project`, both `ON DELETE RESTRICT`) — orphan PAF families are invalid state.
- **Verification Status**: **HOLDS** (M62/M63 APPLIED 2026-09-29; verified live — `paf.paf_id_sequence` keyed by `proj_cd`, `fk_paf_family_proposal` + `fk_paf_family_project` present RESTRICT)
- **Code & Catalog Evidence**:
  - Migrations: `db/migrations/M62_paf_family_fk_remediation.sql`, `db/migrations/M63_paf_id_sequence_rekey.sql`
  - Code: `PrismaPafFamilyRepository.allocatePafId()` (`ON CONFLICT (proj_cd)`, `pg_advisory_xact_lock(hashtextextended(proj_cd, 0))`)
  - Model: `prisma/schema.prisma` `paf_id_sequence` (`proj_cd String @id @db.VarChar(30)`)
- **Enforcement Layer**: PK uniqueness + FK integrity post-M63; ADR DEC-8
- **Last Verified**: 2026-09-29 (M62/M63 applied + verified live; snapshot 133 tables / 9 views / 100 FKs)

---

### BR-28: PDF Primary Viewing Artifact & Statutory Signature Integrity Gate (Plan Ref: BR-27)
- **Category**: Document Platform / Statutory Security & Artifact Immutability
- **Rule Statement**: 
  1. **Immutable Version-Keyed Viewing Artifact**: The PDF is the primary viewing artifact, generated once per content version, stored in `file_record` via `public.document_instance.pdf_file_id`, and served directly from storage on every open. DOCX remains the editable, templated source artifact.
  2. **Content Fingerprint on Open**: Document correctness is derived from a canonical content fingerprint computed via `DocumentFingerprintService.computeFingerprint(...)` over template code, template version, form data, signatures, reviews, lifecycle status, and resolver payload. Open never blocks and never 404s: on fingerprint mismatch or pending generation, the stale PDF is returned immediately alongside the `X-Coalrr-Doc-Status: REGENERATING` header while background generation completes.
  3. **Statutory Signature Integrity Gate**: Any content mutation post-attestation invalidates digital signatures (`signature_data_json = []`), resets lifecycle status to `DRAFT`, and invalidates prior approvals (`review_data_json`), preventing digital forgery.
  4. **Headless Conversion Isolation**: PDF conversion runs via `LibreOfficeConversionAdapter` with isolated temporary profiles (`-env:UserInstallation=...`), concurrency throttled to max 2 concurrent jobs, and fail-loud executable path detection. Watermarks (`DRAFT` vs `APPROVED` / `SIGNED`) and verification QR codes are baked into the PDF artifact at generation time.
- **Verification Status**: **HOLDS** (Verified 2026-10-05)
- **Code & Catalog Evidence**:
  - Database Migration: `db/migrations/M65_document_instance_pdf_pipeline.sql` (`pdf_file_id`, `pdf_fingerprint`, `pdf_status`, `pdf_generated_ts`, `pdf_error_details`)
  - Domain Services: `src/modules/document-engine/domain/services/DocumentFingerprintService.ts`, `src/lib/engines/pdf/WatermarkQrBakingService.ts`, `src/lib/engines/pdf/LibreOfficeConversionAdapter.ts`
  - Generator & Use Case: `src/modules/document-engine/application/use-cases/GenerateDocumentUseCase.ts`
  - Preview & Save Routes: `src/app/api/document-engine/instances/[instanceId]/preview/route.ts`, `src/app/api/document-engine/save-form/route.ts`, `src/app/api/files/[fileId]/download/route.ts`
  - Unit Tests: `tests/unit/document-engine/signature-integrity-gate.test.ts` (7 passing tests)
- **Enforcement Layer**: PostgreSQL Schema + Domain Gate + Dedicated Preview Route + Realtime SSE
- **Last Verified**: 2026-10-05

---

### BR-21: Dossier Sealing at Apex Entry & On-Demand Polymorphic Working Docket Export
- **Category**: Statutory Integrity / Case Docket Security & Auditability
- **Rule Statement**:
  1. **Apex Entry Sealing Gate**: When an acquisition proposal enters an apex sanction state (`CmdSanctionPending` for DP/RFCTLARR or `AdministrativeApproval` for CBA), `SealDossierUseCase` automatically compiles and cryptographically seals the case docket. Sealing embeds the byte-carrying zip into `file_record` (`dossier-seal-<id>.zip`) with SHA-256 manifests, logged on the proposal timeline (`DOSSIER_SEALED`). An empty docket refuses to seal (fail-loud).
  2. **Whitelist-Only Post-Seal Mutation**: Once sealed, the docket strictly prohibits modifications outside whitelisted operations (`assertMutationAllowed`), with tampering attempts recorded as `BROKEN`.
  3. **Universal Working Docket Export**: Before apex entry (any stage where `state !== 'Drafting'`), reviewing officers across any workflow tier can download the complete working docket (`dossier-working-<code/ref>.zip`) on demand via polymorphic route `GET /api/dossier/[entityType]/[entityId]/download` and reusable component `<DownloadDossierButton>`. Prior seal artifacts are excluded from input collections to prevent recursive bloat.
- **Verification Status**: **HOLDS** (Verified 2026-10-06)
- **Code & Catalog Evidence**:
  - Application Service: `src/core/workflow/services/SealDossierUseCase.ts`
  - Universal Route: `src/app/api/dossier/[entityType]/[entityId]/download/route.ts`
  - Reusable UI Component: `src/shared/components/coalrr/dossier/DownloadDossierButton.tsx`
  - Unit Tests: `tests/unit/workflow/dossier-seal.test.ts` (13/13 passing tests)
- **Enforcement Layer**: Clean Architecture Workflow Use Case + Zod Route Validator + UserScopeService (BR-23)
- **Last Verified**: 2026-10-06

### BR-29: Mandatory Justification Comment on Every Workflow Forward/Return
- **Category**: Workflow Auditability / Timeline Integrity
- **Rule Statement**:
  1. Every workflow forward/return action through `POST /api/workflow/transition` must carry a non-empty `comments` justification — enforced unconditionally at the zod schema level (missing or whitespace-only → named 400), replacing the former per-flow `require_justification` flag. Task-completion remarks (`/api/workflow/tasks/complete`) are a separate concern and stay optional.
  2. An optional `supportingFileId` (verified `file_record` id) may accompany the action; it is linked to the action as its `file_attachment` (no re-upload) via `WorkflowActionHistoryService.recordAction({ fileAttachmentId })`.
  3. All three transition paths — intra-phase (`intra_phase_forward` / `forward_for_signature`), macro forward/return, and payroll transition — persist each action to the polymorphic `workflow_action_history` table with the SPECIFIC transition name as `action`, the actor, the comment, and the attachment id. The timeline read paths (`GET /api/workflow/[moduleCode]/[entityId]/history` and `WorkflowSnapshotQueryService.getSnapshot`, which surfaces `comments` as `justification`) render comment + attachment alongside completed tasks; the engine-level `timeline_event` PHASE_TRANSITION stream is retained in parallel (dual read paths, neither replaces the other).
  4. Deprecated free-form `target_user_id` recipient picking is rejected outside `override` mode (the only sanctioned path for routing outside the computed desk set).
  5. In Module 5 (Physical Possession), statutory amendments on locked records (`SupersedePossessionRecordUseCase`) and administrative boundary overrides (`VerifyGeotagUseCase`) strictly require non-empty justification comments enforced via Zod (`SupersedePossessionRecordSchema.reason`, `VerifyGeotagSchema.remarks`), audited via `Audit.logCustomAction`.
- **Verification Status**: **HOLDS** (Re-verified 2026-10-09 post-Module 5 overhaul)
- **Code & Catalog Evidence**:
  - Route & Schema: `src/app/api/workflow/transition/route.ts` (`WorkflowTransitionSchema.comments`, deprecated `target_user_id` guard, 3× `recordAction` call sites)
  - Possession Use Cases: `SupersedePossessionRecordUseCase.ts`, `VerifyGeotagUseCase.ts`
  - Persistence Service: `src/core/workflow/services/WorkflowActionHistoryService.ts` (`fileAttachmentId`, widened nullable labels)
  - Read Path: `src/core/workflow/services/WorkflowSnapshotQueryService.ts` (`justification: h.comments` → `WorkflowActionItem`)
  - Unit Tests: `tests/unit/workflow/transition-modes.test.ts` (16/16 passing tests), `tests/unit/possession/m5-usecases.test.ts` (12/12 passing tests)
- **Enforcement Layer**: Zod Route Validator + WorkflowActionHistoryService (file_attachment upsert) + TransitionRouter + Possession Use Cases
- **Last Verified**: 2026-10-09

---

### BR-30: RoR Ownership Mathematical Closure Invariant
- **Category**: Master Data / Mathematical Integrity
- **Rule Statement**:
  1. For any verified RoR schedule import or manual milestone intake on `master.khatian_plot`, the sum of all individual owner shares on `master.khatian_share` under that plot extent MUST equal the declared extent area:
     $$\sum_{s \in \text{Shares}(kp)} s.\text{share\_acres} \equiv kp.\text{plot\_share\_acres}$$
     Any deviation $> 0.0001$ acres causes immediate rejection of the ingestion batch (`ImportRorScheduleUseCase`).
  2. Prior to locking the share register (`LockShareRegisterUseCase`), the sum of registered slice acreages for any schedule in the proposal must not exceed the schedule's `available_area`.
- **Verification Status**: **HOLDS** (Verified 2026-10-13)
- **Code & Catalog Evidence**:
  - Application Use Cases: `src/application/use-cases/land-acquisition/ImportRorScheduleUseCase.ts`, `src/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase.ts`
  - Unit Tests: `tests/unit/modules/land-acquisition/ImportRorScheduleUseCase.test.ts`, `tests/unit/application/use-cases/land-acquisition/claims/ShareRegisterUseCases.test.ts`
- **Enforcement Layer**: Use Case Application Gates + Transaction Boundary (DEC-17)
- **Last Verified**: 2026-10-13

---

### BR-31: First-Write-Wins Title Scrutiny & Share Tally Invariant
- **Category**: Claims & Title Verification / Identity Integrity
- **Rule Statement**:
  1. **Tally Matching Engine**: Claims declared against pre-populated `claims.share_register` slices are evaluated by `ClaimTallyService`. Matching hard keys (`declared_khatian == slice.khatian_no` AND `declared_acres == slice.share_acres`) evaluates to Tier 1 `MATCH` with score $1.0000$. Inherited claims (`ownership_source = 'INHERITED'`) or fractional acreages route to Tier 2 `PENDING_REVIEW`.
  2. **First-Write-Wins Identity Backfill**: Upon legal title scrutiny clearance (`ApproveClaimUseCase`), the unverified RoR `master.land_owner` row (which was born with `pan_hash IS NULL`) is updated in place with the claimant's verified PAN (`pan_hash` and `pan_last4`), without minting duplicate `master.land_owner` entities. If the recorded owner already carries a different verified `pan_hash`, title scrutiny fails loud on identity conflict.
  3. **Case B Direct Purchase Materialization**: Claims submitted without prior RoR schedule (`share_reg_id IS NULL`) are atomically materialized into `master.land_plot`, `master.khatian`, `master.khatian_plot`, `master.khatian_share`, and `claims.share_register` upon title clearance (`MaterializeClaimUseCase`).
  4. **Heir Scrutiny Guard**: Inherited claims strictly require registered legal heir succession certificate or BL&LRO genealogical authorization before title clearance.
- **Verification Status**: **HOLDS** (Verified 2026-10-13)
- **Code & Catalog Evidence**:
  - Domain Service: `src/domain/services/claims/ClaimTallyService.ts`
  - Use Cases: `src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts`, `src/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase.ts`, `src/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.ts`
  - Unit Tests: `tests/unit/domain/services/ClaimTallyService.test.ts`, `tests/unit/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.test.ts`, `tests/unit/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.test.ts`
- **Enforcement Layer**: Domain Engine + Use Case + Database Constraints (`chk_fic_ownership`, `uq_share_register_proposal_slice`)
- **Last Verified**: 2026-10-13

---

### BR-32: Land Plot Composite BigInt & Clean Plot Numbering / Khatian ID Formula Invariant
- **Category**: Master Data / Spatial & Record of Rights Identification
- **Rule Statement**:
  1. **Plot Primary Key Representation**: In `master.land_plot`, `plot_id` (BIGINT) stores the 64-bit integer composite code formed by `state_lgd + mouza_lgd + plot_ty + plot_number + bata_no` (e.g. `1928190521101n`), resolved via `resolveCompositePlotId()`.
  2. **Clean Plot Numbering**: In `master.land_plot`, `plot_number` (VARCHAR(15)) stores exclusively the pure filtered plot number (e.g. `'101'`), derived via `extractCleanPlotNumber()` by stripping state LGD, mouza LGD, and type prefixes.
  3. **Khatian Identification Formula**: In `master.khatian`, the primary key `khatian_id` is deterministically computed as:
     $$\text{khatian\_id} = \text{mouza\_lgd} + \text{khatian\_type} + \text{khatian\_number}$$
     (e.g. mouza `2819052` + type `'1'` + khatian `'87'` $\implies$ `'2819052187'`).
  4. **Khatian Type Numeric Coding**: In `master.khatian`, `khatian_type` stores the standard numeric tenancy classification code (`'1'` = LR, `'2'` = RS, `'3'` = CS), sourced directly from `claims.form_i_claim_plot.khatian_type` (normalized via `getPlotTypeCode()`).
- **Verification Status**: **HOLDS** (Verified 2026-10-13)
- **Code & Catalog Evidence**:
  - Utility Functions: `src/shared/utils/plot.utils.ts` (`extractCleanPlotNumber`, `resolveCompositePlotId`, `getPlotTypeCode`)
  - Repository: `src/infrastructure/persistence/repositories/PrismaKhatianRepository.ts` (`getOrCreate`, `findByMouzaAndNo`)
  - Use Cases: `src/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase.ts`, `src/application/use-cases/land-acquisition/ImportRorScheduleUseCase.ts`, `src/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase.ts`
  - Unit Tests: `tests/unit/shared/utils/plot-khatian.test.ts` (10/10 passing tests)
- **Enforcement Layer**: Clean Architecture Repositories + Shared Plot Utilities + Use Cases
- **Last Verified**: 2026-10-13
