# Module 10: Employment Verification (M10)

## 1. Overview & Architecture

Module 10 is the **appointment endpoint** of the land acquisition employment track. It receives nominees whose land-area pool (M9) has crossed the statutory 2.00-acre threshold and takes them through an 8-gate verification workflow that ends in an atomic, irreversible appointment transaction.

```
M8 (Entitlement Ledger / XOR burn)
        ↓
M9 (Nominee Pool — THRESHOLD_MET)
        ↓
M10 (Employment Verification — APPOINTED)
```

**Entry condition:** M9's `employment.nominee_pool.status` transitions to `THRESHOLD_MET` (pooled acreage ≥ 2.00 acres from `employmentConfig.minPoolAcreage` — never hardcoded).

**Exit condition:** `employment.application.state` = `APPOINTED` (one job serial consumed, PAN permanently marked in `disbursement.entitlement_ledger`) **or** `REJECTED`.

---

## 2. Core Principles & Business Invariants

### 2.1 Pool Threshold Model

The minimum acreage required to unlock employment is sourced from:

```ts
// src/core/config/employment.config.ts
export const employmentConfig = {
  minPoolAcreage: Number(process.env.EMPLOYMENT_MIN_POOL_ACREAGE ?? 2.00),
  publicationWindowDays: Number(process.env.EMPLOYMENT_PUBLICATION_WINDOW_DAYS ?? 21),
} as const
```

This value is **never hardcoded** as a raw `2.00` anywhere in application code. All threshold comparisons import `employmentConfig.minPoolAcreage`.

### 2.2 8-Gate Fail-Closed Appointment Model

All eight gates must pass **simultaneously** before the `AppointNomineeUseCase` can execute the appointment transaction. Any failing gate returns a typed `AppointmentError` result; the transaction is never entered.

| # | Gate | Failure code |
|---|---|---|
| ① | Pool status = `THRESHOLD_MET` | `POOL_NOT_READY` |
| ② | All pool contributions `ACTIVE` | `CONTRIBUTION_REVOKED` |
| ③ | Application state = `WEBSITE_PUBLICATION` | `APPLICATION_NOT_PUBLICATION` |
| ④ | 21-day window cleared (`is_window_clear = true`) | `PUBLICATION_WINDOW_OPEN` |
| ⑤ | Female counselling JSONB present (if gender = `'F'`) | `FEMALE_COUNSELLING_MISSING` |
| ⑥ | PAN not in `JOB_CONSUMED` ledger entries | `PAN_ALREADY_EMPLOYED` |
| ⑦ | Derived quota remaining ≥ 1 | `ENT-QUOTA-EXHAUSTED` |
| ⑧ | Patta possession proven (if patta land) | `PATTA_POSSESSION_NOT_TAKEN` |

> **Gate ⑤ detail:** There is **no** `is_female_counselled` boolean column. The gate check is exclusively `female_counselling_data IS NOT NULL` on the JSONB column. The boolean was dropped in `M40_employment_verification_m10.sql`.

### 2.3 PAN as Sole Cross-Project Identity Key

The nominee's PAN SHA-256 hash (`nominee_pan_hash CHAR(64)`) is the **only** identity hash stored. There is no `nominee_aadhaar_hash` column in any employment table. Aadhaar is never stored or hashed in this module.

Cross-project duplicate-employment prevention is enforced by checking:
```sql
SELECT 1 FROM disbursement.entitlement_ledger
WHERE payee_pan_hash = :nominee_pan_hash
  AND delta_type = 'JOB_CONSUMED'
LIMIT 1;
```
If any row exists — regardless of project — the appointment is blocked.

### 2.4 Atomic Appointment Transaction

The appointment transaction follows this exact sequence inside a single database transaction:

1. **Row-lock `master.project`** — `SELECT total_emp_sanctioned FROM master.project WHERE proj_cd = :proj_cd FOR UPDATE`
   - The lock target is `master.project` (PK = `proj_cd`, one row per project).
   - **Never** `master.proj_aprv` — that table is keyed on `aprv_cd` and has multiple rows per project.
