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

### 2.1 The Per-Payee Convergence Guard
Each payment order is evaluated **independently**:
- A land-only payee is **never blocked** by an unrelated family's R&R dispute.
- The guard (`disbursement.check_convergence(order_id)`) checks only the lines belonging to the specific order:
  - **Land Lines**: M4 payroll in `AwardPublished` status, 21-day public window cleared, and M5 possession proven (`SIGNED_LOCKED`) strictly on the specific schedules in `order_line.plots` (Finding B.1 per-payee schedule-ID isolation via `@>`).
  - **Direct Purchase (Mode 6)**: For Direct Purchase proposals (`acq_mode_id = 6`), verifies `deed_reg_no IS NOT NULL` on `acq_proposal` instead of requiring physical possession pre-payment.
  - **R&R Lines**: M7 R&R payroll in `RnRAwardApproved` status and PAF census `LOCKED`.
  - **Disputed Lines**: Disputed claims are **transformed** into tribunal deposits, not blocked.
  - **Fail-Closed Fallbacks (Finding B.2)**: If any upstream table or query is unavailable, the guard returns `FALSE` with explicit failure codes (`PAYROLL_UNAVAILABLE`, `POSSESSION_UNAVAILABLE`, `RNR_PAYROLL_UNAVAILABLE`).

> **M39 & M44 Fixes**: The convergence guard is source-module-aware, enforces fail-closed safety, verifies per-payee plot schedule isolation via `@>`, and supports Mode 6 deed verification.

### 2.2 Form-D Permanent Immutable Ledger
- **Append-Only by DB Design**: `REVOKE UPDATE, DELETE` on `disbursement.form_d_ledger` — enforced at the PostgreSQL grant level, not application code. Corrections require append-only reversal entries with negative amounts and `REV:` idempotency keys.
- **Double-Pay Backstop**: `UNIQUE(idempotency_key)` makes duplicate payment for the same payroll line impossible at the PostgreSQL level.
- **SHA-256 Hash Chain**: Every row computes a cryptographic hash of its contents concatenated with the previous row's hash. Tampering with any historical entry invalidates the entire subsequent chain.
- **Per-Proposal Scoping (M40)**: The hash chain is scoped per-proposal. Entries from different proposals maintain independent chains, preventing cross-proposal chain links under concurrent inserts.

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

---

## 3. Application Structure

### 3.1 Source Files

| Layer | Path | Responsibility |
|---|---|---|
| **Config** | `src/core/config/disbursement.config.ts` | Single source of truth for limits, thresholds, statuses |
| **Config** | `src/core/config/module-codes.config.ts` | Canonical `MODULE_CODES.DISBURSEMENT`, entity types |
| **Validation** | `src/shared/schemas/disbursement.schema.ts` | Shared client/server Zod schemas (`.safeParse` only) |
| **Domain/Module** | `src/modules/disbursement/interfaces/IDisbursementRepository.ts` | Clean repository contract and DTOs |
| **Infrastructure** | `src/infrastructure/persistence/repositories/PrismaDisbursementRepository.ts` | Database queries & PostgreSQL procedure bindings |
| **Application** | `src/application/use-cases/disbursement/CheckConvergenceUseCase.ts` | Executes per-payee convergence guard |
| **Application** | `src/application/use-cases/disbursement/CreateDisbursementOrderUseCase.ts` | Creates payment orders and adds lines |
| **Application** | `src/application/use-cases/disbursement/ApproveDisbursementOrderUseCase.ts` | Enforces finance manager approval (Finding A.3) |
| **Application** | `src/application/use-cases/disbursement/ExecuteDisbursementPaymentUseCase.ts` | Seals payments, writes Form-D ledger, unfreezes tribunal possession, executes XOR burn |
| **Application** | `src/application/use-cases/disbursement/TransformToTribunalUseCase.ts` | Redirects disputed payouts to court accounts |
| **Security** | `src/modules/disbursement/services/DisbursementSecurityService.ts` | AES-256-GCM bank details encryption/decryption (Finding F.2) |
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
| `disbursement.check_convergence(order_id)` | Per-payee convergence guard (source-module-aware, per-payee plot schedule isolation via `@>`, fail-closed fallbacks, Mode 6 deed verification per M44) |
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

