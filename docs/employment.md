# Module 10: Employment Verification & Appointment (M10)

## 1. Overview & Verification Status

Module 10 is the **final statutory gate and execution engine** in the land-to-employment entitlement lifecycle. It bridges citizen pooling (M9) with immutable entitlement accounting (M8).

```
┌────────────────────────┐      ┌───────────────────────────────┐      ┌─────────────────────────────┐
│  M9: Nominee Pool      │ ───► │  M10: Statutory Verification  │ ───► │  M8: Entitlement Ledger     │
│  (Pool ≥ 2.0000 acres) │      │  - Live 8-Gate Validation     │      │  - AREA_CONSUMED record     │
│  status: THRESHOLD_MET │      │  - Atomic appoint_nominee()   │      │  - JOB_CONSUMED record      │
└────────────────────────┘      └───────────────────────────────┘      └─────────────────────────────┘
                                                │
                                 Row-Locks master.project (PK: proj_cd)
                                 Allocates permanent JOB/<projCd>/<seq>
```

### Statutory Mandate
M10 answers the statutory question:
> *"Is this nominee statutorily entitled, verified across all administrative tiers, and can we appoint them WITHOUT exceeding sanctioned project quotas, violating gender counselling safeguards, or double-employing a citizen across any project in the enterprise?"*

### Implementation & Audit Status
- **Audit Status:** **FULLY REMEDIATED & VERIFIED** (Upgraded from legacy FAIL state).
- **Test Suite Status:** **6/6 Passing Integration Tests** (`tests/integration/employment/concurrent-appointment.test.ts`), verifying atomic concurrency locking, quota exhaustion, and fail-closed gate evaluations.
- **Architectural Layering:** Full compliance with Clean Architecture / DDD, strict Zod validation, server-side RBAC, and decoupled BullMQ/in-process background job dispatching.

---

## 2. The 9 Fail-Closed Statutory Gates

All 9 statutory gates are evaluated in real-time prior to and within the atomic appointment execution. The system operates on a **fail-closed** architecture: if any single condition is not met, the appointment is blocked, `employment.appoint_nominee` returns a typed error, and the database transaction aborts.

|| Gate # | Statutory Gate Name | Invariant / Evaluation Rule | Data Source / Tables Checked ||
||---|---|---|---|---|
|| **①** | **Pool Threshold Met** | Nominee pool must have achieved threshold status (`status = 'THRESHOLD_MET'`) with accumulated acreage ≥ 2.0000 acres. | `employment.nominee_pool` (`status`, `pooled_acreage`) ||
|| **②** | **All Contributions Active** | Zero contributions in `REVOKED` or `CONSUMED` state. Every contributing plot share must remain valid and unencumbered. | `employment.nominee_pool_contribution` (`status = 'ACTIVE'`) ||
|| **③** | **Canonical Application State** | Application must be at the final pre-appointment stage: `state = 'WEBSITE_PUBLICATION'`. Direct skips from earlier stages are rejected. | `employment.application` (`state`) ||
|| **④** | **21-Day Notice Window Cleared** | The statutory 21-day public notice window must have expired without unresolved disputes. There must be no active `WEBSITE_PUBLICATION` or `EMPLOYMENT_FROZEN` freeze in `disbursement.workflow_freeze`. | `disbursement.workflow_freeze` (`status != 'ACTIVE'`), `application.publication_data` ||
|| **⑤** | **Female Nominee Counselling** | If nominee is female (`nominee_gender = 'F'`), Form-XXIII pre-employment counselling must be executed and recorded (`female_counselling_data IS NOT NULL`). N/A for male/transgender. | `employment.application` (`nominee_gender`, `female_counselling_data`) ||
|| **⑥** | **Cross-Project PAN Uniqueness** | The nominee's SHA-256 hashed PAN (`payee_pan_hash`) must have **0** prior `JOB_CONSUMED` records across all projects for all time. | `disbursement.entitlement_ledger` (`delta_type = 'JOB_CONSUMED'`) ||
|| **⑦** | **Sanctioned Quota Available** | Project must have unconsumed employment quota: `total_emp_sanctioned - COUNT(JOB_CONSUMED) >= 1`. Fail-closed quota fallback is **0**, never 50. | `master.project` + `disbursement.entitlement_ledger` ||
|| **⑧** | **Patta Land Possession** | For any contributing shares classified as patta land (`has_patta_land = true`), physical possession must be formally taken (`poss_status = 'TAKEN'`). | `acquisition.plot_schedule` (`poss_status`), `claims.share_register` ||
|| **⑨** | **Offline Apex Sanctions (Milestone-Recorded)** | All offline corporate approvals must be recorded as evidentiary milestones (`manual_milestone`) before appointment: `MEDICAL_FITNESS_CERTIFICATE`, `POLICE_VERIFICATION_CLEARANCE`, `SCREENING_COMMITTEE_CLEARANCE`, `GAZETTE_PUBLICATION`, `DIRECTOR_PERSONNEL_SANCTION`, `CMD_SANCTION`, `BOARD_RESOLUTION`. These are recorded by HQ L&RE / GM L&RE — CMD, Board, and functional Directors are strictly OFFLINE and never workflow actors. | `master.manual_milestone`, `master.milestone_definition` ||