2. **Re-derive quota** inside the lock: `total_emp_sanctioned - COUNT(*) WHERE delta_type = 'JOB_CONSUMED'`. No stored counter.
3. **Allocate job serial** from `employment.job_serial_sequence` (atomic `UPDATE … RETURNING`).
4. **Append `AREA_CONSUMED`** to `disbursement.entitlement_ledger` with `job_serial_no` + `job_serial_code`.
5. **Append `JOB_CONSUMED`** to `disbursement.entitlement_ledger` with `job_delta = 1` and serial columns.
6. **Mark pool `CONSUMED`** — `employment.nominee_pool.status = 'CONSUMED'` (irreversible).
7. **Mark contributions `CONSUMED`** — `employment.nominee_pool_contribution.status = 'CONSUMED'`.
8. **Update application** — `state = 'APPOINTED'`, `job_serial_no`, `job_serial_code`, `quota_total_at_appointment`, `appointment_data` JSONB.
9. **Dispatch downstream job** via `JobDispatcherService.dispatch('employmentAppointed', ...)` — never `pg_notify`.

### 2.5 Quota Formula

Quota is derived, never stored:

```sql
remaining = master.project.total_emp_sanctioned
          - COUNT(*) FROM disbursement.entitlement_ledger
              WHERE proj_cd = :proj_cd
                AND delta_type = 'JOB_CONSUMED'
```

The entitlement ledger is the single source of truth for quota consumption. There is no `remaining_jobs` counter column on `master.project`.

### 2.6 Female Counselling Gate

For nominees with `nominee_gender = 'F'`, the application cannot advance from `HQ_SCREENING` to `WEBSITE_PUBLICATION` unless `female_counselling_data IS NOT NULL`. This JSONB column is populated by the ECL officer when Form-XXIII counselling is recorded. The presence of any non-null JSONB value satisfies the gate — there is no secondary boolean flag.

### 2.7 Nomination Source — Three Paths

The `nomination_source` column on `employment.nominee_pool_contribution` records how each contribution was made:

| Value | Description |
|---|---|
| `PORTAL` | Nominee self-submitted via citizen portal |
| `ASSISTED` | ECL counter clerk assisted the nominee in person |
| `INTERNAL` | ECL officer added the contribution internally on behalf of the nominee |

All three paths produce functionally identical contribution records. `nomination_source` is stored for audit/reporting only.

### 2.8 Compatibility Views

Two compatibility views exist to support legacy code that references `public.*` schema paths:

| View | Points to |
|---|---|
| `public.nominee_pool` | `employment.nominee_pool` |
| `public.nominee_pool_contribution` | `employment.nominee_pool_contribution` |

New code must always reference the canonical `employment.*` schema directly. These views will be deprecated.

### 2.9 Mode Eligibility

| Mode | M10 Employment Available? | Notes |
|---|---|---|
| CBA (1) | ✅ YES | Full 8-gate flow |
| RFCTLARR (2) | ✅ YES | + Statutory floors check (M7 concern) |
| DP (6) | ✅ YES | Compact pools, self-nomination common |
| Govt (3/4) | ❌ NO | Government land generates zero quota |
| Forest (5) | ❌ NO | Forest land generates zero quota |

---

## 3. Application Structure

### 3.1 Source Files

