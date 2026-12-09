/**
 * Disbursement Module Dependency Injection.
 *
 * Configures and registers repositories and use cases for the Disbursement & Permanent Ledger Module.
 * Follows Clean Architecture and architecture.md conventions.
 */

import { PrismaDisbursementRepository } from '@/infrastructure/persistence/repositories/PrismaDisbursementRepository'
import { PrismaConvergenceRepository } from '@/infrastructure/persistence/repositories/PrismaConvergenceRepository'
import { ConvergenceService } from '@/modules/disbursement/services/ConvergenceService'
import { FormDLedgerService } from '@/modules/disbursement/services/FormDLedgerService'
import { CheckConvergenceUseCase } from '@/application/use-cases/disbursement/CheckConvergenceUseCase'
import { VerifyDisbursementConvergenceUseCase } from '@/application/use-cases/disbursement/VerifyDisbursementConvergenceUseCase'
import { DisbursementConvergenceGuard } from '@/core/workflow/guards/DisbursementConvergenceGuard'
import { CreateDisbursementOrderUseCase } from '@/application/use-cases/disbursement/CreateDisbursementOrderUseCase'
import { CreateDisbursementBatchUseCase } from '@/application/use-cases/disbursement/CreateDisbursementBatchUseCase'
import { ReleaseDisbursementBatchUseCase } from '@/application/use-cases/disbursement/ReleaseDisbursementBatchUseCase'
import { SettleDisbursementBatchUseCase } from '@/application/use-cases/disbursement/SettleDisbursementBatchUseCase'
import { TransformToTribunalUseCase } from '@/application/use-cases/disbursement/TransformToTribunalUseCase'
import { ApproveDisbursementOrderUseCase } from '@/application/use-cases/disbursement/ApproveDisbursementOrderUseCase'
import { CreateAnnuityScheduleUseCase } from '@/application/use-cases/disbursement/CreateAnnuityScheduleUseCase'
import { ProcessMonthlyAnnuitiesUseCase } from '@/application/use-cases/disbursement/ProcessMonthlyAnnuitiesUseCase'
import { TransferAnnuitySuccessorUseCase } from '@/application/use-cases/disbursement/TransferAnnuitySuccessorUseCase'
import { ReconcileDisbursementOrderUseCase } from '@/application/use-cases/disbursement/ReconcileDisbursementOrderUseCase'
import { ReverseLedgerEntryUseCase } from '@/application/use-cases/disbursement/ReverseLedgerEntryUseCase'
import {
  DisbursementSecurityService,
  disbursementSecurityService,
} from '@/modules/disbursement/services/DisbursementSecurityService'
import {
  ClaimDisputeDetectionService,
  claimDisputeDetectionService,
} from '@/modules/disbursement/services/ClaimDisputeDetectionService'
import { transactionManager } from './transaction.di'

export { disbursementSecurityService, claimDisputeDetectionService }

const globalForDisbursementDI = globalThis as unknown as {
  disbursementRepository?: PrismaDisbursementRepository
  convergenceRepository?: PrismaConvergenceRepository
  convergenceService?: ConvergenceService
  formDLedgerService?: FormDLedgerService
  checkConvergenceUseCase?: CheckConvergenceUseCase
  verifyDisbursementConvergenceUseCase?: VerifyDisbursementConvergenceUseCase
  disbursementConvergenceGuard?: DisbursementConvergenceGuard
  createDisbursementOrderUseCase?: CreateDisbursementOrderUseCase
  createDisbursementBatchUseCase?: CreateDisbursementBatchUseCase
  releaseDisbursementBatchUseCase?: ReleaseDisbursementBatchUseCase
  settleDisbursementBatchUseCase?: SettleDisbursementBatchUseCase
  transformToTribunalUseCase?: TransformToTribunalUseCase
  approveDisbursementOrderUseCase?: ApproveDisbursementOrderUseCase
  createAnnuityScheduleUseCase?: CreateAnnuityScheduleUseCase
  processMonthlyAnnuitiesUseCase?: ProcessMonthlyAnnuitiesUseCase
  transferAnnuitySuccessorUseCase?: TransferAnnuitySuccessorUseCase
  reconcileDisbursementOrderUseCase?: ReconcileDisbursementOrderUseCase
  reverseLedgerEntryUseCase?: ReverseLedgerEntryUseCase
}

