# Module 9: Nominee Pool & Family Package Deal (M9)

## 1. Overview & Purpose

Module 9 manages the **Nominee Pool & Family Package Deal** entitlement track for land acquisition in coal mining projects. Under CIL, CBA, RFCTLARR, and Direct Purchase norms, individual land-losers whose landholdings are less than the statutory threshold (2.0000 acres) can pool their fractional land shares across family members to collectively sponsor one nominee for permanent employment.

M9 aggregates verified land shares from `claims.share_register`, maintains real-time pool acreage progress via automated database triggers, enforces strict PAN-based deduplication, and safeguards statutory rights through automated XOR revocations when monetary compensation is accepted in lieu of employment. Once a pool reaches or exceeds 2.0000 acres, it unlocks the Module 10 (Employment Verification & Appointment) application gate.

```
Land Loser Shares (claims.share_register)
           │
           ▼
M9 Nominee Pool (employment.nominee_pool) ───[ ≥ 2.0000 ac ]───► M10 Employment Verification
           ▲                                                         (appoint_nominee)
           │                                                                 │
     XOR Revocation                                                          ▼
  (Disbursement Payout) ◄─────────────────────────────────────── M8 Entitlement Ledger
```

---

## 2. Core Principles & Business Invariants

### 2.1 Indefinite Pool Lifecycle (3 States Only)

Nominee pools represent multi-generational family land-loser equity. Land acquisition often takes years across multiple phases (notifications, section 9, section 11, possession). Therefore:

- **Pools are NEVER deleted or cancelled.** The `CANCELLED` state has been removed.
- **3-State Lifecycle:**
  1. `FORMING`: Pooled acreage is `< 2.0000` acres. Contributions can be added or revoked.
  2. `THRESHOLD_MET`: Pooled acreage has reached `≥ 2.0000` acres (`employmentConfig.minPoolAcreage`). The nominee's employment application button is unlocked (`apply_button_unlocked = true`).
  3. `CONSUMED`: Terminal state. The nominee was successfully appointed in M10 (`employment.appoint_nominee()`). One job serial has been issued and permanent ledger records written. **A consumed pool is permanently locked and can never revert or be re-used.**

```mermaid
stateDiagram-v2
    [*] --> FORMING: Initial Contribution
    FORMING --> THRESHOLD_MET: Pooled Acreage >= 2.0000 ac
    THRESHOLD_MET --> FORMING: XOR Revocation / Acreage < 2.0000 ac
    THRESHOLD_MET --> CONSUMED: M10 Appointment (Final & Permanent)
    CONSUMED --> [*]
```

### 2.2 PAN-Only Identity (Strict No-Aadhaar Fallback)

In compliance with central PII data minimization directives:
- Identity is anchored **strictly on PAN**: `nominee_pan_hash CHAR(64)` (SHA-256 hash of the 10-character PAN).
- For administrative and UI display, `nominee_pan_last4 VARCHAR(4)` is optionally stored.
- **No Aadhaar columns exist.** Neither `nominee_aadhaar_hash` nor any Aadhaar fallback is permitted in `employment.nominee_pool` or `employment.application`.
- A nominee may only have one pool per project: `UNIQUE(nominee_pan_hash, proj_cd)`.

### 2.3 Project Code Reference (`proj_cd`)

The project reference on `employment.nominee_pool` is `proj_cd VARCHAR(30)`:
- References `master.project(proj_cd)` (`Project.projCd` in Prisma).
- Renamed from the legacy `project_id` UUID column to match enterprise standard project identifiers (e.g. `PROJ-2024-001`).

### 2.4 Mandatory Share Register Foreign Key (`share_reg_id`)

