# Tenant Transaction Caller Inventory

Generated from `src/**/*.ts`. Total matches: **68**.

This is an inventory, not proof that every caller is tenant-safe. Direct Prisma transactions require migration to the centralized context-aware manager or an explicit shared/system classification.

## Classification baseline

- **68 total matches**: 44 direct Prisma transaction references and 24 transaction-manager references.
- **Shared `db.$transaction` wrapper coverage**: callback-style transactions issued through the shared `src/lib/db.ts` client receive the active trusted request context. This is compatibility coverage, not a substitute for explicit dependency injection.
- **Independently injected/raw clients still requiring migration review**: `ReleasePlotsToM3UseCase`, `RegisterPafCensusUseCase`, `form3WindowExpirySweep.job.ts`, `importAgencyCensus.job.ts`, `workflow/spine/engine.ts`, and any repository accepting a client argument rather than the shared client.
- **Tenant-sensitive paths**: proposal/acquisition, PAF, claims, payroll/disbursement, R&R, document, file, and Form-D ledger transactions. These must have authenticated or trusted-lineage tenant context before RLS enablement.
- **Shared/system paths**: audit reports, password reset administration, localization configuration, global sweeps, outbox polling, and generated Prisma client declarations. These require explicit system/admin classification and must not inherit an arbitrary tenant from a caller.
- **Transaction-manager paths**: use cases already calling `runInTransaction` are the preferred migration target because they accept `TenantTransactionContext` directly.

The inventory must be regenerated after each caller migration. RLS work remains blocked until the independently injected clients and system classifications are reviewed in the dedicated non-superuser test environment.

## `src/app/api/claims/publish-form-iii/route.ts`