---

## 2.1 The 28 Statutory Nomination SOP Forms & Checklist Cross-Walk

To align with Eastern Coalfields Limited (ECL) SOP and statutory mandates, the platform integrates 28 nomination-to-employment instruments governed by declarative AST rules in `prisma/seed/statutory_compliance_checklist.seed.ts` and document resolvers in `src/modules/document-engine/application/resolvers/`:

1. **`FORM-A`**: Application for Employment against Land / Joint Nomination (`FORM_V_SUBMITTED`).
2. **`FORM-V`**: Bio-Data Proforma (20 fields, candidate + gazetted officer attestation) (`FORM_V_SUBMITTED`).
3. **`FORM-VI`**: Self-Declaration & Contributing Plots Schedule (2 permanent ECL employee witnesses) (`FORM_V_SUBMITTED`).
4. **`Standard Attestation Form`**: Antecedent and personal background verification (`UNIT_VERIFICATION`).
5. **`Magistrate Affidavits`**: Landowner & Nominee First-Class Executive Magistrate affidavits (`UNIT_VERIFICATION`).
6. **`Nominee Indemnity Bond`**: Indemnity undertaking against double nomination or title challenges (`UNIT_VERIFICATION`).
7. **`FORM-B`**: Certificate of Possession of Land by Unit (`UNIT_VERIFICATION`).
8. **`FORM-C`**: Certificate of Relationship Verification (`UNIT_VERIFICATION`).
9. **`FORM-VII`**: Joint Reconciliation Certificate — Signed Copy Uploaded from M2 Land Acquisition (`DOCUMENT_UPLOAD`, `UNIT_VERIFICATION`).
10. **`FORM-VIII`**: Land Utilisation Certificate (`UNIT_VERIFICATION`).
11. **`FORM-IX`**: Area Exhaustion Tracking Sheet (Circular 984) (`AREA_VERIFICATION`).
12. **`FORM-X`**: Employment Quota Tracking Sheet (Circular 983) (`AREA_VERIFICATION`).
13. **`FORM-XI`**: Composite Summary Sheet (`AREA_VERIFICATION`).
14. **`FORM-XII`**: Quantum-Wise Land Offered Sheet (`AREA_VERIFICATION`).
15. **`FORM-XVI`**: Five-Point Land Condition Certificate — Signed Copy Uploaded from M2 Land Acquisition (`DOCUMENT_UPLOAD`, `UNIT_VERIFICATION`).
16. **`FORM-XIII`**: 18-Point Proforma Recommendation of Area Land Cell (`AREA_VERIFICATION`).
17. **`FORM-XV`**: On-the-Spot Declaration by Area Verification Team — Uploaded Signed PDF Scan of the physical on-the-spot declaration signed by the Area team, landowner, nominee, and 2 neighbour witnesses (`DOCUMENT_UPLOAD`, `AREA_VERIFICATION`).
18. **`FORM-XVA`**: On-the-Spot Declaration by Landowner — Uploaded Signed PDF Scan of the landowner's physical on-the-spot relationship declaration signed by the landowner, nominee, 4 Area officials, and 2 neighbour witnesses (`DOCUMENT_UPLOAD`, `AREA_VERIFICATION`).
29. **`ECL Website Publication (Form-III) copy`**: Copy of the ECL website publication (Form-III) attached during unit verification (`DOCUMENT_UPLOAD`, `UNIT_VERIFICATION`) — `EMP_ECL_WEBSITE_PUBLICATION_FORM_III`.
30. **`ECL Mutated RoR`**: ECL mutated record of rights attached during unit verification (`DOCUMENT_UPLOAD`, `UNIT_VERIFICATION`) — `EMP_ECL_MUTATED_ROR`.

> Note: The Apex Medical Fitness Certificate (`EMP_CL_005`) checklist item was removed; medical fitness is now handled solely by the `MEDICAL_FITNESS_CERTIFICATE` milestone + Medical Board panel.
19. **`FORM-XXI`**: Certificate for Verification of Original Documents (`AREA_VERIFICATION`).
20. **`FORM-XVII`**: Certificate for Compliance of Conditions (`AREA_VERIFICATION`).
21. **`FORM-XVIII`**: Certificate for Government Patta Land Employment (Conditional: `has_patta_land = true`) (`AREA_VERIFICATION`).
22. **`FORM-XIX`**: Affidavit by Patta-Holder before 1st Class Magistrate (Conditional: `has_patta_land = true`) (`AREA_VERIFICATION`).
23. **`FORM-XX`**: Agreement with Patta-Holder under CBA Act Section 14(1) (Conditional: `has_patta_land = true`) (`AREA_VERIFICATION`).
24. **`FORM-XXII`**: Area Land Cell Clearance & Baseline Deviation Report (`AREA_VERIFICATION`).
25. **`FORM-XXIII`**: Report of Counseling for Female Nominee (Conditional: `nominee_gender = 'F'`) (`HQ_SCREENING`).
26. **`FORM-XXIV`**: Agreement under Section 14(1) of CBA Act (`HQ_SCREENING`).
27. **`FORM-XIV`**: Synopsis / Gist of Employment Proposed Against Land (`HQ_SCREENING`).
28. **`Appointment Letter`**: Formal Appointment & Colliery Posting Order with `JOB/<proj_cd>/<seq>` (`APPOINTED`).