Contributions are anchored in statutory land ownership records:
- `share_reg_id TEXT/UUID` on `employment.nominee_pool_contribution` is a **mandatory foreign key** referencing `claims.share_register(share_reg_id)`.
- `form_i_claim_id` is an optional, nullable scalar column (no direct physical foreign key constraint to `claims.form_i_claim`). In the PostgreSQL database, `employment.nominee_pool_contribution` only has physical FKs to `employment.nominee_pool` and `claims.share_register`. Prisma therefore does not expose a `form_i_claim` relation on `employment_nominee_pool_contribution` (relational `include: { form_i_claim: ... }` is invalid).
- **Canonical contribution → claim access pattern (Option i, schema-honest, 2026-10-01):** `include: { share_register: true }`, then one batched `form_i_claim.findMany({ where: { id: { in: ids } } })` keyed by `contribution.form_i_claim_id ?? share_register.claim_id`. Applied in `src/app/api/employment/route.ts`, `src/app/api/employment/[id]/route.ts`, `src/app/api/employment/apply/route.ts`, `src/app/api/claims/nomination-form-d/route.ts`, `PrismaClaimRepository.findAll`, `FormAResolver`. `npx tsc --noEmit` clean (0 errors).
- A specific land share can be contributed at most once to a given pool: `UNIQUE(pool_id, share_reg_id)`.

### 2.5 Real-Time Progress via Database Trigger (`trg_pool_progress`) & CHECK (`chk_threshold_met`)

Pool calculations are maintained atomically in PostgreSQL via the M49 migration:
1. **Trigger `trg_pool_progress`**:
   - Attached to `employment.nominee_pool_contribution` firing `AFTER INSERT OR UPDATE OR DELETE FOR EACH ROW`.
   - Executes `employment.fn_update_pool_progress()`.
   - Sums `share_acres` for `ACTIVE` contributions only (`REVOKED` and `CONSUMED` contributions are excluded).
   - Updates `pooled_acreage`, `threshold_met = (pooled_acreage >= 2.0000)`, `apply_button_unlocked`, and transitions between `FORMING` and `THRESHOLD_MET`.
   - **CONSUMED Guard**: If a pool is already `CONSUMED`, the trigger skips state modification entirely.
2. **CHECK Constraint `chk_threshold_met`**:
   - Enforces `CHECK (threshold_met = (pooled_acreage >= 2.0000))` on `employment.nominee_pool`.
   - Prevents desynchronization between boolean flags and actual accumulated acreage.
3. **Orphan Table Cleanup**:
   - Dropped the legacy orphan table `employment.pool_contribution` created by M40, standardizing exclusively on `employment.nominee_pool_contribution`.

### 2.6 XOR Revocation (Monetary Payout vs Employment)

Under coal acquisition policy, landholders may choose either employment or monetary compensation in lieu of employment, but never both (XOR principle):
- When a payment order is executed in Module 8 (Disbursement), `onDisbursementCompletedReaction` examines each line.
- If `line.monetary_in_lieu === true`, the system invokes `repository.revokeAllForShare(share_reg_id, 'MONETARY_PAYOUT')`.
- All contributions tied to that `share_reg_id` are transitioned to `status = 'REVOKED'`, `revoked_reason = 'MONETARY_PAYOUT'`.
- The `trg_pool_progress` trigger immediately subtracts the revoked acreage from the pool. If total active acreage drops below 2.0000 acres:
  - `threshold_met` becomes `false`.
  - `apply_button_unlocked` becomes `false`.
  - `status` transitions from `THRESHOLD_MET` back to `FORMING`.

---

## 3. Configuration & Constants

All nomination and pool configuration has been unified into [`src/core/config/employment.config.ts`](../src/core/config/employment.config.ts) (legacy `nomination.config.ts` was deleted):

```ts
export const employmentConfig = {
  // Statutory minimum pooled acreage
  minPoolAcreage: 2.0000,

  // 3-State Pool Lifecycle
  poolStatuses: {
    FORMING: 'FORMING',
    THRESHOLD_MET: 'THRESHOLD_MET',
    CONSUMED: 'CONSUMED',
  } as const,

  // Contribution Statuses
  contributionStatuses: {
    ACTIVE: 'ACTIVE',
    REVOKED: 'REVOKED',
    CONSUMED: 'CONSUMED',
  } as const,

  // Nomination Sources
  nominationSources: {
    PORTAL: 'PORTAL',     // Citizen self-service Form-A
    ASSISTED: 'ASSISTED', // Counter clerk assisted submission
    INTERNAL: 'INTERNAL', // ECL officer direct entry from share register
  } as const,

  // Eligible Acquisition Modes for Employment Quota
  eligibleAcqModes: [1, 2, 6] as const, // CBA (1), RFCTLARR (2), Direct Purchase (6)
} as const
```

