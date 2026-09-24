# modules/ledger Module

## Purpose
This module encapsulates logic, components, and services specific to the permanent Form-D compensation ledger and financial ledger views.

In Module 8 (Disbursement & Permanent Ledger), the repository reads and writes directly to/from the base table `disbursement.form_d_ledger` via `PrismaDisbursementRepository.findFormDLedgerEntries()` with a JOIN to `master.land_plot` for `plot_number`. Hash chain verification uses `verifyLedgerChain()` which validates per-proposal chains (M40).

The legacy compatibility view `public.form_d_ledger_entry` was dropped during database schema normalization. All ledger operations are single-homed directly in `disbursement.form_d_ledger`.

## File-by-file breakdown
| File | Description |
|------|-------------|
| `src/modules/disbursement/interfaces/IDisbursementRepository.ts` | Repository interface: disbursement orders, Form-D ledger, annuities, reversals, chain verification |
| `src/infrastructure/persistence/repositories/PrismaDisbursementRepository.ts` | Primary implementation: writes and reads directly to/from base table `disbursement.form_d_ledger`, JOINs `master.land_plot`, executes append-only cryptographic reversals |
| `src/modules/disbursement/services/DisbursementSecurityService.ts` | Authenticated AES-256-GCM encryption/decryption for bank details |
| `src/modules/ledger/interfaces/ILedgerEntryRepository.ts` | Ledger repository contract for ledger queries |
| `src/infrastructure/persistence/repositories/PrismaLedgerEntryRepository.ts` | Ledger repository implementation querying base table `disbursement.form_d_ledger` |
| `src/application/use-cases/disbursement/` | Core M8 use cases: `CreateDisbursementOrderUseCase`, `CheckConvergenceUseCase`, `ApproveDisbursementOrderUseCase`, `ExecuteDisbursementPaymentUseCase`, `TransformToTribunalUseCase`, `CreateAnnuityScheduleUseCase`, `ProcessMonthlyAnnuitiesUseCase`, `TransferAnnuitySuccessorUseCase`, `ReconcileDisbursementOrderUseCase`, `ReverseLedgerEntryUseCase` |
| `src/application/use-cases/ledger/AppendLedgerEntryUseCase.ts` | Ledger append use case (writes directly to `disbursement.form_d_ledger`) |
| `src/application/use-cases/ledger/ListLedgerEntriesUseCase.ts` | Ledger list use case (reads directly from `disbursement.form_d_ledger`) |

## API Routes
| Route | Method | Description |
|-------|--------|-------------|
| `/api/disbursement/orders` | `GET` / `POST` | List and create payment orders |
| `/api/disbursement/orders/[id]/convergence` | `POST` | Execute per-payee convergence guard |
| `/api/disbursement/orders/[id]/approve` | `POST` | Finance Manager dual-control approval (`FINANCE_APPROVED`) |
| `/api/disbursement/orders/[id]/execute` | `POST` | Seal RTGS payment, unfreeze tribunal possession, run XOR burn |
| `/api/disbursement/orders/[id]/transform-tribunal` | `POST` | Redirect disputed order to court deposit account |
| `/api/disbursement/orders/[id]/decrypt-bank` | `POST` | Decrypt and view sensitive bank PII (audit logged) |
| `/api/disbursement/orders/[id]/reconcile` | `POST` | Reconcile order against official bank scroll |
| `/api/disbursement/orders/[id]/reverse` | `POST` | Append-only negative Form-D reversal (`REV:` prefix) |
| `/api/disbursement/annuity` | `GET` / `POST` | List and create 360-month annuity schedules |
| `/api/disbursement/annuity/sweep` | `POST` | Batch sweep due monthly installments |
| `/api/disbursement/annuity/transfer` | `POST` | Transfer annuity to successor upon board resolution |
| `/api/ledger` | `GET` | Paginated Form-D ledger from M8 schema (`?limit=N&offset=M`) |
| `/api/ledger` | `POST` | Legacy append (compat) |
| `/api/ledger/verify` | `GET` | Per-proposal hash chain verification |

## Key dependencies
**Internal Modules:**
- `src/modules/disbursement/` (primary domain logic)
- `@/lib/db`
- `src/core/jobs/JobDispatcherService` (background jobs & reactions)

**External Packages:**
- `@prisma/client`
- `crypto` (hash chain verification, AES-256-GCM encryption)

## Entry points
- `DisbursementWorkspaceView.tsx` (12-column consolidated workspace at `/disbursement`)
- `PaymentLedgerView.tsx` (dedicated ledger inspection view at `/payment-ledger`)
- `disbursement.di.ts` (primary DI container)
- `finance.di.ts` (legacy fallback DI container)