### 2.2 Patta Land Resolution Architecture (`has_patta_land`)
Patta land is determined in `EmploymentChecklistResolver.ts` via a 4-tier check:
1. `claims.share_register.owner_type` = `'PATTA_HOLDER'` or includes `'PATTA'`.
2. `acquisition.plot_schedule_land_type` linking `master.landtype` where category is `'PATTA'`.
3. `master.project.approved_patta_area > 0`.
4. Explicit entity flag overrides in `public.entity_flag('has_patta_land')`.
When active, `has_patta_land: true` activates Forms XVIII, XIX, and XX. When false, these rules are bypassed.

---

## 2.3 Mandatory Scope Boundary & Milestone Recording
Operational user logins are strictly **`UNIT`**, **`AREA`**, and **`HQ (LRE)`**. All apex corporate authorities (Director Personnel, CMD, Corporate Board, Ministry of Coal) are **OFFLINE**. Their physical approvals are recorded into `master.manual_milestone`:
- `BOARD_RESOLUTION`: Corporate Board Sanction Order
- `CMD_SANCTION`: CMD Executive Sanction Order
- `DIRECTOR_PERSONNEL_SANCTION`: Director (Personnel) Administrative Sanction for Employment
- `SCREENING_COMMITTEE_CLEARANCE`: HQ 3-Member Screening Committee Clearance
- `GAZETTE_PUBLICATION`: 21-Day Statutory Notice Gazette Publication
- `MEDICAL_FITNESS_CERTIFICATE`: Colliery Medical Board Fitness (Form-XXII)
- `POLICE_VERIFICATION_CLEARANCE`: District Police Verification & Character Clearance

---

## 2.4 M9 Multi-Landowner Signed Form-A Lifecycle & REVOKED Hardening (BR-56)

Under statutory CIL R&R Policy 2012, when multiple land losers pool their land holdings to sponsor a single employment candidate, each contributing landowner must execute a separate, distinct statutory Form-A deed for their contributed land share.

| Rule | Invariant |
|------|-----------|
| **BR-56.1 Separate Deeds** | Each contributing landowner executes a separate Form-A deed. Uploading one landowner's signed deed never overwrites another's. |
| **BR-56.2 Contribution-Level Storage** | Signed Form-A deeds stored in `public.file_attachment` under `entity_type: 'nominee_pool_contribution'` linked by `entity_id = contribution_id`. |
| **BR-56.3 Pool-Level Attachment** | Single-owner pools and primary creator submissions also maintain an attachment at `entity_type: 'nominee_pool'` linked by `entity_id = pool_id`. |
| **BR-56.4 100% Active Completeness** | `formAUploaded(ctx)` and `ApplyEmploymentUseCase` reject if fewer than 100% of ACTIVE contributions have signed Form-A. `REVOKED` sibling contributions do not block. Zero active contributions or `< minPoolAcreage` fails closed. |
| **BR-56.5 Draft Exclusion** | Generated blank Form-A PDF (`module: 'GENERATED_FORM_A_DRAFT'`) does NOT satisfy `formAUploaded(ctx)`. |
| **BR-56.6 Attach/Revoke Invariants** | `AttachSignedFormAUseCase` rejects `REVOKED`/`CONSUMED` contributions and `CONSUMED`/`CANCELLED` pools. Refuses `NOMINEE_POOL` mirroring on partial multi-owner upload (mirrors only at 100% or `activeContribs.length <= 1`). Cleanly removes/unlinks attachments on `signed_form_a_doc_id: null` / `action: 'remove'` (never writes `file_id: null`). `RevokeContributionUseCase` blocks `CONSUMED` contribution/pool and `APPOINTED` / active `APPLICATION_SUBMITTED` applications. Unlinks revoked Form-A attachment, recalculates `pooled_acreage`, preserves `APPLICATION_SUBMITTED`, downgrades `THRESHOLD_MET -> FORMING` below `minPoolAcreage`. |

---

## 2.5 SOP Step 7.F: Advisory Unit Proposal vs HQ GM_LRE Appointment Data

SOP Step 7.F splits the advisory posting recommendation from the final appointment recording:

