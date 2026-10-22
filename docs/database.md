# Database Architecture & Ambient Transaction Management

## 1. Overview & Principles

COALRR employs PostgreSQL 16+ as its single authoritative relational database, structured across **13 domain schemas** and accessed through Prisma ORM within Clean Architecture boundaries. 

### Core Database Invariants
1. **Layered Access Only (DEC-2 & service-layer.md)**: Application and Domain layers NEVER import Prisma (`db.*`) or execute raw SQL. All persistence operations occur inside Repositories located in `src/infrastructure/persistence/` or module infrastructure directories.
2. **Ambient Transaction Management (DEC-17)**: Multi-step atomic operations across repositories are coordinated by `ITransactionManager` without coupling Use Cases or repositories to specific database drivers or leaking transaction handles outside the persistence layer.
3. **Fail-Loud Execution**: Silent `try {} catch {}` error swallowing is strictly prohibited. Database constraints and transaction errors bubble up to trigger immediate PostgreSQL `ROLLBACK` and return typed domain failures (`Fail(error.message)`).
4. **Append-Only Financial Ledgers (BR-6)**: Tables `disbursement.form_d_ledger` and `disbursement.entitlement_ledger` are strictly append-only (`REVOKE UPDATE, DELETE`). Corrections require negative-amount reversal rows.
5. **Zero Phantom Tables**: Every model in `prisma/schema.prisma` must map to a physical table in the PostgreSQL catalog (`PRISMA_ONLY = 0`).
6. **Strict FK Naming Identity (BR-19)**: Every foreign key column must identically match the target primary key column name ($\text{Column Name}(\text{FK}) \equiv \text{Column Name}(\text{Target PK})$), except for sanctioned whitelist exceptions (`parent_id`, `superseded_by`, actor tracking).

---

## 2. Ambient Transaction Management Pattern (DEC-17)

### 2.1 The Problem
In complex statutory platforms like COALRR, financial payouts, land acquisitions, and entitlement calculations span multiple distinct database tables and aggregate roots. If executed sequentially without atomic transaction boundaries:
- A failure midway (e.g. invalid share register ID during XOR burn or unique constraint violation on an idempotency key) leaves partially written records (e.g. an order created without lines, or money recorded as paid without an immutable ledger entry).
- Silent error swallowing (`catch {}`) masks database errors, leading the application to assume success when mutations were actually lost.

### 2.2 Core Interface (`ITransactionManager`)
To preserve Clean Architecture layering and eliminate driver coupling in Use Cases, the transaction contract is declared in the Core layer:
- **Location**: `src/core/database/ITransactionManager.ts`

```typescript
import type { Prisma } from '@/lib/generated/prisma/client'

export type TxClient = Prisma.TransactionClient

export interface ITransactionManager {
  /**
   * Executes an asynchronous callback within a managed database transaction.
   * If the callback resolves, the transaction commits.
   * If the callback rejects/throws, the transaction automatically rolls back.
   */
  runInTransaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T>
}
```

### 2.3 Prisma Implementation (`PrismaTransactionManager`)
The concrete implementation adapts Prisma Client's interactive transactions:
- **Location**: `src/infrastructure/persistence/PrismaTransactionManager.ts`

```typescript
import { db } from '@/lib/db'
import type { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'

export class PrismaTransactionManager implements ITransactionManager {
  async runInTransaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
    return (db as any).$transaction(async (tx: TxClient) => fn(tx), {
      timeout: 15000, // 15-second execution timeout prevents zombie locks
      maxWait: 5000,  // 5-second connection acquisition wait
    })
  }
}
```

### 2.4 Dependency Injection (`Container.ts`)
The transaction manager is registered in DI and pinned to `globalThis` in development to survive Next.js HMR:
- **Location**: `src/infrastructure/di/modules/transaction.di.ts`
- **Aggregated in**: `src/infrastructure/di/Container.ts` (`export * from './modules/transaction.di'`)

```typescript
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'

const globalForTxDI = globalThis as unknown as {
  transactionManager: PrismaTransactionManager | undefined
}

export const transactionManager = globalForTxDI.transactionManager ?? new PrismaTransactionManager()

if (process.env.NODE_ENV !== 'production') {
  globalForTxDI.transactionManager = transactionManager
}
```