export const disbursementRepository =
  globalForDisbursementDI.disbursementRepository ?? new PrismaDisbursementRepository()

export const convergenceRepository =
  globalForDisbursementDI.convergenceRepository ?? new PrismaConvergenceRepository()

export const convergenceService =
  globalForDisbursementDI.convergenceService ??
  new ConvergenceService(convergenceRepository)

export const formDLedgerService =
  globalForDisbursementDI.formDLedgerService ??
  new FormDLedgerService(disbursementRepository)

export const checkConvergenceUseCase =
  globalForDisbursementDI.checkConvergenceUseCase ??
  new CheckConvergenceUseCase(disbursementRepository)

export const verifyDisbursementConvergenceUseCase =
  globalForDisbursementDI.verifyDisbursementConvergenceUseCase ??
  new VerifyDisbursementConvergenceUseCase(disbursementRepository)

export const disbursementConvergenceGuard =
  globalForDisbursementDI.disbursementConvergenceGuard ??
  new DisbursementConvergenceGuard(disbursementRepository)

export const createDisbursementOrderUseCase =
  globalForDisbursementDI.createDisbursementOrderUseCase ??
  new CreateDisbursementOrderUseCase(disbursementRepository, transactionManager)

export const createDisbursementBatchUseCase =
  globalForDisbursementDI.createDisbursementBatchUseCase ?? 
  new CreateDisbursementBatchUseCase(
    disbursementRepository,
    transactionManager,
    convergenceService
  )

export const releaseDisbursementBatchUseCase =
  globalForDisbursementDI.releaseDisbursementBatchUseCase ??
  new ReleaseDisbursementBatchUseCase(
    disbursementRepository,
    formDLedgerService,
    transactionManager,
    disbursementSecurityService
  )

export const settleDisbursementBatchUseCase =
  globalForDisbursementDI.settleDisbursementBatchUseCase ??
  new SettleDisbursementBatchUseCase(
    disbursementRepository,
    formDLedgerService,
    transactionManager
  )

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

if (process.env.NODE_ENV !== 'production') {
  globalForDisbursementDI.disbursementRepository = disbursementRepository
  globalForDisbursementDI.convergenceRepository = convergenceRepository
  globalForDisbursementDI.convergenceService = convergenceService
  globalForDisbursementDI.formDLedgerService = formDLedgerService
  globalForDisbursementDI.checkConvergenceUseCase = checkConvergenceUseCase
  globalForDisbursementDI.verifyDisbursementConvergenceUseCase = verifyDisbursementConvergenceUseCase
  globalForDisbursementDI.disbursementConvergenceGuard = disbursementConvergenceGuard
  globalForDisbursementDI.createDisbursementOrderUseCase = createDisbursementOrderUseCase
  globalForDisbursementDI.createDisbursementBatchUseCase = createDisbursementBatchUseCase
  globalForDisbursementDI.releaseDisbursementBatchUseCase = releaseDisbursementBatchUseCase
  globalForDisbursementDI.settleDisbursementBatchUseCase = settleDisbursementBatchUseCase
  globalForDisbursementDI.transformToTribunalUseCase = transformToTribunalUseCase
  globalForDisbursementDI.approveDisbursementOrderUseCase = approveDisbursementOrderUseCase
  globalForDisbursementDI.createAnnuityScheduleUseCase = createAnnuityScheduleUseCase
  globalForDisbursementDI.processMonthlyAnnuitiesUseCase = processMonthlyAnnuitiesUseCase
  globalForDisbursementDI.transferAnnuitySuccessorUseCase = transferAnnuitySuccessorUseCase
  globalForDisbursementDI.reconcileDisbursementOrderUseCase = reconcileDisbursementOrderUseCase
  globalForDisbursementDI.reverseLedgerEntryUseCase = reverseLedgerEntryUseCase
}