Module codes and entity constants are sourced from [`src/core/config/module-codes.config.ts`](../src/core/config/module-codes.config.ts):
```ts
CHECKABLE_ENTITY_TYPES.NOMINEE_POOL // = 'nominee_pool'
MODULE_CODES.EMPLOYMENT_APP         // = 'EMPLOYMENT_APP'
```

---

## 4. Data Flow & Clean Architecture

```
┌────────────────────────────────────────────────────────┐
│                        UI Layer                        │
│   EmploymentWizardView / PoolHeaderSection /           │
│   PoolProgressBar / ContributionsTab / FormADialog     │
└───────────────────────────┬────────────────────────────┘
                            │ HTTP POST / GET
┌───────────────────────────▼────────────────────────────┐
│                    API Route Layer                     │
│   /api/nominate                                        │
│   /api/employment                                      │
│   /api/employment/[id]                                 │
└───────────────────────────┬────────────────────────────┘
                            │ Command / Query
┌───────────────────────────▼────────────────────────────┐
│                   Application Layer                    │
│   INomineePoolRepository interface                     │
│   poolThresholdCheckJob (safety net background job)    │
│   onDisbursementCompletedReaction (XOR listener)       │
└───────────────────────────┬────────────────────────────┘
                            │ Prisma Transaction
┌───────────────────────────▼────────────────────────────┐
│                 Infrastructure Layer                   │
│   PrismaNomineePoolRepository                          │
│   db.employment_nominee_pool                           │
│   db.employment_nominee_pool_contribution              │
└───────────────────────────┬────────────────────────────┘
                            │ SQL & Triggers
┌───────────────────────────▼────────────────────────────┐
│                    Database (Postgres)                 │
│   trg_pool_progress -> fn_update_pool_progress()       │
│   chk_threshold_met CHECK constraint                   │
└────────────────────────────────────────────────────────┘
```

### 4.1 Flow: Adding a Contribution (Form-A)
1. User or clerk submits nominee PAN and share details via `FormADialog.tsx` or `POST /api/claims/nomination-form-a`.
2. Requests are validated with `nomineeClaimSchema` and guarded with `pool.contribute` / `pool.create` / `employment.apply` (or verified citizen session).
3. Inside a database transaction (`PrismaNomineePoolRepository.addContribution()` or `POST /api/claims/nomination-form-a`):
   - Acquires a transaction-scoped advisory lock (`pg_advisory_xact_lock(hashtext('npc:' || share_reg_id))`) to serialize concurrent writes for the same `share_reg_id`.
   - Uses concurrency-safe `findFirst` + `update` / `create` instead of Prisma `.upsert()` (which can emit `ON CONFLICT` failing with PostgreSQL `42P10` against the partial unique index `uq_nominee_pool_contrib_share_active WHERE status <> 'REVOKED'`).
   - Reactivates `REVOKED` contributions in the same pool (clearing `revoked_reason` / `revoked_at`), blocks re-use of `CONSUMED` contributions, and rejects shares actively pledged to another pool.
   - Trigger `trg_pool_progress` (plus authoritative SUM recomputation) recalculates `pooled_acreage` and updates `threshold_met` / `apply_button_unlocked`.
   - If `pooled_acreage >= 2.0000`, pool state shifts to `THRESHOLD_MET`.

### 4.2 Flow: XOR Revocation
1. M8 Disbursement executes payment order with `monetary_in_lieu: true`.
2. `onDisbursementCompletedReaction` receives the event and calls `repository.revokeAllForShare(share_reg_id, 'MONETARY_PAYOUT')`.
3. `PrismaNomineePoolRepository.revokeContribution()` updates status to `REVOKED` and sets `revoked_reason`.
4. Trigger `trg_pool_progress` updates `pooled_acreage`. If total active acreage drops below 2.0000 acres, `threshold_met` becomes `false` and status drops back to `FORMING`.

---

## 5. Database Schema Details

### 5.1 `employment.nominee_pool`

Prisma model: `employment_nominee_pool` (mapped via `@@map("nominee_pool")` under `@@schema("employment")`).