### 2.5 Standardized Repository Client Propagation (`tx?: TxClient`)
Repositories remain transaction-agnostic while seamlessly participating in ambient transactions when passed a transaction client:
1. Every mutating repository method accepts an optional trailing parameter: `tx?: TxClient`.
2. Repositories implement the standardized client-resolution helper `private getDb(tx?: TxClient)`:

```typescript
export class PrismaDisbursementRepository implements IDisbursementRepository {
  /**
   * Resolves the active database client: uses the transactional client if provided,
   * otherwise defaults to the root database client.
   */
  private getDb(tx?: TxClient) {
    return (tx as any) ?? db
  }

  async createOrder(data: CreateOrderInput, tx?: TxClient): Promise<DisbursementOrderDTO> {
    const client = this.getDb(tx)
    return client.order.create({ data })
  }

  async addOrderLines(orderId: string, lines: OrderLineInput[], tx?: TxClient): Promise<DisbursementOrderLineDTO[]> {
    const client = this.getDb(tx)
    // executes within the same atomic transaction
    return client.order_line.createManyAndReturn({ data: lines })
  }
}
```

### 2.6 Strict Elimination of Empty `catch {}` Error Swallowing
A core tenet of DEC-17 is **zero silent error swallowing**:
- Repositories MUST NEVER catch exceptions and return `null`, empty arrays, or boolean false without re-throwing, unless the operation is explicitly designed to handle a benign `P2025` (RecordNotFound) lookup.
- If a database query fails inside `runInTransaction`, the error MUST bubble up. Prisma catches the unhandled rejection, aborts the interactive transaction, issues a PostgreSQL `ROLLBACK`, and re-throws the error to the caller.
- The Use Case wraps `runInTransaction` in a single outer `try ... catch` block to log the error and return a typed `Fail(error.message)` per the `Result<T, E>` pattern.

---

## 3. Use Case Orchestration & Disbursement Integrity

Application Use Cases inject `ITransactionManager` alongside required repositories. The Use Case defines the atomic boundary, coordinating multiple repository calls without managing SQL transactions directly.

### 3.1 Payment Execution Flow (`ExecuteDisbursementPaymentUseCase`)
Executing a payment order touches 5 distinct tables and registers an outbox event. The entire sequence is guaranteed atomic:

```typescript
export class ExecuteDisbursementPaymentUseCase implements IUseCase<Request, PaymentRecordResult> {
  constructor(
    private readonly disbursementRepository: IDisbursementRepository,
    private readonly transactionManager: ITransactionManager = defaultTxManager
  ) {}

  async execute(request: ExecuteDisbursementPaymentRequest): Promise<Result<PaymentRecordResult>> {
    try {
      // 1. Validation & Pre-execution gates (outside transaction to avoid lock holding)
      const order = await this.disbursementRepository.findOrderById(request.order_id)
      if (order.status !== disbursementConfig.orderStatuses.FINANCE_APPROVED) {
        return Fail('validation.disbursement.order_not_ready_for_execution')
      }

      // 2. Atomic Multi-Repository Execution
      const paymentResult = await this.transactionManager.runInTransaction(async (tx) => {
        // A. Record payment & set status to EXECUTED
        const res = await this.disbursementRepository.recordPayment(order.order_id, request.rtgs_urn, request.actor, request.ack_file_id, tx)

        // B. Clear Tribunal Possession Freeze if tribunal deposit
        if (order.order_type === disbursementConfig.orderTypes.TRIBUNAL) {
          await this.disbursementRepository.clearTribunalPossessionFreeze(order.order_id, request.actor, tx)
        }

        // C. Statutory XOR Burn Loop (BR-2): Cash in lieu of job irrevocably burns employment
        if (order.lines && order.lines.length > 0) {
          for (const line of order.lines) {
            if (line.share_reg_id && order.payee_pan_hash && line.monetary_in_lieu === true) {
              const burnRes = await this.disbursementRepository.exhaustForMonetary(
                line.share_reg_id,
                line.payroll_line_id,
                order.payee_pan_hash,
                request.actor,
                tx
              )
              if (!burnRes.success && !burnRes.already_burned) {
                throw new Error(`XOR burn failed for share register ${line.share_reg_id}`)
              }
            }
          }
        }

        // D. Transactional Outbox Event Publishing
        await EventBus.publish({
          event_name: 'DISBURSEMENT_COMPLETED',
          module: 'disbursement',
          user_id: request.actor,
          entity_id: order.order_id,
          data: { order_id: order.order_id, rtgs_urn: request.rtgs_urn },
        }, tx)

        return res
      })

      return Ok(paymentResult)
    } catch (error: any) {
      Audit.logFailure('DISBURSEMENT_PAYMENT_FAILED', { error: error.message })
      return Fail(error.message || 'disbursement.payment_execution_failed')
    }
  }
}
```