- line 72 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`

## `src/application/use-cases/disbursement/CreateDisbursementBatchUseCase.ts`

- line 43 — transaction_manager: `runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),`
- line 87 — transaction_manager: `const createdOrder = await this.transactionManager.runInTransaction(async (tx) => {`

## `src/application/use-cases/disbursement/CreateDisbursementOrderUseCase.ts`

- line 29 — transaction_manager: `runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),`
- line 48 — transaction_manager: `const createdOrder = await this.transactionManager.runInTransaction(async (tx) => {`

## `src/application/use-cases/disbursement/ProcessMonthlyAnnuitiesUseCase.ts`

- line 32 — transaction_manager: `runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),`
- line 62 — transaction_manager: `const orderId = await this.transactionManager.runInTransaction(async (tx) => {`

## `src/application/use-cases/disbursement/ReleaseDisbursementBatchUseCase.ts`

- line 77 — transaction_manager: `runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),`
- line 189 — transaction_manager: `const executionResult = await this.transactionManager.runInTransaction(async (tx) => {`

## `src/application/use-cases/disbursement/SettleDisbursementBatchUseCase.ts`

- line 53 — transaction_manager: `runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),`
- line 112 — transaction_manager: `const settlementData = await this.transactionManager.runInTransaction(async (tx) => {`

## `src/application/use-cases/land-acquisition/ImportRorScheduleUseCase.ts`

- line 113 — transaction_manager: `const result = await this.transactionManager.runInTransaction(async (tx) => {`

## `src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts`

- line 59 — direct_prisma_transaction: `if (typeof client.$transaction === 'function' && !request.skipTransaction) {`
- line 60 — direct_prisma_transaction: `return await client.$transaction(async (txClient: any) => {`

## `src/application/use-cases/land-acquisition/TriggerM3ClaimsUseCase.ts`

- line 216 — transaction_manager: `const result = await this.transactionManager.runInTransaction(async (tx: any) => {`

## `src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts`

- line 152 — transaction_manager: `const execResult = await this.transactionManager.runInTransaction(async (tx) => {`

## `src/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase.ts`

- line 197 — transaction_manager: `: await this.transactionManager.runInTransaction(runLogic)`

## `src/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase.ts`

- line 43 — transaction_manager: `const result = await this.transactionManager.runInTransaction(async (tx) => {`

## `src/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase.ts`

- line 308 — transaction_manager: `: await this.transactionManager.runInTransaction(runLogic)`

## `src/application/use-cases/paf/LockPafCensusUseCase.ts`

- line 120 — transaction_manager: `const runInTransaction = <T>(fn: (tx?: unknown) => Promise<T>): Promise<T> =>`
- line 128 — transaction_manager: `card = await runInTransaction(async (tx) => {`

## `src/application/use-cases/paf/RegisterPafCensusUseCase.ts`

- line 79 — direct_prisma_transaction: `const runner = typeof repoOrPrisma.$transaction === 'function'`
- line 80 — direct_prisma_transaction: `? (fn: any) => repoOrPrisma.$transaction(fn)`

## `src/application/use-cases/possession/SupersedePossessionRecordUseCase.ts`

- line 17 — transaction_manager: `runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),`
- line 43 — transaction_manager: `const newRecord = await this.transactionManager.runInTransaction(async (tx: TxClient) => {`

## `src/core/audit/infrastructure/persistence/PrismaAuditRepository.ts`

- line 71 — direct_prisma_transaction: `const [totalCount, filteredCount, logs] = await prisma.$transaction([`

## `src/core/checklist/usecases/UpdateChecklistSubmissionUseCase.ts`

- line 59 — transaction_manager: `runInTransaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => fn(undefined as any)`
- line 333 — transaction_manager: `return await txManager.runInTransaction(async (tx) => {`

## `src/core/database/ITransactionManager.ts`

- line 24 — transaction_manager: `runInTransaction<T>(fn: (tx: TxClient) => Promise<T>, context?: TenantTransactionContext): Promise<T>`

## `src/core/jobs/handlers/form3WindowExpirySweep.job.ts`

- line 198 — direct_prisma_transaction: `const runTransaction = typeof db.$transaction === 'function'`
- line 199 — direct_prisma_transaction: `? db.$transaction.bind(db)`

## `src/core/jobs/handlers/generateDocument.job.ts`

- line 63 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`

## `src/core/jobs/handlers/importAgencyCensus.job.ts`

- line 732 — direct_prisma_transaction: `if (typeof dbClient?.$transaction === 'function') {`
- line 733 — direct_prisma_transaction: `await dbClient.$transaction(async () => {`

## `src/core/notifications/EventBus.ts`

- line 6 — direct_prisma_transaction: `*     business operation (pass `tx` from `db.$transaction`).`

## `src/core/workflow/spine/engine.ts`

- line 209 — direct_prisma_transaction: `if (typeof client.$transaction === 'function') {`
- line 210 — direct_prisma_transaction: `return await client.$transaction(async (txClient: any) => {`

## `src/infrastructure/persistence/PrismaTransactionManager.ts`

- line 12 — transaction_manager: `async runInTransaction<T>(fn: (tx: TxClient) => Promise<T>, context?: TenantTransactionContext): Promise<T> {`
- line 13 — direct_prisma_transaction: `return (db as any).$transaction(async (tx: TxClient) => {`

## `src/infrastructure/persistence/repositories/PrismaAcqProposalRepository.ts`

- line 326 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`
- line 393 — direct_prisma_transaction: `const result = await db.$transaction(async (tx) => {`
- line 790 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`
- line 901 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`
- line 994 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`

## `src/infrastructure/persistence/repositories/PrismaClaimRepository.ts`

- line 716 — direct_prisma_transaction: `return db.$transaction(async (tx) => {`

## `src/infrastructure/persistence/repositories/PrismaDisbursementRepository.ts`

- line 250 — direct_prisma_transaction: `await db.$transaction(`

## `src/infrastructure/persistence/repositories/PrismaLandOwnerRepository.ts`

- line 70 — direct_prisma_transaction: `return db.$transaction(async (tx) => {`

## `src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts`

- line 145 — direct_prisma_transaction: `return db.$transaction(async (tx) => {`
- line 206 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`
- line 283 — direct_prisma_transaction: `return db.$transaction(async (tx) => {`

## `src/infrastructure/persistence/repositories/PrismaPafCensusRepository.ts`

- line 42 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`

## `src/infrastructure/persistence/repositories/PrismaPafFamilyRepository.ts`

- line 676 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`
- line 743 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`
- line 925 — direct_prisma_transaction: `return db.$transaction((tx) => fn(tx), { timeout: 20_000 })`

## `src/infrastructure/persistence/repositories/PrismaPlotRepository.ts`

- line 127 — direct_prisma_transaction: `return await db.$transaction(async (tx) => {`

## `src/infrastructure/persistence/repositories/PrismaProjectRepository.ts`

- line 455 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`
- line 494 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`
- line 1005 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`

## `src/lib/generated/prisma/internal/class.ts`

- line 176 — direct_prisma_transaction: `* const [george, bob, alice] = await prisma.$transaction([`
- line 185 — direct_prisma_transaction: `$transaction<P extends Prisma.PrismaPromise<any>[]>(arg: [...P], options?: { maxWait?: number, timeout?: number, isolationLevel?: Prisma.TransactionIsolationLevel }): runtime.Types.Utils.JsPromise<runtime.Types.Utils.UnwrapTuple<P>>`
- line 187 — direct_prisma_transaction: `$transaction<R>(fn: (prisma: Omit<PrismaClient, runtime.ITXClientDenyList>) => runtime.Types.Utils.JsPromise<R>, options?: { maxWait?: number, timeout?: number, isolationLevel?: Prisma.TransactionIsolationLevel }): runtime.Types.Utils.JsPromise<R>`

## `src/modules/admin/users/application/use-cases/ResetPasswordUseCase.ts`

- line 25 — direct_prisma_transaction: `await db.$transaction([`

## `src/modules/document-engine/infrastructure/persistence/PrismaDocumentInstanceRepository.ts`

- line 183 — direct_prisma_transaction: `return db.$transaction(async (tx) => {`
- line 217 — direct_prisma_transaction: `return db.$transaction(async (tx) => {`
- line 265 — direct_prisma_transaction: `return db.$transaction(async (tx) => {`

## `src/modules/file-management/infrastructure/persistence/PrismaFileRepository.ts`

- line 228 — direct_prisma_transaction: `await db.$transaction(async (tx) => {`

## `src/modules/localization/application/use-cases/ManageLanguageUseCase.ts`

- line 64 — direct_prisma_transaction: `await db.$transaction([`

## `src/modules/paf/interfaces/IPafFamilyRepository.ts`

- line 137 — direct_prisma_transaction: `* `tx` lets the caller run the flip inside `db.$transaction` so the census lock`