| Phase | Actor | Schema | Fields | Notes |
|-------|-------|--------|--------|-------|
| **Unit Advisory** | Unit / Area Officer | `ProposalDraftSchema` | `recommended_unit_cd`, `recommended_post_title`, `proposal_notes` | Auto-defaults unit from `project_mine.mine_cd` + `'General Mazdoor (Cat-I)'`. **NO `joining_date`** — advisory only. |
| **HQ Appointment** | GM L&RE only | `AppointNomineeSchema` | `post_title`, `unit_cd`, `joining_date` | Final appointment data written to `employment.application.appointment_data` JSONB. `application.state` is NOT written here — Spine owns state as single writer. |

The Unit advisory `PROPOSAL_DRAFTED` state captures the recommendation; the HQ `APPOINTED` state records the final appointment via atomic `M115 appoint_nominee()`.

---

## 3. The Atomic Appointment Transaction

### 3.1 Single Stored Procedure Execution
Statutory appointment is executed exclusively through the PostgreSQL database function:
```sql
SELECT success, out_serial_code, error_code, error_message
FROM employment.appoint_nominee(
  p_application_id := $1::uuid,
  p_actor          := $2,
  p_post_title     := $3,
  p_unit_cd        := $4,
  p_joining_date   := $5::date
);
```

### 3.2 Row-Locking Strategy (Preventing Race Conditions)
To prevent concurrent double-allocation under race conditions, the procedure acquires an exclusive row lock directly on `master.project`:
```sql
-- CORRECT: Row lock on master.project using primary key proj_cd
SELECT total_emp_sanctioned 
FROM master.project
WHERE proj_cd = v_app.project_id 
FOR UPDATE;
```
> [!IMPORTANT]
> **Why `master.project` and NOT `master.proj_aprv`?**  
> `master.proj_aprv` is keyed on `aprv_cd` and can have multiple historical revision records per project. Locking on `proj_aprv` creates ambiguous lock targets and risks deadlocks. `master.project` is keyed strictly on `proj_cd`, ensuring a single atomic lock mutex for all quota deductions in that project.

### 3.3 Derived Quota vs. Stored Counter
The project employment quota is **strictly derived** from the append-only entitlement ledger:
$$\text{Remaining Quota} = \text{total\_emp\_sanctioned} - \text{COUNT}(\text{JOB\_CONSUMED where proj\_cd} = :cd)$$
- **Zero Counter Drift:** The obsolete column `master.project.total_emp_completed` is **never updated** by M10. Modifying stored counters causes synchronization drift between the application and the ledger.
- A snapshot of the sanctioned quota at the exact second of appointment is stored in `employment.application.quota_total_at_appointment` for historical auditing.

### 3.4 Sequential Job Serial Allocation
Job serials are generated sequentially and atomically per project using `employment.job_serial_sequence`:
```sql
INSERT INTO employment.job_serial_sequence (project_id, last_serial)
VALUES (v_app.project_id, 1)
ON CONFLICT (project_id) DO UPDATE
  SET last_serial = employment.job_serial_sequence.last_serial + 1
RETURNING last_serial INTO v_serial_no;

v_job_serial_code := 'JOB/' || v_app.project_id || '/' || LPAD(v_serial_no::text, 4, '0');
```
- **Format:** `JOB/<projCd>/<NNNN>` (e.g., `JOB/PROJ-ECL-01/0001`).
- **Immutability:** Once allocated, a serial number is permanent, unique, and can never be recycled or reassigned.

### 3.5 Entitlement Ledger Dual-Write
Within the same transaction, two ledger entries are written to `disbursement.entitlement_ledger`:
1. **`AREA_CONSUMED`:** Deducts the nominee pool acreage (e.g. 2.0000 acres) with reference to `employment_app_id` and `job_serial_code`.
2. **`JOB_CONSUMED`:** Consumes 1 employment unit for the nominee's `payee_pan_hash` and stores `job_serial_no` and `job_serial_code`.

### 3.6 M114 & M115 Database Invariants (Phase 16 Wave 2)

**M114** (`db/migrations/M114_employment_production_readiness_ddl.sql`) — applied and verified:
- `chk_pool_status` on `employment.nominee_pool` extended to 5 states: `FORMING`, `THRESHOLD_MET`, `APPLICATION_SUBMITTED`, `CONSUMED`, `CANCELLED`
- `fn_update_pool_progress()` preserves `APPLICATION_SUBMITTED`/`CONSUMED`/`CANCELLED` — never reverts submitted pools back to `THRESHOLD_MET`
- `chk_app_state` on `employment.application` includes Part B2 states + `proposal_details`/`appointment_data` JSONB + `DEFAULT 'FORM_V_SUBMITTED'`
- Partial unique index `uq_emp_app_pool_active` on `employment.application(pool_id) WHERE state <> 'REJECTED'` — 1:N application history preserved
- Partial unique index `uq_entitlement_ledger_job_consumed_pan` on `disbursement.entitlement_ledger(payee_pan_hash) WHERE delta_type = 'JOB_CONSUMED'` — cross-project PAN anti-duplication backstop

