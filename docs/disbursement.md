# Module 8: Disbursement & Permanent Ledger (M8)

## 1. Overview & Architecture

Module 8 is the **convergence point** where all parallel acquisition tracks meet:
- **Land Track**: M3 (claims & share register) → M4 (land compensation payroll)
- **R&R Track**: M6 (PAF census locked) → M7 (R&R asset payroll)
- **Evidence Track**: M5 (physical possession signed and locked)
- **Employment Track**: M9/M10 (consumed/exhausted by M8's XOR burn)

Finance officers assemble **ONE payment order per person** (PAN-keyed for citizens, department-keyed for institutions) bundling land lines (M4) and R&R lines (M7).

---

## 2. Core Principles & Business Invariants

### 2.1 Statutory 4-Way Convergence Gate (`ConvergenceGate.ts` & `ConvergenceService.ts`)
Disbursement and payment batch allocation are strictly protected by the **Statutory 4-Way Convergence Join** (Contract C8, BR-4, BR-5). Public compensation funds cannot be disbursed until all four independent statutory acquisition tracks converge:

$$\text{Convergence} \iff \text{AwardPublished} \land \text{PaymentEligible} \land (\text{Possession TAKEN} \lor \text{Mode 6 DP Bypass}) \land \text{PAF Census LOCKED}$$

The four statutory pillars enforced by `ConvergenceGate` and `ConvergenceService` (`src/modules/disbursement/services/`):
1. **Pillar 1 — Published Award (M4 Land Compensation)**:
   - `payroll.compensation_payroll.state = 'AwardPublished'` (or `status = 'AWARD_GENERATED'`).
   - Verifies that the compensation batch has received definitive CMD sanction and that the statutory 21-day public notice window has elapsed.
2. **Pillar 2 — Payment-Eligible Claim (M3 Claims & Title Scrutiny)**:
   - `claims.form_i_claim.claim_state = 'PaymentEligible'`.
   - Confirms that title scrutiny, khatian ownership shares, and identity verification (PAN verification) have been fully vetted by Revenue Authority and Legal Cell.
   - For disputed claims, claims are transformed into `TribunalDeposited` (Pillar 2 holds for court deposit).
   - An UNVERIFIED claim (`match_status = 'UNVERIFIED'`, claimant absent from the ROR-derived share register) fails Pillar 2 even when its state reads `PaymentEligible` — enforced in `ConvergenceService` and in `disbursement.check_convergence` (M105).
3. **Pillar 3 — Possession Taken or Direct Purchase Bypass (M5 Possession)**:
   - **CBA Act 1957 (Mode 1) & RFCTLARR 2013 (Mode 2)**: Physical possession must be proven on the specific plot schedules (`poss_status = 'TAKEN'` or `'SIGNED_LOCKED'` with Form-IV joint sign-off). Schedules are checked via per-payee array containment (`@>`).
   - **Direct Purchase (Mode 6 Bypass)**: For Direct Purchase proposals (`acq_mode_id = 6` or `is_direct_purchase = true`), physical possession prior to payment is statutorily bypassed per BR-4. The execution and registration of the consensual private sale deed (`deed_reg_no IS NOT NULL` on `acq_proposal`) legally authorizes consideration payout.
4. **Pillar 4 — PAF Census Locked (M6 PAF Census)**:
   - `paf.paf_family.census_state = 'LOCKED'`.
   - Verifies that the displaced family census survey is administratively locked, identity is verified (`pan_verified = true`), and no unresolved flagged assets remain.

**Diagnostics & Fail-Closed Gate**:
- `ConvergenceGate.evaluate(candidate)` evaluates the candidate item and returns a `ConvergenceDiagnosis` detailing `is_converged: boolean` and enumeration of `missing_pillars`:
  - `AWARD_NOT_PUBLISHED`
  - `CLAIM_NOT_PAYMENT_ELIGIBLE`
  - `POSSESSION_NOT_TAKEN`
  - `CENSUS_NOT_LOCKED`
- `ConvergenceGate.assertConverged(candidate, lineOrClaimId)` throws a `ConvergenceError` fail-closed if any pillar is missing, preventing unconverged lines from being attached to disbursement orders or payment batches.

### 2.2 Form-D Permanent Append-Only Ledger (`FormDLedgerService.ts`)
The Form-D Ledger is the statutory, permanent, immutable financial register mandated by statutory land acquisition rules for coal mining operations:
- **Append-Only Immutability by Database Design**:
  - `REVOKE UPDATE, DELETE ON disbursement.form_d_ledger` — enforced at the PostgreSQL database permission grant level, not merely in application logic.
  - Amendments or adjustments require append-only reversal entries with negative values and `REV:` prefixed idempotency keys.
- **Cryptographic SHA-256 Idempotency Key ($C9$)**:
  - Every financial transaction MUST compute an authoritative cryptographic SHA-256 idempotency key:
    $$\text{IdempotencyKey} = \text{SHA-256}(\text{batchId} : \text{lineId} : \text{claimId} : \text{amount.toFixed(2)} : \text{ifsc})$$
  - The database enforces `CONSTRAINT form_d_ledger_idempotency_key_key UNIQUE (idempotency_key)`.
  - Duplicate payment requests or accidental retries return the existing transaction record idempotently (`already_existed = true`), rendering double payments arithmetically and structurally impossible.
- **Per-Proposal Scoped Hash Chain**:
  - Every ledger row computes a cryptographic SHA-256 `row_hash` over its payload concatenated with the `previous_hash` of the preceding transaction within the same proposal:
    $$\text{row\_hash} = \text{SHA-256}(\text{previous\_hash} \,\|\, \text{payload})$$
  - Scoping the hash chain per-proposal isolates concurrency and prevents cross-proposal race conditions during high-volume concurrent colliery disbursements.
  - The integrity verification endpoint (`GET /api/ledger/verify?proposal_id=...`) walks the proposal chain and flags any broken or tampered ledger entries.

### 2.3 Disbursement Batch Lifecycle & RTGS Bank Transmission
Disbursement batches follow a strict 3-stage lifecycle:
$$\text{DRAFT} \longrightarrow \text{RELEASED} \longrightarrow \text{SETTLED}$$

1. **DRAFT Stage**:
   - Payment orders and lines are assembled and vetted against the 4-way convergence gate.
   - Finance Manager approval transitions the order to `FINANCE_APPROVED`.
2. **RELEASED Stage (`POST /api/disbursement/batches/[id]/release`)**:
   - Executed via `ReleaseDisbursementBatchUseCase`. Requires permission `disbursement.release`.
   - Atomically records transactions in `disbursement.form_d_ledger` in `RELEASED` status under cryptographic idempotency keys.
   - Generates the RFC 4180 bank transmission file and computes the authoritative `batch_hash`.
   - Transitions batch status to `RELEASED`.
3. **SETTLED Stage (`POST /api/disbursement/batches/[id]/settle`)**:
   - Executed via `SettleDisbursementBatchUseCase`. Requires permission `disbursement.settle`.
   - Captures official bank RTGS/NEFT UTR confirmation references (batch-level or line-level).
   - Transitions Form-D ledger records to `SETTLED` status with `rtgs_utr_reference`.
   - Transitions the batch to `SETTLED` (`rtgs_status = 'SETTLED'`).
   - Automatically promotes all linked `claims.form_i_claim` to **`Paid`** status in the same database transaction.
   - Publishes `DISBURSEMENT_SETTLED` on `EventBus`.

### 2.4 RFC 4180 Bank Transmission File Generation (`BankBatchFileGenerator.ts`)
The `BankBatchFileGenerator` compiles released payment lines into standard banking transmission files conforming to RTGS / NEFT / PFMS specifications and RFC 4180 CSV compliance:
- **Statutory 7-Column Layout**:
  1. `Line Seq`: 1-based sequential line number.
  2. `Beneficiary Name`: Landowner or institutional payee legal name.
  3. `Account Number`: Plaintext bank account number (decrypted server-side via `DisbursementSecurityService` AES-256-GCM).
  4. `IFSC Code`: Normalized 11-character alphanumeric IFSC.
  5. `Amount`: Banker's rounded to 2 decimal places (`roundToBankers(amount, 2)`).
  6. `Transaction Reference`: Unique transaction reference (`TXN-<batchId>-<lineSeq>`).
  7. `Narration`: Statutory audit narration (e.g., `CMP/AWD/<OrderNo>`).
- **Cryptographic Batch Checksum (`batch_hash`)**:
  - The generator computes a whole-file SHA-256 cryptographic checksum across the entire CSV transmission stream.
  - The bank transmission officer validates this checksum against the colliery bank portal upload to ensure zero byte-level corruption or man-in-the-middle manipulation.

### 2.4.1 Operational Offline Loop with Finance Department (Manual CSV Handoff & Return Ingestion)

In public sector colliery governance (ADR DEC-56), the software operates within strict corporate boundaries with zero direct automated banking API tunnels. The payment execution follows an auditable **three-step offline loop with the Finance Department**:

1. **Payment Initiation & Outbound Transmission CSV Export**:
   - Accounts / Land Officers assemble payment orders bundling approved compensation payroll lines.
   - Once the **4-Way Convergence Gate** is satisfied and the Area Finance Manager grants concurrence (`FINANCE_APPROVED`), the system generates an official **Outbound Bank Transmission CSV** (`GET /api/disbursement/batches/[id]/export`).
   - The file adheres to standard SBI Corporate Cash Management (CMP) / PFMS format with encrypted account numbers safely decrypted in-memory.
   - The file is manually transmitted to the Finance Department (via internal secure network or encrypted storage).

2. **Offline Banking Execution by Finance Department**:
   - The Finance Department uploads the transmission CSV into the SBI Corporate Portal / PFMS.
   - The banking system executes the RTGS / NEFT debits and generates an electronic payment scroll / response CSV containing:
     - Beneficiary Transaction Reference
     - Bank UTR Number (Unique Transaction Reference)
     - Transaction Status (`SUCCESS` / `PAID` / `FAILED` / `REJECTED`)
     - Settlement Timestamp

3. **Return CSV Ingestion & Bulk/Manual Settlement**:
   - When Finance returns the response file, the operating officer opens the **Execute / Settle** dialog in Module 8 (`DisbursementWorkspaceView.tsx`).
   - The officer can settle the records through two modes:
     - **Mode A: Bulk Return CSV Upload**: The user uploads the CSV or pastes its raw content. The built-in parsing engine (`src/lib/utils/csv-parser.ts`, `parseBankReturnCsv`) automatically normalizes varied bank headers (`UTR Number`, `Bank Reference`, `Txn Ref`, `Status`), matches records against order lines, and submits bulk settlement (`POST /api/disbursement/batches/[id]/settle`).
     - **Mode B: Manual Single-Record Update**: The officer can manually type or paste the specific UTR / URN number for a payment order (`POST /api/disbursement/orders/[id]/execute`), recording the execution immediately.
   - In both cases, successful settlement triggers the atomic database transaction appending to the permanent Form-D ledger, advancing claims to `Paid`, and enforcing statutory XOR employment burns.

### 2.5 Claim Settlement & Promotion to `Paid`
When a disbursement batch is settled (`settleDisbursementBatchUseCase`):
- All linked Form-I claims (`claims.form_i_claim`) referencing settled payroll lines are atomically updated to `claim_state = 'Paid'`.
- The transition from `PaymentEligible` to `Paid` seals the claim lifecycle, releases the claim from active tracking queues, and logs audit events linking the payment voucher, UTR reference, and payee PAN hash.

### 2.3 The XOR Burn (Finding E.1 & E.2 Statutory Rights Protection)
- When a landowner accepts monetary compensation in lieu of employment (Form-I Field 15), the system invokes `disbursement.exhaust_for_monetary()`.
- **CRITICAL Safeguard**: The XOR burn and nominee pool revocation fire **strictly when `line.monetary_in_lieu === true`**. Claimants choosing statutory employment eligibility (Field 15 = false) retain their nomination rights untouched upon receiving land compensation.
- An immutable `AREA_EXHAUSTED_MONETARY` delta is written to `disbursement.entitlement_ledger`, and the share register status is updated to `EXHAUSTED_MONETARY`.

### 2.4 Tribunal Transformation & Possession Unfreeze (Finding C.1 & C.2)
- Disputed claims (e.g. title disputes between heirs) do not stop coal mining possession.
- The payment order is transformed to `TRIBUNAL` payee type:
  - Personal bank details are stripped (`bank_details_enc = NULL`).
  - Associated claims transition to `'TribunalDeposited'`.
  - Funds are deposited into the designated District Legal Tribunal court account (`master.court_account`).
  - **Possession Unfreeze Timing**: Possession freeze (`POSSESSION_FROZEN` in `disbursement.workflow_freeze`) is **cleared upon execution** (when public funds are actually deposited to the court account), not during transformation.
  - **Claim-sync observability**: per-line `claims.form_i_claim → 'TribunalDeposited'` updates run via `$executeRaw` so the affected-row count is checked; `0-row` (missing claim record) and real failures are `console.warn`-logged with `{ orderId, courtId, claim_id, actor }` plus a summary (`skipped_count`, `skipped_claim_ids`) for reconciliation, without failing the transformation.

### 2.5 Execution Gate (Finding A.3 Four-Eyes Dual-Control)
Execution is strictly gated on `FINANCE_APPROVED` status only. Orders in `DRAFT`, `CONVERGENCE_VERIFIED`, and `FAILED_EXECUTION` cannot be executed directly and are rejected with `order_not_finance_approved`. This eliminates emergency bypasses and guarantees two-man rule separation between convergence verification and payment release across all order types (including TRIBUNAL).

### 2.6 Sensitive Bank PII Security
Bank account details (`account_number`, `ifsc`, `bank_name`, `branch`) are protected with AES-256-GCM authenticated encryption (`DisbursementSecurityService`). PII reads are restricted to authorized personnel and strictly audit-logged via `Container.auditService.logCustomAction`.

### 2.7 Transaction Integrity & Atomic Rollback Guarantees (DEC-17)
All multi-step financial operations are wrapped in atomic database transactions via `ITransactionManager`:
- **Payment Execution**: Order execution, Form-D immutable ledger sealing (BR-6), tribunal freeze unfreezing, XOR quota burns (BR-2), and transactional outbox event publishing commit or roll back as a single atomic unit.
- **Order Creation**: Order header creation and batch order lines persist within a single transaction; failed line insertion rolls back the order header.
- **Zero Error Swallowing**: Empty `catch {}` blocks are strictly eliminated across `PrismaDisbursementRepository`, ensuring all database and trigger failures bubble up to trigger immediate PostgreSQL transaction rollback.

---

## 3. Application Structure

### 3.1 Source Files

| Layer | Path | Responsibility |
|---|---|---|
| **Config** | `src/core/config/disbursement.config.ts` | Single source of truth for limits, thresholds, statuses |
| **Config** | `src/core/config/module-codes.config.ts` | Canonical `MODULE_CODES.DISBURSEMENT`, entity types |
| **Validation** | `src/shared/schemas/disbursement.schema.ts` | Shared client/server Zod schemas (`.safeParse` only) |
| **Domain/Core** | `src/core/database/ITransactionManager.ts` | Ambient transaction manager interface (`TxClient`) |
| **Domain/Module** | `src/modules/disbursement/interfaces/IDisbursementRepository.ts` | Clean repository contract and DTOs with `tx?: TxClient` |
| **Infrastructure** | `src/infrastructure/persistence/PrismaTransactionManager.ts` | Prisma interactive transaction implementation (DEC-17) |
| **Infrastructure** | `src/infrastructure/persistence/repositories/PrismaDisbursementRepository.ts` | Database queries, PostgreSQL procedure bindings, `getDb(tx)` |
| **Application** | `src/application/use-cases/disbursement/CheckConvergenceUseCase.ts` | Executes per-payee convergence guard |
| **Application** | `src/application/use-cases/disbursement/CreateDisbursementOrderUseCase.ts` | Atomically creates payment orders and adds lines |
| **Application** | `src/application/use-cases/disbursement/ApproveDisbursementOrderUseCase.ts` | Enforces finance manager approval (Finding A.3) |
| **Application** | `src/application/use-cases/disbursement/ExecuteDisbursementPaymentUseCase.ts` | Atomically seals payments, writes Form-D ledger, unfreezes tribunal possession, executes XOR burn |
| **Application** | `src/application/use-cases/disbursement/TransformToTribunalUseCase.ts` | Redirects disputed payouts to court accounts |
| **Application** | `src/application/use-cases/disbursement/ProcessMonthlyAnnuitiesUseCase.ts` | Atomically processes due monthly annuity installments |
| **Security** | `src/modules/disbursement/services/DisbursementSecurityService.ts` | AES-256-GCM bank details encryption/decryption (Finding F.2) |
| **DI** | `src/infrastructure/di/modules/transaction.di.ts` | Global transaction manager DI registration |
| **DI** | `src/infrastructure/di/modules/disbursement.di.ts` | Module dependency injection container |

### 3.2 API Routes

| Route | Method | Permission | Purpose |
|---|---|---|---|
| `/api/disbursement/orders` | `GET` | `disbursement.view` | List orders (filter by `?proposal_id=X&status=Y`) |
| `/api/disbursement/orders` | `POST` | `disbursement.create` | Create a new payment order with lines (audit logged) |
| `/api/disbursement/orders/[id]/convergence` | `POST` | `disbursement.view` | Run per-payee convergence guard (audit logged) |
| `/api/disbursement/orders/[id]/approve` | `POST` | `disbursement.approve` | Finance approval transition to `FINANCE_APPROVED` (audit logged) |
| `/api/disbursement/orders/[id]/execute` | `POST` | `disbursement.execute` | Seal payment with RTGS UTR (audit logged) |
| `/api/disbursement/orders/[id]/transform-tribunal` | `POST` | `disbursement.tribunal.record` | Transform disputed order to court deposit (audit logged) |
| `/api/disbursement/orders/[id]/decrypt-bank` | `POST` | `disbursement.view` | Decrypt bank PII for authorized view (audit logged) |
| `/api/ledger` | `GET` | — | List Form-D ledger entries (paginated, from base table `disbursement.form_d_ledger`) |
| `/api/ledger` | `POST` | — | Append ledger entry directly to `disbursement.form_d_ledger` |
| `/api/ledger/verify` | `GET` | `disbursement.view` | Verify hash chain integrity (per-proposal) |

### 3.3 UI Pages

| Page | Route | Component |
|---|---|---|
| Payment Ledger | `/payment-ledger` | `PaymentLedgerView` |

The `PaymentLedgerView` displays:
- **Stats card**: Total entries, immutable count, total disbursed
- **Integrity card**: Live hash chain verification via `/api/ledger/verify` — shows green "All N entries verified" or red "Hash chain BROKEN!" with the broken entry ID
- **Add entry form**: Form-D ledger append (writes directly to base table `disbursement.form_d_ledger`)
- **Ledger table**: Paginated, with `plot_number` via JOIN to `master.land_plot`
- **Hash detail panel**: Click any row to inspect `row_hash`, `previous_hash`, and canonical input

---

## 4. Workflow States & Milestones

### 4.1 Order Status Lifecycle
```
DRAFT → CONVERGENCE_VERIFIED → FINANCE_APPROVED → EXECUTED → RECONCILED (Terminal)
                                                      ↑
                                              FAILED_EXECUTION (retry → FINANCE_APPROVED)
```

**Execution gate**: Strictly `FINANCE_APPROVED` orders only. All other states (including `DRAFT`, `CONVERGENCE_VERIFIED`, and `FAILED_EXECUTION`) return `order_not_finance_approved`.

### 4.2 Milestone Definitions
- `PAYMENT_EXECUTED`: Prerequisite: `POSSESSION_VERIFIED` (M5) and `FINANCE_APPROVED`. Triggered upon RTGS confirmation and Form-D ledger append.
- `PAYMENT_RECONCILED`: Bank reconciliation completed against official statement/scroll.
- `TRIBUNAL_DEPOSITED`: Court deposit completed for disputed land.
- `ANNUITY_STARTED`: Monthly annuity disbursement activated.

---

## 5. Database Schema

### 5.1 Tables Owned by M8

| Table | Purpose |
|---|---|
| `disbursement.order` | ONE payment order per person (PAN-keyed) |
| `disbursement.order_line` | Per-payroll-line detail; `UNIQUE(payroll_line_id)` prevents double-pay; includes `monetary_in_lieu` |
| `disbursement.form_d_ledger` | Permanent hash-chained record; append-only (`REVOKE UPDATE/DELETE`) |
| `disbursement.entitlement_ledger` | XOR/quota math engine; append-only |
| `disbursement.workflow_freeze` | Statutory window blocking |
| `disbursement.annuity_schedule` | Monthly payment plan (360 months) |
| `disbursement.annuity_installment` | Individual monthly payments |
| `disbursement.order_sequence` | Atomic order number allocation (`DISB/<projCd>/<seq>`) |
| `master.court_account` | Tribunal deposit accounts |

### 5.2 Key PostgreSQL Functions

| Function | Purpose |
|---|---|
| `disbursement.check_convergence(order_id)` | Per-payee convergence guard (source-module-aware, per-payee plot schedule isolation via `@>`, fail-closed fallbacks, Mode 6 deed verification per M44, UNVERIFIED claim lockout per M105) |
| `disbursement.append_ledger_entry(...)` | Atomic ledger append with idempotency check |
| `disbursement.exhaust_for_monetary(...)` | XOR burn: monetary compensation exhausts employment quota (gated on `monetary_in_lieu === true`) |
| `disbursement.allocate_order_no(project_id)` | Atomic order number allocation |
| `disbursement.compute_ledger_hash()` | BEFORE INSERT trigger: SHA-256 hash chain (per-proposal scoped per M40) |

### 5.3 Key Triggers

| Trigger | Table | Purpose |
|---|---|---|
| `trg_ledger_hash` | `form_d_ledger` | Computes `row_hash` and sets `previous_hash` on INSERT |
| `trg_no_duplicate_job` | `entitlement_ledger` | Prevents duplicate `JOB_CONSUMED` for same PAN |

---

## 6. Migrations

| Migration | Description | Status |
|---|---|---|
| `M38_disbursement_permanent_ledger.sql` | Full M8 schema: tables, functions, triggers, permissions | Applied |
| `M39_convergence_guard_fixes.sql` | Fix R&R lines can never pass convergence guard | Applied |
| `M40_hash_chain_scoping_and_trigger_fix.sql` | Scope hash chain per-proposal instead of global | Applied |
| `M44_disbursement_p0_remediation.sql` | Add `monetary_in_lieu` to `order_line`, replace `check_convergence` with fail-closed fallbacks, per-payee schedule ID isolation, and Mode 6 deed check | Applied |
| `M105_claims_unverified_payment_guard.sql` | Republish `check_convergence` so Pillar 2 rejects `match_status = 'UNVERIFIED'` claims in both the `claims` and legacy `public` branches (BR-63) | ⏳ awaiting manual execution |

After applying migrations: `npx prisma db pull && npx prisma generate`

---

## 7. Performance Notes

- **Batch insert**: `addOrderLines` uses a single `INSERT INTO ... VALUES (...), (...)` query instead of N sequential inserts.
- **Paginated ledger**: `/api/ledger` accepts `?limit=N&offset=M` (default 20, max 100 per `disbursementConfig.limits`).
- **Indexed columns**: `order(proposal_id)`, `order(payee_pan_hash)`, `order(status)`, `order_line(payroll_line_id)`, `form_d_ledger(paid_at)`, `form_d_ledger(proposal_id)`.

---

## 8. Test Coverage

| Test Suite / Area | Tests | Details |
|---|---|---|
| `CreateDisbursementOrderUseCase` | 6 | Happy path, header-only, invalid UUID, missing actor, bad enum, minimum amount |
| `CheckConvergenceUseCase` | 4 | Happy path, not found, bad UUID, 6-state machine restriction (DRAFT only) |
| `ExecuteDisbursementPaymentUseCase` | 6 | Happy path, anti-double-pay, DRAFT rejection, strict `FINANCE_APPROVED` requirement (rejection of `CONVERGENCE_VERIFIED`), tribunal possession unfreeze on execution |
| `ApproveDisbursementOrderUseCase` | 4 | Happy path (`CONVERGENCE_VERIFIED` → `FINANCE_APPROVED`), DRAFT rejection, missing actor, order not found |
| `TransformToTribunalUseCase` | 6 | Happy path, missing actor, not found, bad court UUID, short reason, EXECUTED rejection |
| `XOR Burn Guard (monetary_in_lieu)` | 2 | Ramesh (JOB, `false` → 0 burns), Sita (MONEY, `true` → 1 burn) |
| `DisbursementSecurityService` | 3 | AES-256-GCM encryption/decryption round-trip, tampered token rejection, account masking |
| `Post-Payment Reactions` | 1 | Transition claim to `Paid` & publish `CLAIM_STATE_CHANGED` |
| **`DisbursementUseCases.test.ts` Subtotal** | **32** | Core use cases, security, and P0/P1 flows |
| `Annuity Subsystem` | 4 | Schedule creation, 360 installments pre-generation, non-positive rejection, monthly sweep order creation, successor transfer upon board resolution |
| `Bank Reconciliation & Reversals` | 3 | `EXECUTED` → `RECONCILED`, rejection of non-executed, append-only Form-D negative reversal with `REV:` prefix |
| `DisbursementFactAdapter` | 2 | Domain fact resolution for `CHECKABLE_ENTITY_TYPES.DISBURSEMENT_ORDER`, missing entity fallback |
| **`DisbursementP2.test.ts` Subtotal** | **9** | Advanced subsystems (Annuity, Reconciliation, Facts) |
| **GRAND TOTAL** | **41** | **100% Passing (0 failures)** |

EventBus is mocked in tests to prevent real DB calls.

---

## 9. Permissions

| Permission | Purpose |
|---|---|
| `disbursement.view` | View orders, run convergence check, verify chain |
| `disbursement.create` | Create new payment orders |
| `disbursement.approve_finance` | Finance manager approval (`FINANCE_APPROVED`) |
| `disbursement.execute` | Execute RTGS payment |
| `disbursement.reconcile` | Bank reconciliation (`RECONCILED`) |
| `disbursement.annuity.manage` | Manage annuity schedules & successor transfers |
| `disbursement.tribunal.record` | Transform disputed orders to tribunal |
| `disbursement.decrypt_bank` | Decrypt and reveal sensitive bank PII on execution screen |
| `payment.view` / `ledger.view` | View Form-D ledger (`GET /api/ledger`) |
| `payment.create` | Append manual ledger entries (`POST /api/ledger`) |
| `ledger.export` | Export ledger data |

Note: No `ledger.edit` or `ledger.delete` permissions exist — by design. The ledger is append-only.

---

## 10. Background Event Reactions & Dynamic DI Resolution

- **XOR Revocation Reaction (`onDisbursementCompletedReaction`)**:
  - Located at: `src/core/jobs/handlers/onDisbursementCompleted.reaction.ts`
  - Listens to domain event `DISBURSEMENT_COMPLETED` triggered when payment orders execute.
  - Automatically revokes any nominee pool contributions linked to the disbursed share IDs (`REVOCATION_REASONS.MONETARY_PAYOUT`).
  - **Dynamic DI Pattern**: Resolves `nomineePoolRepository` via dynamic lookup (`getNomineePoolRepository()`) rather than static top-level import from `core.di.ts`. This breaks the circular dependency chain (`core.di` → `JobDispatcherService` → `processDomainEvent` → `reaction` → `core.di`) while allowing Vitest test runners to inject mock repositories seamlessly.

---

## 11. Phase 2 Implementations (M8 P2)

### 11.1 Annuity Subsystem (H.1)
- **Schedule Pre-generation**: `CreateAnnuityScheduleUseCase` pre-generates monthly installments for R&R claimants who choose recurring subsistence grants over lump sums.
- **Monthly Sweep**: `ProcessMonthlyAnnuitiesUseCase` and background job `monthlyAnnuitySweepJob` (registered in `JobDispatcherService`) sweep due installments up to a given cutoff date and generate `ANNUITY` disbursement orders.
- **Successor Continuation**: `TransferAnnuitySuccessorUseCase` allows assigning remaining installments to a designated legal heir upon board resolution, updating `current_payee_citizen` and saving structured resolution metadata.
- **Endpoints**:
  - `GET /api/disbursement/annuity`
  - `POST /api/disbursement/annuity`
  - `POST /api/disbursement/annuity/sweep`
  - `POST /api/disbursement/annuity/transfer`

### 11.2 Bank Reconciliation & Cryptographic Reversals (I.1)
- **Scroll Reconciliation**: `ReconcileDisbursementOrderUseCase` validates daily bank scroll references against `EXECUTED` orders, advancing order status to terminal `RECONCILED`.
- **Cryptographic Negative Reversal**: `ReverseLedgerEntryUseCase` appends negative entries (`amount_land = -X`, `amount_rnr = -Y`) with idempotency key `REV:<original_id>:<timestamp>`. The database trigger `compute_ledger_hash()` incorporates the reversal into the SHA-256 hash chain, maintaining tamper-evident auditability without ever modifying historical rows.
- **Endpoints**:
  - `POST /api/disbursement/orders/[id]/reconcile`
  - `POST /api/disbursement/orders/[id]/reverse`

### 11.3 Fact Adapter (J.1)
- `DisbursementFactAdapter` implements `IFactSourceAdapter` for `CHECKABLE_ENTITY_TYPES.DISBURSEMENT_ORDER`, resolving workflow states, monetary-in-lieu flags, and financial totals for rule engines and checklist evaluation.
- Registered in `src/infrastructure/di/modules/core.di.ts`.

### 11.4 Section L Frontend Workspace
- `DisbursementWorkspaceView`: 12-column responsive layout with 5 tabs (Orders & Convergence, RTGS Execution, Form-D Ledger, Annuities, Bank Reconciliation) and 4 sidebar widgets (`ConvergenceGateCard`, `FinancialSummaryCard`, `HashChainIntegrityCard`, `WorkflowTransitionsCard`).
- Mounted at `src/app/(dashboard)/disbursement/page.tsx` and registered in `NAV_ITEMS` under `/disbursement`.

---

## 12. Database Transaction Management & Rollback Guarantees (DEC-17)

### 12.1 Ambient Transaction Management Pattern
The disbursement subsystem deals with irreversible public funds, statutory land entitlements, and cryptographic hash-chained ledgers. To ensure that partial execution, network failure, or database errors never leave orphaned records, broken chains, or inconsistent entitlement states, all multi-entity mutations are executed using the **Ambient Transaction Pattern** defined in Architectural Decision `DEC-17`.

- **Core Interface (`ITransactionManager`)**:
  Located at `src/core/database/ITransactionManager.ts`, this interface defines the ambient transaction contract:
  ```typescript
  export type TxClient = Prisma.TransactionClient

  export interface ITransactionManager {
    runInTransaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T>
  }
  ```
- **Prisma Implementation (`PrismaTransactionManager`)**:
  Located at `src/infrastructure/persistence/PrismaTransactionManager.ts`, this adapter wraps Prisma's interactive `$transaction` API with protective enterprise timeouts:
  ```typescript
  export class PrismaTransactionManager implements ITransactionManager {
    async runInTransaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
      return (db as any).$transaction(async (tx: TxClient) => fn(tx), {
        timeout: 15000, // 15s execution timeout
        maxWait: 5000,  // 5s transaction acquisition wait
      })
    }
  }
  ```
- **Dependency Injection**:
  Registered in `src/infrastructure/di/modules/transaction.di.ts` and exported through `Container.ts` (`Container.transactionManager`). Injected directly into use case constructors.

### 12.2 Standardized Repository Propagation (`tx?: TxClient`)
Repositories in the disbursement module never manage transaction boundaries directly. Instead, they accept an optional transactional client `tx?: TxClient` across all mutating methods and resolve the active database handle through a standardized helper method:
```typescript
export class PrismaDisbursementRepository implements IDisbursementRepository {
  private getDb(tx?: TxClient) {
    return (tx as any) ?? db
  }

  async createOrder(data: CreateOrderInput, tx?: TxClient): Promise<DisbursementOrderDTO> {
    const client = this.getDb(tx)
    // executes against active transaction client when provided, or root db client
    ...
  }
}
```

### 12.3 Strict Elimination of Silent `catch {}` Error Swallowing
A critical requirement of transaction integrity is **fail-loud execution**. Historically, certain repository operations wrapped low-level errors in empty `try {} catch {}` blocks, which prevented the ambient Prisma transaction from rolling back and concealed statutory invariant failures.

Under DEC-17:
- All silent `catch {}` blocks have been eradicated from `PrismaDisbursementRepository`.
- Any PostgreSQL constraint violation (e.g. duplicate idempotency key on Form-D, foreign key mismatch, check constraint failure) throws immediately.
- The throwing error forces Prisma to issue an immediate `ROLLBACK` for the ambient transaction.
- The Use Case catches the error at its outer boundary and returns a clean, user-friendly `Fail(error.message)` per the `Result<T, E>` pattern without corrupting database state.

### 12.4 Disbursement Module Transaction Integrity Flows

#### 1. Atomic Payment Execution (`ExecuteDisbursementPaymentUseCase`)
Executing a disbursement order is an apex financial operation involving multiple interrelated tables and downstream reactions. In `ExecuteDisbursementPaymentUseCase`, all five critical mutation phases run inside a single atomic transaction:
```mermaid
sequenceDiagram
    participant UC as ExecuteDisbursementPaymentUseCase
    participant TM as ITransactionManager
    participant Repo as PrismaDisbursementRepository
    participant DB as PostgreSQL (Tx)
    participant Bus as EventBus

    UC->>TM: runInTransaction(fn)
    activate TM
    TM->>DB: BEGIN TRANSACTION
    TM->>Repo: recordPayment(order_id, rtgs_urn, actor, ack_file, tx)
    Repo->>DB: UPDATE disbursement.order SET status='EXECUTED'
    Repo->>DB: INSERT INTO disbursement.form_d_ledger (BR-6 Append-Only)
    opt If Tribunal Order
        TM->>Repo: clearTribunalPossessionFreeze(order_id, actor, tx)
        Repo->>DB: UPDATE disbursement.workflow_freeze SET is_frozen=false
    end
    loop For each monetary_in_lieu line (BR-2 XOR Burn)
        TM->>Repo: exhaustForMonetary(share_reg_id, ..., tx)
        Repo->>DB: INSERT INTO disbursement.entitlement_ledger (AREA_EXHAUSTED_MONETARY)
        Repo->>DB: UPDATE claims.share_register SET status='EXHAUSTED_MONETARY'
    end
    TM->>Bus: publish(DISBURSEMENT_COMPLETED, tx)
    Bus->>DB: INSERT INTO public.outbox_events
    alt All operations succeed
        TM->>DB: COMMIT TRANSACTION
        UC-->>UC: Return Ok(PaymentRecordResult)
    else Any step fails (e.g. XOR Burn Failure, Constraint Violation)
        TM->>DB: ROLLBACK TRANSACTION (All changes reverted)
        UC-->>UC: Return Fail(error.message)
    end
    deactivate TM
```
- **Step 1 — Payment Recording**: Order status updates to `EXECUTED` and payment audit metadata is written.
- **Step 2 — Form-D Permanent Ledger Append (BR-6)**: Appends immutable ledger row with SHA-256 hash chaining and idempotency verification.
- **Step 3 — Tribunal Possession Freeze Release (Finding C.1)**: If order type is `TRIBUNAL`, unfreezes `POSSESSION_FROZEN` in `disbursement.workflow_freeze`.
- **Step 4 — Statutory XOR Quota Burn (BR-2)**: Loops through order lines. For every line with `monetary_in_lieu === true`, calls `exhaust_for_monetary()` to record `AREA_EXHAUSTED_MONETARY` in `entitlement_ledger` and update `claims.share_register`. If any burn fails, the entire transaction throws and aborts.
- **Step 5 — Transactional Outbox Event Publishing**: Emits `DISBURSEMENT_COMPLETED` domain event to the PostgreSQL transactional outbox.
- **Atomic Rollback Guarantee**: If the bank UTR violates uniqueness, if the Form-D ledger fails, if a share record is locked/missing, or if the outbox insert fails, PostgreSQL rolls back all mutations. No money is marked paid without an immutable ledger entry and completed XOR burn.

#### 2. Atomic Order Creation (`CreateDisbursementOrderUseCase`)
When assembling an order from multiple payroll lines (M4 Land / M7 R&R):
- Order header creation (`createOrder`) and batch order line insertion (`addOrderLines`) are bound in a single transaction via `this.transactionManager.runInTransaction`.
- If line creation fails (e.g., duplicate `payroll_line_id` violation for BR-3, invalid foreign key, or invalid plot references), the entire transaction aborts.
- **Rollback Guarantee**: Eliminates orphan order headers with missing line items.

#### 3. Per-Installment Annuity Processing (`ProcessMonthlyAnnuitiesUseCase`)
For R&R claimants receiving recurring 30-year subsistence annuities (H.1):
- During monthly sweeps, each due installment is processed within its own independent transaction.
- The creation of the draft `ANNUITY` disbursement order and the marking of `disbursement.annuity_installment` as paid (`markInstallmentPaid`) form an atomic unit.
- **Isolation Guarantee**: If an installment fails (e.g., transient error or bad payee metadata), only that specific installment rolls back; all other valid installments in the sweep proceed and commit safely.

### 12.5 Testability & Mock Verification
For unit tests, `ITransactionManager` can be replaced with a passthrough or tracking mock:
```typescript
const mockTxManager: ITransactionManager = {
  runInTransaction: async <T>(fn: (tx: TxClient) => Promise<T>): Promise<T> => {
    return fn({} as TxClient)
  },
}
```
This enables rigorous testing of transactional logic and rollback failure modes in in-memory test environments without requiring a running PostgreSQL instance.