| Layer | Path | Responsibility |
|---|---|---|
| **Config** | `src/core/config/employment.config.ts` | `minPoolAcreage`, `publicationWindowDays` — never hardcoded |
| **Config** | `src/core/config/module-codes.config.ts` | `MODULE_CODES.EMPLOYMENT_APP`, `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION` |
| **Validation** | `src/shared/schemas/employment.schema.ts` | Shared Zod schemas for FormV, FormVI, counselling, appointment (to be created) |
| **Module Interface** | `src/modules/employment/interfaces/INomineePoolRepository.ts` | Repository contract for pool reads |
| **Module Interface** | `src/modules/employment/interfaces/IEmploymentApplicationRepository.ts` | Repository contract for application state machine |
| **Infrastructure** | `src/infrastructure/persistence/repositories/PrismaEmploymentApplicationRepository.ts` | Prisma queries; wraps atomic appointment in `$transaction` |
| **Infrastructure** | `src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts` | Pool reads for gate checks |
| **Application** | `src/application/use-cases/employment/SubmitFormVUseCase.ts` | Records Form-V + Form-VI; transitions to `FORM_V_SUBMITTED` |
| **Application** | `src/application/use-cases/employment/UnitVerificationUseCase.ts` | Personnel officer sign-off; transitions to `AREA_VERIFICATION` |
| **Application** | `src/application/use-cases/employment/AreaVerificationUseCase.ts` | Area HR sign-off; transitions to `HQ_SCREENING` |
| **Application** | `src/application/use-cases/employment/HQScreeningUseCase.ts` | HQ committee recommendation; gate ⑤ enforced; transitions to `WEBSITE_PUBLICATION` |
| **Application** | `src/application/use-cases/employment/RecordCounsellingUseCase.ts` | Populates `female_counselling_data` JSONB |
| **Application** | `src/application/use-cases/employment/AppointNomineeUseCase.ts` | All 8 gates + atomic appointment transaction |
| **DI** | `src/infrastructure/di/modules/employment.di.ts` | Module DI container |

### 3.2 Module Codes

Always import from `module-codes.config.ts` — never use raw string literals:

```ts
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

// ✅ Correct
MODULE_CODES.EMPLOYMENT_APP                     // = 'EMPLOYMENT_APP'
CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION   // = 'employment_application'

// ❌ Forbidden
'EMPLOYMENT_APP'          // raw string
'employment_application'  // raw string
```

---

## 4. Database Schema

### 4.1 `employment.nominee_pool` (owned by M9, read by M10)
 
 | Column | Type | Notes |
 |---|---|---|
 | `pool_id` | `UUID PK` | Primary key (`gen_random_uuid()`) |
 | `proj_cd` | `VARCHAR(30)` | FK → `master.project(proj_cd)` (references `Project.projCd`) |
 | `nominee_pan_hash` | `CHAR(64)` | SHA-256 of PAN — unique per project (no Aadhaar) |
 | `nominee_pan_last4` | `VARCHAR(4) NULL` | Last 4 digits of PAN for UI identification |
 | `nominee_name` | `VARCHAR(255)` | |
 | `pooled_acreage` | `NUMERIC(10,4)` | Sum of all active contributions (maintained by `trg_pool_progress`) |
 | `threshold_met` | `BOOLEAN` | Tied to `(pooled_acreage >= 2.0000)` via `chk_threshold_met` CHECK constraint |
 | `apply_button_unlocked` | `BOOLEAN` | Maintained by `trg_pool_progress`; locked permanently on CONSUMED |
 | `status` | `VARCHAR(20)` | `FORMING` / `THRESHOLD_MET` / `CONSUMED` (`CANCELLED` removed) |
 | `consumed_ts` | `BIGINT NULL` | Epoch seconds when status → CONSUMED |
 | `entry_by` / `updt_by` | `VARCHAR(64)` | Audit attribution |
 | `entry_ts` / `updt_ts` | `BIGINT` | Epoch timestamps |
 
 ### 4.2 `employment.nominee_pool_contribution` (owned by M9, read by M10)
 
 *(Replaces orphan `employment.pool_contribution` table dropped in M49)*
 
 | Column | Type | Notes |
 |---|---|---|
 | `id` | `UUID PK` | Primary key (`gen_random_uuid()`) |
 | `pool_id` | `UUID` | FK → `employment.nominee_pool(pool_id)` |
 | `share_reg_id` | `UUID/TEXT` | FK → `claims.share_register(share_reg_id)` — DB-enforced mandatory anchor |
 | `form_i_claim_id` | `UUID/TEXT NULL` | Optional scalar reference (no physical DB FK to `claims.form_i_claim`; Prisma relation cannot be included). Canonical read (Option i, 2026-10-01): `include: { share_register: true }` + batched `form_i_claim.findMany` keyed by `form_i_claim_id ?? share_register.claim_id` |
 | `owner_id` | `UUID NULL` | Contributor (land owner or heir) |
 | `share_acres` | `NUMERIC(10,4)` | Acres contributed from this share |
 | `nomination_source` | `VARCHAR(20)` | `PORTAL` / `ASSISTED` / `INTERNAL` |
 | `status` | `VARCHAR(20)` | `ACTIVE` / `REVOKED` / `CONSUMED` |
 | `revoked_reason` | `VARCHAR(100) NULL` | E.g. `MONETARY_PAYOUT`, `XOR_BURN` |
 | `consumed_ts` | `BIGINT NULL` | Set on CONSUMED by appointment transaction |
 | `entry_ts` / `updt_ts` | `BIGINT` | Epoch timestamps |
 | **Constraints** | | `UNIQUE(pool_id, share_reg_id)`, `trg_pool_progress` AFTER trigger |