#### Rollback Guarantees
| Failure Point | System State After Rollback |
|---|---|
| Duplicate RTGS UTR (`UNIQUE` constraint) | Zero lines burned, zero ledger entries added, order remains `FINANCE_APPROVED`. |
| Form-D Hash Trigger failure | Transaction rolled back; no inconsistent ledger row is created. |
| XOR Burn failure on Line 3 of 5 | Lines 1 and 2 burns are completely reverted; share register status restored. |
| Outbox event insert failure | Payment not executed; no unsent background notification generated. |

---

### 3.2 Order Creation Flow (`CreateDisbursementOrderUseCase`)
Assembling a disbursement order bundles multiple compensation lines from Land Acquisition (M4) and/or R&R (M7):
```typescript
const createdOrder = await this.transactionManager.runInTransaction(async (tx) => {
  const order = await this.disbursementRepository.createOrder(orderData, tx)

  if (data.lines && data.lines.length > 0) {
    const createdLines = await this.disbursementRepository.addOrderLines(order.order_id, linesToCreate, tx)
    order.lines = createdLines
  }

  return order
})
```
- **Rollback Guarantee**: If any order line insertion fails (e.g. duplicate line constraint for BR-3 anti-double-pay or foreign key violation), the order header is rolled back. Eliminates orphan order headers with empty lines.

---

### 3.3 Monthly Annuity Processing Flow (`ProcessMonthlyAnnuitiesUseCase`)
For long-term 30-year subsistence annuities (H.1):
```typescript
for (const inst of dueForSchedule) {
  const orderId = await this.transactionManager.runInTransaction(async (tx) => {
    const order = await this.disbursementRepository.createOrder({ ... }, tx)
    await this.disbursementRepository.markInstallmentPaid(inst.installment_id, order.order_id, actor, tx)
    return order.order_id
  })
  createdOrders.push(orderId)
}
```
- **Isolation Guarantee**: Each installment executes in its own distinct transaction. If installment #4 fails, installments #1, #2, and #3 remain safely committed, and installment #5 continues processing.

---

## 4. Testing & Mock Verification

The ambient transaction design decouples application logic from Prisma, enabling fast, isolated unit testing.

### Test Isolation via Mock Transaction Manager
Use cases supply a default fallback or accept a mock in unit tests:
```typescript
// tests/unit/mocks/MockTransactionManager.ts
export class MockTrackingTransactionManager implements ITransactionManager {
  public transactionCount = 0
  public rolledBack = false

  async runInTransaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
    this.transactionCount++
    try {
      return await fn({} as TxClient)
    } catch (err) {
      this.rolledBack = true
      throw err
    }
  }
}
```
In unit tests:
```typescript
const mockTx = new MockTrackingTransactionManager()
const useCase = new ExecuteDisbursementPaymentUseCase(mockRepo, mockTx)
const result = await useCase.execute(payload)

expect(mockTx.transactionCount).toBe(1)
expect(result.isOk).toBe(true)
```

---

## 5. PostgreSQL Schema Topology & Agent Memory

The database is divided into 13 PostgreSQL schemas according to domain boundaries:

| Schema | Domain / Purpose | Key Tables |
|---|---|---|
| `acquisition` | Land acquisition proposals, stages, and snapshots | `acq_proposal`, `proposal_snapshot`, `acq_land_schedule` |
| `audit` | Central security and data modification audit trail | `audit_log`, `captcha_audit_log`, `signed_url_log` |
| `citizen` | Citizen identity and family hierarchy | `citizen_profile`, `family_member` |
| `claims` | Land ownership claims & share register | `form_i_claim`, `share_register` |
| `disbursement` | Payment orders, immutable ledgers, annuities | `order`, `order_line`, `form_d_ledger`, `entitlement_ledger` |
| `edx` | Electronic Data Exchange & external sync | `edx_exchange_batch`, `edx_exchange_item` |
| `employment` | Coal company employment sponsorship & quotas | `nominee_application`, `nominee_pool` |
| `master` | Standard master codes, projects, mines, courts | `project`, `mine`, `court_account`, `app_modules` |
| `paf` | Project Affected Families (PAF) census | `paf_family`, `paf_member` |
| `payroll` | Land compensation payroll & award publish | `compensation_payroll`, `compensation_payroll_line` |
| `possession` | Land possession certificates & evidence | `possession_record`, `possession_plot` |
| `public` | Shared cross-cutting framework entities | `workflow_states`, `workflow_transitions`, `workflow_task`, `outbox_events`, `document_instance` |
| `rnr` | Rehabilitation & Resettlement awards & payroll | `rnr_payroll`, `rnr_payroll_line` |