| Column | Type | Constraints & Defaults | Notes |
|---|---|---|---|
| `pool_id` | `UUID` | `PK`, `default: gen_random_uuid()` | Unique pool identifier |
| `proj_cd` | `VARCHAR(30)` | `NOT NULL`, `FK → master.project(proj_cd)` | Project code (references `Project.projCd`) |
| `nominee_pan_hash` | `CHAR(64)` | `NOT NULL` | SHA-256 hash of nominee PAN (sole identity key) |
| `nominee_pan_last4` | `VARCHAR(4)` | `NULL` | For display masking (`XXXXXX1234`) |
| `nominee_name` | `VARCHAR(255)` | `NOT NULL` | Full legal name of nominee |
| `relationship_with_landloser` | `VARCHAR(100)` | `NULL` | Relationship to primary land-loser |
| `owner_id` | `UUID` | `NULL` | Optional owner reference |
| `pooled_acreage` | `DECIMAL(10,4)`| `default: 0.0000` | Sum of all `ACTIVE` contributions |
| `status` | `VARCHAR(20)` | `default: 'FORMING'` | `FORMING / THRESHOLD_MET / CONSUMED` |
| `threshold_met` | `BOOLEAN` | `default: false` | Governed by `chk_threshold_met` CHECK |
| `apply_button_unlocked` | `BOOLEAN` | `default: false` | Controls M10 Form-V application button |
| `consumed_ts` | `BIGINT` | `NULL` | Epoch timestamp when appointed |
| `threshold_met_ts` | `BIGINT` | `NULL` | Epoch timestamp when threshold first met |
| `entry_by` / `updt_by` | `VARCHAR(64)` | Audit tracking |
| `entry_ts` / `updt_ts` | `BIGINT` | Epoch tracking |
| **Indexes & Constraints** | | `@@unique([nominee_pan_hash, proj_cd])`<br>`chk_threshold_met: CHECK (threshold_met = (pooled_acreage >= 2.0000))` |

### 5.2 `employment.nominee_pool_contribution`

Prisma model: `employment_nominee_pool_contribution` (mapped via `@@map("nominee_pool_contribution")` under `@@schema("employment")`).