**M115** (`db/migrations/M115_simplify_appoint_nominee_proc.sql`) — applied and verified:
- `employment.appoint_nominee()` stripped of redundant inline 8-gate SQL checks (gates now executed fail-closed in `WorkflowSpineEngine.route()` + `CheckApplicationGatesUseCase`)
- Validates `v_app.state = 'WEBSITE_PUBLICATION'` (Part B2 predecessor of `APPOINTED`, NOT `PROPOSAL_DRAFTED`)
- Writes `appointment_data` JSONB (`post_title`, `unit_cd`, `joining_date`) — does NOT write `application.state` (Spine owns state as single writer)
- Removed `EXCEPTION WHEN OTHERS` swallow — replaced with `RAISE EXCEPTION` so `WorkflowSpineEngine.route()` can roll back the transaction cleanly (fail-closed)
- Return tuple: `(out_success BOOLEAN, out_serial_code VARCHAR, out_sequence INTEGER, out_ledger_id UUID, out_message TEXT)`
- `DROP FUNCTION IF EXISTS` + `CREATE OR REPLACE` — return type change handled cleanly

---

## 4. The 6 Database Corrections (M40 Suite)

The M40 migration resolved six fundamental schema anomalies to ensure statutory correctness and referential integrity:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                          M40 DATABASE ARCHITECTURAL CORRECTIONS                        │
├────────────────────────────────┬───────────────────────────────────────────────────────┤
│ 1. Aadhaar Hash Purged         │ nominee_aadhaar_hash removed; PAN SHA-256 is sole key │
│ 2. Stored Counter Removed      │ total_emp_completed writes purged; derived from M8     │
│ 3. Nomination Source Added     │ nomination_source (PORTAL / ASSISTED / INTERNAL)      │
│ 4. Relational Foreign Keys     │ share_reg_id FK enforced; form_i_claim_id scalar      │
│ 5. 9-State CHECK Constraint    │ Rigid workflow state enum on employment.application   │
│ 6. Public Compatibility Views  │ Shims created on public.* pointing to employment.*    │
└────────────────────────────────┴───────────────────────────────────────────────────────┘
```

1. **Aadhaar Purge & PAN Sole Identity:** Purged `nominee_aadhaar_hash`. In accordance with statutory directives and Supreme Court privacy guidelines, `nominee_pan_hash CHAR(64)` is the sole cross-project identity key.
2. **Elimination of Stored Quota Counters:** Deprecated manual updates to `master.project.total_emp_completed`. All quota calculations are dynamically derived from `disbursement.entitlement_ledger`.
3. **Nomination Source Tracking:** Added `nomination_source` (`PORTAL`, `ASSISTED`, `INTERNAL`) on `employment.nominee_pool_contribution` to trace whether an entry originated from online self-service, clerk assistance, or internal records.
4. **Referential Integrity Constraints:** Enforced physical foreign keys on `employment.nominee_pool_contribution`:
   - `pool_id` $\rightarrow$ `employment.nominee_pool(pool_id)`
   - `share_reg_id` $\rightarrow$ `claims.share_register(share_reg_id)`
   - *(Note: In PostgreSQL database `employment.nominee_pool_contribution` only has physical foreign keys to `employment.nominee_pool` and `claims.share_register`. There is no direct physical foreign key constraint to `claims.form_i_claim`. Any claim linkage is via scalar `form_i_claim_id` or resolved via `claims.share_register`; Prisma cannot provide a relation `form_i_claim` on `employment_nominee_pool_contribution`. Canonical read (Option i, 2026-10-01): `include: { share_register: true }` + one batched `form_i_claim.findMany({ where: { id: { in: ids } } })` keyed by `form_i_claim_id ?? share_register.claim_id`; `npx tsc --noEmit` clean.)*
5. **Canonical 8-State CHECK Constraint:** Standardized `employment.application.state` to Part B2 states:
   - `FORM_V_SUBMITTED`
   - `ACCEPTED`
   - `UNIT_VERIFICATION`
   - `PROPOSAL_DRAFTED`
   - `AREA_VERIFICATION`
   - `HQ_SCREENING`
   - `WEBSITE_PUBLICATION`
   - `APPOINTED` (Terminal)
   - `REJECTED` (Terminal)
6. **Public Schema Compatibility Views:** Migrated legacy `public.nominee_pool` and `public.nominee_pool_contribution` tables to `employment.*` while maintaining read-only compatibility shims for un-migrated legacy callers.

---

## 5. Application Architecture & Security

### 5.1 Clean Architecture Flow

```
[UI: EmploymentView.tsx] 
         │  (HTTP POST with auth cookies)
         ▼
[API Route: /api/employment/[id]/appoint] ──► authorizeApi(['employment.appoint'])
         │
         ▼
[UseCase: AppointNomineeUseCase] ──────────► Validates with AppointNomineeSchema
         │
         ▼
[PostgreSQL: employment.appoint_nominee] ──► Row locks, verifies 8 gates, writes M8
         │
         ▼
