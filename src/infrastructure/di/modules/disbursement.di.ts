/**
 * Disbursement Module Dependency Injection.
 *
 * Configures and registers repositories and use cases for the Disbursement & Permanent Ledger Module.
 * Follows Clean Architecture and architecture.md conventions.
 */

import { PrismaDisbursementRepository } from '@/infrastructure/persistence/repositories/PrismaDisbursementRepository'
import { CheckConvergenceUseCase } from '@/application/use-cases/disbursement/CheckConvergenceUseCase'
import { CreateDisbursementOrderUseCase } from '@/application/use-cases/disbursement/CreateDisbursementOrderUseCase'
import { ExecuteDisbursementPaymentUseCase } from '@/application/use-cases/disbursement/ExecuteDisbursementPaymentUseCase'
import { TransformToTribunalUseCase } from '@/application/use-cases/disbursement/TransformToTribunalUseCase'
import { ApproveDisbursementOrderUseCase } from '@/application/use-cases/disbursement/ApproveDisbursementOrderUseCase'
import { CreateAnnuityScheduleUseCase } from '@/application/use-cases/disbursement/CreateAnnuityScheduleUseCase'
import { ProcessMonthlyAnnuitiesUseCase } from '@/application/use-cases/disbursement/ProcessMonthlyAnnuitiesUseCase'
import { TransferAnnuitySuccessorUseCase } from '@/application/use-cases/disbursement/TransferAnnuitySuccessorUseCase'
import { ReconcileDisbursementOrderUseCase } from '@/application/use-cases/disbursement/ReconcileDisbursementOrderUseCase'
import { ReverseLedgerEntryUseCase } from '@/application/use-cases/disbursement/ReverseLedgerEntryUseCase'
import { DisbursementSecurityService } from '@/modules/disbursement/services/DisbursementSecurityService'
import { transactionManager } from './transaction.di'

const globalForDisbursementDI = globalThis as unknown as {
  disbursementRepository?: PrismaDisbursementRepository
  checkConvergenceUseCase?: CheckConvergenceUseCase
  createDisbursementOrderUseCase?: CreateDisbursementOrderUseCase
  executeDisbursementPaymentUseCase?: ExecuteDisbursementPaymentUseCase
  transformToTribunalUseCase?: TransformToTribunalUseCase
  approveDisbursementOrderUseCase?: ApproveDisbursementOrderUseCase
  createAnnuityScheduleUseCase?: CreateAnnuityScheduleUseCase
  processMonthlyAnnuitiesUseCase?: ProcessMonthlyAnnuitiesUseCase
  transferAnnuitySuccessorUseCase?: TransferAnnuitySuccessorUseCase
  reconcileDisbursementOrderUseCase?: ReconcileDisbursementOrderUseCase
  reverseLedgerEntryUseCase?: ReverseLedgerEntryUseCase
  disbursementSecurityService?: DisbursementSecurityService
}

export const disbursementRepository =
  globalForDisbursementDI.disbursementRepository ?? new PrismaDisbursementRepository()

export const checkConvergenceUseCase =
  globalForDisbursementDI.checkConvergenceUseCase ??
  new CheckConvergenceUseCase(disbursementRepository)

export const createDisbursementOrderUseCase =
  globalForDisbursementDI.createDisbursementOrderUseCase ??
  new CreateDisbursementOrderUseCase(disbursementRepository, transactionManager)

export const executeDisbursementPaymentUseCase =
  globalForDisbursementDI.executeDisbursementPaymentUseCase ??
  new ExecuteDisbursementPaymentUseCase(disbursementRepository, transactionManager)

export const transformToTribunalUseCase =
  globalForDisbursementDI.transformToTribunalUseCase ??
  new TransformToTribunalUseCase(disbursementRepository)

export const approveDisbursementOrderUseCase =
  globalForDisbursementDI.approveDisbursementOrderUseCase ??
  new ApproveDisbursementOrderUseCase(disbursementRepository)

export const createAnnuityScheduleUseCase =
  globalForDisbursementDI.createAnnuityScheduleUseCase ??
  new CreateAnnuityScheduleUseCase(disbursementRepository)

export const processMonthlyAnnuitiesUseCase =
  globalForDisbursementDI.processMonthlyAnnuitiesUseCase ??
  new ProcessMonthlyAnnuitiesUseCase(disbursementRepository, transactionManager)

export const transferAnnuitySuccessorUseCase =
  globalForDisbursementDI.transferAnnuitySuccessorUseCase ??
  new TransferAnnuitySuccessorUseCase(disbursementRepository)

export const reconcileDisbursementOrderUseCase =
  globalForDisbursementDI.reconcileDisbursementOrderUseCase ??
  new ReconcileDisbursementOrderUseCase(disbursementRepository)

export const reverseLedgerEntryUseCase =
  globalForDisbursementDI.reverseLedgerEntryUseCase ??
  new ReverseLedgerEntryUseCase(disbursementRepository)

export const disbursementSecurityService =
  globalForDisbursementDI.disbursementSecurityService ??
  new DisbursementSecurityService()

if (process.env.NODE_ENV !== 'production') {
  globalForDisbursementDI.disbursementRepository = disbursementRepository
  globalForDisbursementDI.checkConvergenceUseCase = checkConvergenceUseCase
  globalForDisbursementDI.createDisbursementOrderUseCase = createDisbursementOrderUseCase
  globalForDisbursementDI.executeDisbursementPaymentUseCase = executeDisbursementPaymentUseCase
  globalForDisbursementDI.transformToTribunalUseCase = transformToTribunalUseCase
  globalForDisbursementDI.approveDisbursementOrderUseCase = approveDisbursementOrderUseCase
  globalForDisbursementDI.createAnnuityScheduleUseCase = createAnnuityScheduleUseCase
  globalForDisbursementDI.processMonthlyAnnuitiesUseCase = processMonthlyAnnuitiesUseCase
  globalForDisbursementDI.transferAnnuitySuccessorUseCase = transferAnnuitySuccessorUseCase
  globalForDisbursementDI.reconcileDisbursementOrderUseCase = reconcileDisbursementOrderUseCase
  globalForDisbursementDI.reverseLedgerEntryUseCase = reverseLedgerEntryUseCase
  globalForDisbursementDI.disbursementSecurityService = disbursementSecurityService
}