| Column | Type | Constraints & Defaults | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK`, `default: gen_random_uuid()` | Contribution ID |
| `pool_id` | `UUID` | `NOT NULL`, `FK → employment.nominee_pool` | Parent pool |
| `share_reg_id` | `UUID/TEXT` | `NOT NULL`, `FK → claims.share_register` | Mandatory link to verified share |
| `form_i_claim_id` | `TEXT` | `NULL` (scalar column) | Optional scalar link to claim (no physical DB FK constraint to `claims.form_i_claim`; Prisma relation cannot be included). Canonical read: `include: { share_register: true }` + batched `form_i_claim.findMany` keyed by `form_i_claim_id ?? share_register.claim_id` (Option i, 2026-10-01) |
| `owner_id` | `TEXT/UUID` | `NULL` | Contributing landowner |
| `plot_id` | `TEXT/UUID` | `NULL` | Contributing land plot |
| `share_acres` | `DECIMAL(10,4)`| `default: 0` | Contributed acreage |
| `status` | `VARCHAR(20)` | `default: 'ACTIVE'` | `ACTIVE / REVOKED / CONSUMED` |
| `nomination_source` | `VARCHAR(20)` | `default: 'PORTAL'` | `PORTAL / ASSISTED / INTERNAL` |
| `revoked_reason` | `VARCHAR(100)` | `NULL` | Reason (e.g. `MONETARY_PAYOUT`, `XOR_BURN`) |
| `revoked_at` | `BIGINT` | `NULL` | Epoch timestamp of revocation |
| `xor_checked` | `BOOLEAN` | `default: false` | Verified against M8 XOR requirements |
| `consumed_ts` | `BIGINT` | `NULL` | Set on appointment |
| `entry_by` / `updt_by` | `VARCHAR(64)` | Audit tracking (widened from `VARCHAR(10)` in `M113`) |
| `entry_ts` / `updt_ts` | `BIGINT` | Epoch tracking |
| **Indexes & Constraints** | | `@@unique([pool_id, share_reg_id])` (`uq_contribution_pool_share`)<br>Partial unique index `uq_nominee_pool_contrib_share_active ON (share_reg_id) WHERE (status <> 'REVOKED')`<br>`trg_pool_progress` AFTER trigger & `trg_chk_nominee_pool_share_unique` BEFORE trigger |

---

## 6. Key Files & Directory Structure

| File Path | Description |
|---|---|
| [`src/core/config/employment.config.ts`](../src/core/config/employment.config.ts) | Canonical config for pool thresholds, statuses, nomination sources, and serial formats |
| [`src/core/config/module-codes.config.ts`](../src/core/config/module-codes.config.ts) | Constants: `MODULE_CODES.EMPLOYMENT_APP`, `CHECKABLE_ENTITY_TYPES.NOMINEE_POOL` |
| [`src/modules/employment/interfaces/INomineePoolRepository.ts`](../src/modules/employment/interfaces/INomineePoolRepository.ts) | Repository interface defining contracts for pool CRUD and contribution management |
| [`src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts`](../src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts) | Concrete repository implementation using `db.employment_nominee_pool` and `db.employment_nominee_pool_contribution` |
| [`src/core/jobs/handlers/onDisbursementCompleted.reaction.ts`](../src/core/jobs/handlers/onDisbursementCompleted.reaction.ts) | Event listener revoking pool contributions when monetary compensation is chosen |
| [`src/core/jobs/handlers/poolThresholdCheck.job.ts`](../src/core/jobs/handlers/poolThresholdCheck.job.ts) | Safety-net reconciliation background job ensuring DB state consistency |
| [`db/migrations/M49_pool_progress_trigger.sql`](../db/migrations/M49_pool_progress_trigger.sql) | DDL migration adding `trg_pool_progress`, `chk_threshold_met`, and dropping orphan table |
| [`db/migrations/M113_widen_nominee_pool_contribution_audit_columns.sql`](../db/migrations/M113_widen_nominee_pool_contribution_audit_columns.sql) | DDL migration widening `entry_by`/`updt_by` on `employment.nominee_pool_contribution` to `VARCHAR(64)` |
| [`prisma/schema.prisma`](../prisma/schema.prisma) | Schema mappings for `employment_nominee_pool` and `employment_nominee_pool_contribution` |
| [`src/modules/employment/components/dialogs/FormADialog.tsx`](../src/modules/employment/components/dialogs/FormADialog.tsx) | Modal dialog for submitting nominee pool contributions |
| [`src/modules/employment/components/dialogs/RevokeContributionDialog.tsx`](../src/modules/employment/components/dialogs/RevokeContributionDialog.tsx) | Modal dialog for manual contribution revocation with reason |
| [`src/modules/employment/components/sections/PoolHeaderSection.tsx`](../src/modules/employment/components/sections/PoolHeaderSection.tsx) | Pool header summary, nominee details, and status badge |
| [`src/modules/employment/components/sections/PoolProgressBar.tsx`](../src/modules/employment/components/sections/PoolProgressBar.tsx) | Visual progress bar towards the 2.0000 acre statutory threshold |
| [`src/modules/employment/components/tabs/ContributionsTab.tsx`](../src/modules/employment/components/tabs/ContributionsTab.tsx) | Table of land shares contributed with status (ACTIVE/REVOKED/CONSUMED) |

---

## 7. Dependencies & Packages

- **`decimal.js`**: Essential for high-precision arithmetic on fractional land holdings (`share_acres`, `pooled_acreage`). Native JavaScript IEEE 754 floating-point numbers produce rounding artifacts (e.g. `0.1 + 0.2 = 0.30000000000000004`) which are strictly unacceptable when checking statutory boundaries like `2.0000` acres.
- **`crypto`** (`randomUUID`): Standard Node.js crypto module used to generate collision-resistant UUID v4 identifiers for database primary keys.

---

## 8. API Authorization (P0 Security Hardening)

| Endpoint | Guard |
| :--- | :--- |
| `GET /api/nominee-pools` | `authorizeApi('pool.view')` |
| `GET /api/nominee-pools/[id]` | `authorizeApi('pool.view')` |

Both list and detail endpoints previously returned pool data with no authentication. They now reuse the seeded `pool.view` key already used by the sibling `check-eligibility` / `mine` routes. Citizens needing their own pool continue to use `GET /api/nominee-pools/mine` (`citizen.pool.view.own` / `pool.view.own`).