[JobDispatcherService] ────────────────────► Dispatches 'employmentAppointed'
```

### 5.2 API Route Security & Authorization
All endpoints are strictly protected by server-side authorization middleware (`authorizeApi`):

| Method | Route | Required Permission | Description |
|---|---|---|---|
| `GET` | `/api/employment` | `employment.view` | Retrieves list of employment applications. |
| `GET` | `/api/employment/[id]` | `employment.view` | Retrieves dossier, bio-data, and project quota. |
| `GET` | `/api/employment/[id]/gates` | `employment.view` | Real-time evaluation of the 8 statutory gates. |
| `PATCH` | `/api/employment/[id]` | `employment.approve`, `employment.reject` | Updates application bio-data and non-terminal states. |
| `POST` | `/api/employment/[id]/appoint` | `employment.appoint`, `employment.approve` | Triggers atomic appointment and serial allocation. |

> [!CAUTION]
> **Banned Direct State Transition:**  
> Direct attempts to patch `state: 'APPOINTED'` via `PATCH /api/employment/[id]` are explicitly intercepted and rejected with `400 Bad Request`. The appointment state **can only be achieved** by invoking `POST /api/employment/[id]/appoint`, ensuring all 8 statutory gates and ledger writes execute atomically.

### 5.3 Deterministic Code Allocators
- Applications are assigned sequential codes via `employment.allocate_application_code(project_id)`:  
  Format: `EMP/<projCd>/<NNNN>` (e.g. `EMP/PROJ-ECL-01/0005`).
- Job serials are assigned via `employment.job_serial_sequence`:  
  Format: `JOB/<projCd>/<NNNN>` (e.g. `JOB/PROJ-ECL-01/0001`).

---

## 6. Forms, Schemas & Validation

All validation follows `.agents/rules/validation.md`: single source of truth in `src/shared/schemas/employment-application.schema.ts`, strict mode (`.strict()`), and translation keys for error messages.

### 6.1 `FormVSchema` (Nominee Biodata)
- `nominee_name`: Required string, trimmed.
- `nominee_gender`: Enum (`['M', 'F', 'T']`).
- `nominee_dob`: Valid date matching `YYYY-MM-DD`.
- `nominee_education`: Educational qualifications string.
- `nominee_pan`: 10-character PAN validated against regex `^[A-Z]{5}[0-9]{4}[A-Z]{1}$`.
- `nominee_phone`: 10-digit Indian phone number starting with 6-9 (`^[6-9]\d{9}$`).
- `nominee_category`: Social category (SC, ST, OBC, General).
- `medical_fitness`: Boolean declaration required to be `true`.

### 6.2 `FormVISchema` (Nominee Declarations)
- `relationship_with_landloser`: Relationship type declaration.
- `never_employed_declaration`: Mandatory boolean declaration confirming the nominee has never accepted public coal sector employment under R&R.
- `xor_acknowledgment`: Mandatory boolean acknowledgment confirming awareness of XOR mutual exclusivity (employment vs. monetary annuity).

### 6.3 Real-Time Client Validation
Forms in `EmploymentWizardView.tsx` are wired to `react-hook-form` using `zodResolver`:
```ts
useForm<FormVInput>({
  resolver: zodResolver(FormVSchema),
  mode: 'onTouched',          // Shows error only after user leaves field
  reValidateMode: 'onChange', // Live re-validation on every subsequent keystroke
})
```

---

## 7. Background Jobs & Temporal Reporting

### 7.1 Publication Notice Sweep Job & 21-Day Workflow Freeze (Phase 20)
- **Job Handler:** [`src/core/jobs/handlers/employmentPublicationSweep.job.ts`](../src/core/jobs/handlers/employmentPublicationSweep.job.ts)
- **Service Registration:** `JobDispatcherService` (`Container.jobDispatcher`).
- **Freeze Infrastructure:** [`IWorkflowFreezeRepository`](../src/core/workflow/repositories/IWorkflowFreezeRepository.ts) / [`PrismaWorkflowFreezeRepository`](../src/infrastructure/persistence/repositories/PrismaWorkflowFreezeRepository.ts) / [`WorkflowFreezeService`](../src/core/workflow/services/WorkflowFreezeService.ts) managing `disbursement.workflow_freeze` records without module hardcoding.
- **Website Publication Transition (`HQ_SCREENING` → `WEBSITE_PUBLICATION`):**
  1. `handleEmploymentTransition` (Spine) and `PublishEmploymentApplicationUseCase` both enforce `checklistComplete`, `screeningCommitteeCleared`, `boardSanctionsCleared`, and `gazettePublished` (closing the former publish bypass), create an active `EMPLOYMENT_FROZEN` record in `disbursement.workflow_freeze`, and set `publication_expires_ts = nowEpoch() + 21 * 86400`.
  2. Automatically triggers `docx-engine` generation for `DOCUMENT_TEMPLATES.FORM_XIV` (`GenerateDocumentUseCase` / `RunLeasedDocumentGenerationUseCase` + `FormXIVResolver` with 20 DOCX tags including `VoterNo` + `PdfService`), storing `pdf_file_id` on `public.document_instance`.
- **Freeze Lock Enforcement:** While `disbursement.workflow_freeze` is `ACTIVE`, `WorkflowSpineEngine` (`route`, `claim`, `releaseClaim`), `UpdateChecklistSubmissionUseCase`, `SaveDocumentFormUseCase`, `SignDocumentUseCase`, `GenerateDocumentInstanceUseCase`, `StartDocumentWorkspaceUseCase` (returns read-only passthrough for existing instances while rejecting new frozen workspaces), `POST/PATCH/DELETE /api/milestones/*`, `PATCH /api/employment/[id]/medical-board`, and `PATCH /api/employment/[id]` all fail closed with `ENTITY_FROZEN` (HTTP `403`). `GET /api/employment` and `GET /api/employment/[id]` expose `freezeStatus`, `publication_expires_ts`, `publication_data`, `form_xiv_pdf_file_id`, and `form_xiv_instance_id`.
- **UI Countdown & Read-Only Mode:**
  - [`PublicationFreezeCountdownBanner.tsx`](../src/shared/components/coalrr/employment/PublicationFreezeCountdownBanner.tsx) renders a live 1-second `DDd HHh MMm SSs` countdown, publication timestamps, **"Preview Form-XIV Workspace"** (opening [`DocumentWorkspaceModal.tsx`](../src/shared/components/coalrr/DocumentWorkspaceModal.tsx) in `readOnly` mode), and **"Download Website Publication PDF (Form-XIV)"** (reusing `GET /api/files/[fileId]/download?format=pdf` with workspace fallback).
  - [`GenericWorkflowActionCenter.tsx`](../src/shared/components/coalrr/workflow/GenericWorkflowActionCenter.tsx) disables claim/route controls when frozen and hides unsupported `REQUEST_REVIEW` buttons; [`EmploymentView.tsx`](../src/shared/components/coalrr/views/EmploymentView.tsx) propagates `readOnly`/`readonly` to `DocumentWorkspaceModal`, `GenericChecklistWorkspace`, `ManualMilestonePanel`, and `MedicalBoardPanel`.
- **Database Migration Note (DEC-1):** `db/migrations/M119_align_form_xiv_template_and_signatures.sql` requires manual DBA execution followed by `npx prisma db pull && npx prisma generate`.
- **Sweep Functionality:** Nightly cron sweeps `disbursement.workflow_freeze` records where `entity_type = 'employment_application'` or `freeze_type = 'EMPLOYMENT_FROZEN'` using epoch seconds (`nowEpoch()`). If the 21-day window (`employmentConfig.publicationWindowDays`) has elapsed and no active dispute/grievance blocks clearance, it:
  1. Sets freeze status to `CLEARED` with statutory audit note.
  2. Updates `employment.application.publication_data` with `publication_cleared = true`.
  3. Writes audit trail entry via `Audit.logCustomAction()`.

### 7.2 Dynamic Temporal Reports (`EmploymentLedgerTemporalService`)
- **Service Path:** [`src/modules/employment/services/EmploymentLedgerTemporalService.ts`](../src/modules/employment/services/EmploymentLedgerTemporalService.ts)
- **Form-IX (Land Area Deduction):** Dynamically computes cumulative land consumed by querying all `AREA_CONSUMED` rows for a project as of a specific epoch.
- **Form-X (Employment Quota Consumption):** Dynamically computes quota exhaustion percentage, remaining jobs, and lists all allocated `JOB/<projCd>/<NNNN>` serials by querying `JOB_CONSUMED` ledger rows.
- **Zero Hardcoding:** Completely eliminated static numbers (such as legacy hardcoded values like 17.7 acres or 115 jobs). All calculations derive directly from database tables.

---

## 8. Frontend UI / UX Implementation

The primary workspace interface is implemented in [`src/shared/components/coalrr/views/EmploymentView.tsx`](../src/shared/components/coalrr/views/EmploymentView.tsx) using an enterprise 12-column grid layout:

```
┌─────────────────────────┬───────────────────────────────────┬───────────────────────────┐
│ Left Panel (Cols 1-3)   │ Center Panel (Cols 4-8)           │ Right Panel (Cols 9-12)   │
├─────────────────────────┼───────────────────────────────────┼───────────────────────────┤
│ • Search & Filter Pills │ • Nominee Dossier Header          │ • Allocated Serial Badge  │
│ • Applications List     │ • 9-Stage Pipeline Stepper        │ • Quota Position Summary  │
│ • Acreage Progress Bars │ • Temporal Form-IX & Form-X Bars  │ • Guarded Appoint Action  │
│                         │ • Live 8-Gate Statutory Checklist │ • Statutory Exports (PDF) │
└─────────────────────────┴───────────────────────────────────┴───────────────────────────┘
```

1. **Left Panel (Cols 1-3) — Applications Inbox:**
   - Real-time search across nominee names, PANs, and application codes.
   - Filter pills for canonical states with live count badges.
   - Threshold progress indicators showing pooled acreage vs. the 2.0000-acre requirement.
2. **Center Panel (Cols 4-8) — Dossier & 9-Gate Verification:**
   - 9-stage visual pipeline stepper highlighting progress.
   - Dynamic Form-IX (land consumed) and Form-X (quota consumed) progress bars.
   - **Live 9-Gate Checklist:** Dynamic inspection card showing real-time pass/fail/pending status of each statutory gate with human-readable error descriptions.
3. **Right Panel (Cols 9-12) — Appointment Action & Document Center:**
   - **Permanent Job Serial Display:** Highlights `JOB/<projCd>/<NNNN>` with one-click copy-to-clipboard upon appointment.
   - **Guarded Appointment Button:** Remains disabled until all 9 statutory gates pass.
   - **Confirmation Modal:** Displays confirmation dialog requiring explicit entry of designation, unit code, and joining date before invoking the atomic backend procedure.
   - **Document Generation:** One-click download of formal appointment letter (PDF) and statutory Form-IX / Form-X export registers.

---

## 9. Verification & Integration Test Coverage

Test suite files:
- [`tests/integration/employment/concurrent-appointment.test.ts`](../tests/integration/employment/concurrent-appointment.test.ts) — 6/6 passing integration tests (concurrency, quota, fail-closed gates)
- [`tests/unit/employment/employment-production-readiness.test.ts`](../tests/unit/employment/employment-production-readiness.test.ts) — Phase 16.08 acceptance suite: Part B2 8-state progression, SOP Step 7.F, fail-closed 9-Gate matrix, BR-56 multi-landowner Form-A, parity/concurrency/rollback, Part F static invariants

### Test Results Summary (6/6 Passing Integration)

```bash
✓ tests/integration/employment/concurrent-appointment.test.ts (6 tests) 28ms
  ✓ M10 Employment Appointment: Concurrency & Fail-Closed Gate Tests
    ✓ Race Condition: Concurrent Appointment Calls with Quota = 1
      ✓ allows exactly ONE appointment to succeed and rejects the concurrent call with ENT_QUOTA_EXHAUSTED
    ✓ Gate 5: Female Nominee Counselling (Form-XXIII)
      ✓ fails closed when nominee is female and female_counselling_data is NULL
      ✓ passes Gate 5 when nominee is female and female_counselling_data is present
    ✓ Gate 6: Cross-Project PAN Duplicity Check
      ✓ fails closed when nominee PAN already has JOB_CONSUMED in another project
    ✓ Gate 4: 21-Day Publication Window
      ✓ fails closed when workflow_freeze is still ACTIVE
    ✓ Gate 1 & Gate 2: Pool Threshold and Active Contributions
      ✓ fails closed if any contribution in the pool is REVOKED
```

### Detailed Scenario Breakdown
1. **Concurrent Appointment Race (Quota = 1):** Two parallel calls to `AppointNomineeUseCase` execute concurrently against a project with only 1 remaining job quota. Exactly one call succeeds, receives `JOB/PROJ-ECL-01/0001`, and dispatches background events; the second call is blocked and fails with `ENT_QUOTA_EXHAUSTED`.
2. **Gate 5 (Female Counselling Fail-Closed):** Nominee with `nominee_gender = 'F'` and `female_counselling_data: null` fails gate evaluation; appointment button remains locked.
3. **Gate 5 (Female Counselling Cleared):** Nominee with `nominee_gender = 'F'` and Form-XXIII JSON payload attached passes gate evaluation.
4. **Gate 6 (Cross-Project PAN Duplicity):** Nominee PAN that has already consumed employment in another project is detected in `disbursement.entitlement_ledger` and immediately blocked.
5. **Gate 4 (Active Publication Window):** Application with an active `workflow_freeze` record is blocked until the 21-day notice period expires.
6. **Gates 1 & 2 (Revoked Pool Share):** Nominee pool containing a `REVOKED` contribution is rejected from appointment, safeguarding against post-revocation fraud.

---

## 10. Key Invariants & Operational Rules

1. **Strict Immutability of Job Serials:** Once assigned, a job serial (`JOB/<projCd>/<NNNN>`) is permanent and indexed in the ledger. It cannot be modified, deleted, or reassigned.
2. **PAN as Permanent Enterprise Bar:** A citizen who has received a job under R&R is disqualified from receiving a second job in any project across the enterprise for all time.
3. **Row-Lock Target is `master.project`:** Never acquire transaction locks on `master.proj_aprv`. All quota locking must target `master.project` on primary key `proj_cd`.
4. **Append-Only Ledger:** `disbursement.entitlement_ledger` has `UPDATE` and `DELETE` revoked at the PostgreSQL grant level. Corrections can only be made via offsetting reversal entries.
5. **Fail-Closed Execution:** If any information is missing or verification data is ambiguous, the system must fail closed and deny appointment.
6. **Decoupled Background Dispatch:** Never execute emails, PDF generation, or third-party webhooks inside the database transaction. Dispatch them asynchronously via `JobDispatcherService`.