### 4.3 `employment.application` (owned by M10)

| Column | Type | Notes |
|---|---|---|
| `id` | `UUID` PK | |
| `application_code` | `VARCHAR(30)` | `EMP/<projCd>/<seq>` — unique |
| `project_id` | `UUID` | FK → `master.project(id)` |
| `pool_id` | `UUID` | FK → `employment.nominee_pool(id)` |
| `nominee_pan_hash` | `CHAR(64)` | Sole identity key — **no Aadhaar hash** |
| `nominee_owner_id` | `UUID NULL` | NULL if nominee is a non-owning dependent |
| `nominee_name` | `VARCHAR(255)` | |
| `nominee_gender` | `CHAR(1)` | `'M'` / `'F'` / `'O'` |
| `nominee_category` | `VARCHAR(50)` | SC/ST/OBC/General |
| `nominee_dob` | `DATE` | Date of birth |
| `nominee_education` | `VARCHAR(100)` | Educational qualification |
| `nominee_address` | `TEXT` | Residential address |
| `nominee_phone` | `VARCHAR(15)` | Contact phone |
| `state` | `VARCHAR(50)` | CHECK constraint — 9 exact values (see §5) |
| `form_v_data` | `JSONB NULL` | Form-V submission payload |
| `form_vi_data` | `JSONB NULL` | Form-VI declaration payload |
| `form_c_data` | `JSONB NULL` | Heir genealogy chart (optional) |
| `screening_data` | `JSONB NULL` | Unit/area/HQ verification audit trail |
| `female_counselling_data` | `JSONB NULL` | Form-XXIII counselling record; gate ⑤ = `IS NOT NULL` |
| `publication_data` | `JSONB NULL` | 21-day publication window metadata |
| `appointment_data` | `JSONB NULL` | Final appointment details including serial |
| `job_serial_no` | `INTEGER NULL` | Allocated at appointment |
| `job_serial_code` | `VARCHAR(50) NULL` | `JOB/<projCd>/<serial>` |
| `quota_total_at_appointment` | `INTEGER NULL` | Snapshot of total sanctioned at appointment time |
| `created_at` | `TIMESTAMPTZ` | |
| `updated_at` | `TIMESTAMPTZ` | |

### 4.4 `employment.application_sequence` (owned by M10)

Atomic allocator for application codes (`EMP/<projCd>/<seq>`).

| Column | Type | Notes |
|---|---|---|
| `proj_cd` | `VARCHAR(20)` PK | One row per project |
| `last_seq` | `INTEGER NOT NULL DEFAULT 0` | Incremented on each application creation |

### 4.5 `employment.job_serial_sequence` (owned by M10)

Atomic allocator for job serial codes (`JOB/<projCd>/<serial>`).