### Workflow State Machine Catalog & Capability Columns (M70, M71, DEC-21)
The PostgreSQL catalog houses the Single Source of Truth for all workflow state transitions across the platform:
- **`public.workflow_states` (101 rows)**: Explicitly defines state codes for all 9 workflow machines (`LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_DP`, `LAND_SCHEDULE_RFCTLARR`, `COMPENSATION_PAYROLL`, `EMPLOYMENT_APP`, `PAF_CENSUS`, `POSSESSION`, `RNR_PAYROLL`, `DISBURSEMENT`).
  - **M70 Capability Columns**: Added `allows_edit BOOLEAN NOT NULL DEFAULT false`, `is_initial BOOLEAN NOT NULL DEFAULT false`, and `phase_category VARCHAR(40) NOT NULL DEFAULT 'OPERATIONAL'` to enforce edit gating dynamically in the database without hardcoded string arrays.
- **`public.workflow_transitions` (165 rows)**: Directed acyclic graphs detailing legal transitions between states, required roles (`required_role`), and statutory permissions (`required_permission`). Seeded and completed in migration `M71_seed_missing_module_transitions.sql`.

### Production Data Sanitization & Orphan Purge (M76, DEC-16, DEC-29)
Migration `M76_m1_m2_production_data_cleanup.sql` establishes a clean, consistent production baseline across Module 1 (Project Master) and Module 2 (Land Acquisition & FSM Engine):
- **Orphan Reference Purge**:
  - `public.checklist_submission`: Purged orphaned submissions referencing non-existent project codes (e.g. test project `204999M9990001`).
  - `acquisition.plot_schedule_history`: Purged plot history rows referencing deleted test proposals.
  - `public.entity_flag`: Removed entity flags linked to deleted proposals (`entity_type = 'acq_land_schedule'`).
  - `public.file_attachment`: Purged orphaned file attachments referencing deleted projects and proposals.
- **Legacy Table Truncation (DEC-16)**:
  - `public.workflow_review_task`: Fully truncated deprecated legacy review task table, permanently superseded by canonical `public.workflow_task` per DEC-16.
- **Synthetic Test Artifact Reset**:
  - `public.timeline_event`: Purged synthetic E2E walk messages (`E2E:%` and `Auto-completed:%`).
  - `public.workflow_task`: Reset synthetic test remarks and automated completion justifications.
- **FSM Phase Harmonization**:
  - `public.process_instance`: Aligned all active proposal instances (`entity_type = 'acq_land_schedule'`) to canonical `current_phase = 'Drafting'`, correcting legacy non-canonical step codes (`DP_PREPARATION`, `RFCTLARR_PREPARATION`, and misspelled `AdministrativeApproved`).
- **Project Master & Proposal Parameter Sanitization**:
  - `master.project`: Sanitized Mugma Open Cast Project (Phase-I) (`proj_cd = '20460146240001'`) parameters from test values to realistic baseline targets: `total_emp_sanctioned = 140`, `land_budget = ₹4,20,00,000.00` (₹4.20 Cr), and `rr_budget = ₹1,80,00,000.00` (₹1.80 Cr).
  - `acquisition.acq_proposal`: Replaced mock/instruction placeholder strings in `purpose_justification` with authentic statutory legal texts for active proposals.
- **In-File Assertions**: Includes 10 post-flight assertions guaranteeing zero orphans, zero review tasks, zero synthetic walk traces, 100% Drafting phase alignment, and exact parameter compliance.

### Agent Memory Protocol & Schema Sync
- Single Source of Truth: `.agent-memory/schema-map.md`
- Regeneration Script: `npx tsx scripts/audit/generate-schema-memory.ts`
- Freshness Validation: `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts`
- TypeScript Integrity: `npx tsc --noEmit`