| Column | Type | Notes |
|---|---|---|
| `proj_cd` | `VARCHAR(20)` PK | One row per project |
| `last_serial` | `INTEGER NOT NULL DEFAULT 0` | Incremented inside the row-locked appointment transaction |

### 4.6 `disbursement.entitlement_ledger` — M10 Columns

M10 adds two columns to the M8-owned ledger via `M40_employment_verification_m10.sql`:

| Column | Type | Notes |
|---|---|---|
| `job_serial_no` | `INTEGER NULL` | Set on `JOB_CONSUMED` and `AREA_CONSUMED` entries |
| `job_serial_code` | `VARCHAR(50) NULL` | Human-readable `JOB/<projCd>/<serial>` |

These columns are NULL on all pre-M10 entries (monetary disbursement rows). Only M10-generated entries carry a serial.

---

## 5. Workflow States

The `employment.application.state` column is constrained by a CHECK to exactly 9 values:

```sql
CHECK (state IN (
  'POOLING',
  'THRESHOLD_MET',
  'FORM_V_SUBMITTED',
  'AREA_VERIFICATION',
  'HQ_SCREENING',
  'WEBSITE_PUBLICATION',
  'APPOINTED',
  'REJECTED',
  'CANCELLED'
))
```

| State | Description | Who triggers |
|---|---|---|
| `POOLING` | Application created; pool not yet at threshold | System (auto on pool creation) |
| `THRESHOLD_MET` | Pool reached 2.00 acres; Form-V unlocked | `JobDispatcherService` (`poolThresholdMet`) |
| `FORM_V_SUBMITTED` | Nominee submitted Form-V + Form-VI | Nominee / clerk / ECL officer |
| `AREA_VERIFICATION` | Unit Personnel Officer verified documents | Unit Personnel Officer |
| `HQ_SCREENING` | Area HR verified; ready for HQ committee | Area HR officer |
| `WEBSITE_PUBLICATION` | HQ committee recommended; 21-day window active | HQ Screening Committee |
| `APPOINTED` | All 8 gates passed; job serial allocated | HQ officer (`AppointNomineeUseCase`) |
| `REJECTED` | Failed a gate or manually rejected | HQ officer / system gate check |
| `CANCELLED` | Withdrawn before appointment | Officer / nominee |

> **State transitions are one-way.** Once `APPOINTED`, the state cannot be reverted. Pool status `CONSUMED` and ledger entries `JOB_CONSUMED`/`AREA_CONSUMED` are permanent.

---

## 6. Document Templates

| Template Code | Form | Purpose |
|---|---|---|
| `EMP_FORM_V` | Form-V | Nominee bio-data, educational qualifications, employment declaration |
| `EMP_FORM_VI` | Form-VI | Family relationship declaration, XOR acknowledgement, never-employed declaration |
| `EMP_FORM_VIII` | Form-VIII | HQ Screening Committee recommendation and review sheet |
| `EMP_FORM_XXIII` | Form-XXIII | Female counselling record (recorded as JSONB in `female_counselling_data`) |
| `EMP_FORM_IX` | Form-IX | Land area deduction report (generated post-appointment; temporal query on ledger) |
| `EMP_FORM_X` | Form-X | Job quota deduction report with job serial number (generated post-appointment) |

---

## 7. JobDispatcherService Events

M10 dispatches the following named jobs via `JobDispatcherService` — never `pg_notify`:

| Event name | Triggered by | Dev behaviour | Prod behaviour |
|---|---|---|---|
| `poolThresholdMet` | M9 pool crosses threshold | In-process handler immediately | Enqueued to BullMQ/Redis |
| `employmentWindowCleared` | Nightly sweep: publication window expired | In-process handler immediately | Enqueued to BullMQ/Redis |
| `employmentAppointed` | Appointment transaction commit | In-process handler immediately | Enqueued to BullMQ/Redis |

The handler for `employmentAppointed` is responsible for: Form-IX/X document generation, HR system onboarding trigger, citizen SMS/portal notification, and timeline event insertion.

> **Rule:** Call sites never check `NODE_ENV`. All environment branching lives exclusively inside `JobDispatcherService`.

---

## 8. Migration Reference

**Migration file:** `M40_employment_verification_m10.sql`

This migration performs:

1. Creates `employment.application_sequence` and `employment.job_serial_sequence` tables
2. Adds bio-data columns to `employment.application`: `nominee_dob DATE`, `nominee_education VARCHAR(100)`, `nominee_address TEXT`, `nominee_phone VARCHAR(15)`
3. Adds `nomination_source VARCHAR(20)` to `employment.nominee_pool_contribution`
4. Adds DB-level FK: `nominee_pool_contribution.share_reg_id → claims.share_register(share_reg_id)`
5. Retains `nominee_pool_contribution.form_i_claim_id` as a scalar column (no physical DB FK constraint to `claims.form_i_claim`; FKs on `nominee_pool_contribution` are strictly to `employment.nominee_pool` and `claims.share_register`)
6. Adds `job_serial_no INTEGER NULL` and `job_serial_code VARCHAR(50) NULL` to `disbursement.entitlement_ledger`
7. Adds 9-value CHECK constraint on `employment.application.state`
8. Drops `is_female_counselled BOOLEAN` column from `employment.application` (if it exists) — JSONB presence is the sole gate
9. M49 migration added `trg_pool_progress` trigger, `chk_threshold_met` CHECK constraint, and dropped orphan `employment.pool_contribution` table. (See `docs/nominee-pool.md`).

### How to run

```bash
# 1. Execute the migration against the target database (do NOT use prisma migrate dev):
psql -U <user> -d <database> -f db/migrations/M40_employment_verification_m10.sql

# 2. Sync the Prisma schema and regenerate the client:
npx prisma db pull && npx prisma generate
```

> **Reminder (per SQL delivery preference):** Never auto-run `prisma migrate dev`. Generate raw SQL for manual review and execution, then sync with `npx prisma db pull && npx prisma generate`.

---

## 9. Permissions

| Permission | Purpose |
|---|---|
| `employment.view` | View applications, pool status, quota snapshot |
| `employment.submit_form_v` | Nominee or clerk submits Form-V + Form-VI |
| `employment.unit_verify` | Unit Personnel Officer sign-off |
| `employment.area_verify` | Area HR sign-off |
| `employment.hq_screen` | HQ Screening Committee recommendation |
| `employment.record_counselling` | Record Form-XXIII female counselling data |
| `employment.appoint` | Execute final appointment transaction (HQ officer) |
| `employment.reject` | Reject an application |
| `employment.cancel` | Cancel an application |

---

## 10. Key Invariants — Quick Reference

| Invariant | Enforcement point |
|---|---|
| Pool threshold from config, never hardcoded | `employmentConfig.minPoolAcreage` in `employment.config.ts` |
| Row-lock on `master.project` (PK = `proj_cd`) | Inside `AppointNomineeUseCase.$transaction` |
| No lock on `master.proj_aprv` | Prohibited — multiple rows per project, wrong target |
| Quota derived from ledger COUNT, no stored counter | Gate ⑦ + appointment transaction |
| `nominee_pan_hash CHAR(64)` — no Aadhaar hash | Schema column, no `nominee_aadhaar_hash` exists |
| Gate ⑤ = `female_counselling_data IS NOT NULL` | `HQScreeningUseCase` + `AppointNomineeUseCase` pre-flight |
| No `is_female_counselled` boolean | Dropped in `M40_employment_verification_m10.sql` |
| `nomination_source` on `pool_contribution` | `PORTAL` / `ASSISTED` / `INTERNAL` — audit only |
| `JobDispatcherService` for all async events | Never `pg_notify` from application code |
| MODULE_CODES / CHECKABLE_ENTITY_TYPES constants | Never raw module-code strings in application code |
