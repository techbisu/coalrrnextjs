/**
 * src/infrastructure/di/modules/employment.di.ts
 *
 * Employment module DI bindings — exports all employment/nomination use cases
 * wired via Clean Architecture constructors (Plan 16.05 + 16.06).
 *
 * Zero route-level `new UseCase()` instantiation remains — all routes resolve
 * from `Container` or this module's named exports.
 */

import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import { PrismaEmploymentRepository } from '@/infrastructure/persistence/repositories/PrismaEmploymentRepository'
import { PrismaNomineePoolRepository } from '@/infrastructure/persistence/repositories/PrismaNomineePoolRepository'
import { ApplyEmploymentUseCase } from '@/application/use-cases/employment/ApplyEmploymentUseCase'
import { PublishEmploymentApplicationUseCase } from '@/application/use-cases/employment/PublishEmploymentApplicationUseCase'
import { AppointNomineeUseCase } from '@/application/use-cases/employment/AppointNomineeUseCase'
import { AdvanceEmploymentWorkflowUseCase } from '@/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase'
import { AttachSignedFormAUseCase } from '@/application/use-cases/employment/AttachSignedFormAUseCase'
import { RevokeContributionUseCase } from '@/application/use-cases/employment/RevokeContributionUseCase'
import { CheckApplicationGatesUseCase } from '@/application/use-cases/employment/CheckApplicationGatesUseCase'
import { EmploymentLedgerTemporalService } from '@/modules/employment/services/EmploymentLedgerTemporalService'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS } from '@/core/workflow/spine/registry'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'
import { ITransactionManager } from '@/core/database/ITransactionManager'

const globalForEmploymentDI = globalThis as unknown as {
  employmentRepository: PrismaEmploymentRepository | undefined
  nomineePoolRepository: PrismaNomineePoolRepository | undefined
  applyEmploymentUseCase: ApplyEmploymentUseCase | undefined
  publishEmploymentApplicationUseCase: PublishEmploymentApplicationUseCase | undefined
  appointNomineeUseCase: AppointNomineeUseCase | undefined
  advanceEmploymentWorkflowUseCase: AdvanceEmploymentWorkflowUseCase | undefined
  attachSignedFormAUseCase: AttachSignedFormAUseCase | undefined
  revokeContributionUseCase: RevokeContributionUseCase | undefined
  checkApplicationGatesUseCase: CheckApplicationGatesUseCase | undefined
  employmentLedgerTemporalService: EmploymentLedgerTemporalService | undefined
  spine: WorkflowSpineEngine | undefined
  txManager: ITransactionManager | undefined
}

// ── Repositories ──
export const employmentRepository =
  globalForEmploymentDI.employmentRepository ?? new PrismaEmploymentRepository()

const nomineePoolRepository =
  globalForEmploymentDI.nomineePoolRepository ?? new PrismaNomineePoolRepository()

// ── Transaction Manager ──
const transactionManager =
  globalForEmploymentDI.txManager ?? new PrismaTransactionManager()

// ── Workflow Spine ──
export const spine =
  globalForEmploymentDI.spine ??
  new WorkflowSpineEngine({
    prisma: undefined,
    flows: FLOWS as any,
  })

// ── Use Cases ──
export const applyEmploymentUseCase =
  globalForEmploymentDI.applyEmploymentUseCase ??
  new ApplyEmploymentUseCase(employmentRepository, transactionManager, spine)

export const publishEmploymentApplicationUseCase =
  globalForEmploymentDI.publishEmploymentApplicationUseCase ??
  new PublishEmploymentApplicationUseCase({
    advanceWorkflowUseCase: undefined,
    txManager: transactionManager,
  })

export const appointNomineeUseCase =
  globalForEmploymentDI.appointNomineeUseCase ??
  new AppointNomineeUseCase(transactionManager, spine, employmentRepository, jobDispatcher)

export const advanceEmploymentWorkflowUseCase =
  globalForEmploymentDI.advanceEmploymentWorkflowUseCase ??
  new AdvanceEmploymentWorkflowUseCase({
    engine: spine,
    employmentRepository,
    txManager: transactionManager,
  })

export const attachSignedFormAUseCase =
  globalForEmploymentDI.attachSignedFormAUseCase ??
  new AttachSignedFormAUseCase(nomineePoolRepository, employmentRepository, transactionManager)

const revokeContributionUseCase =
  globalForEmploymentDI.revokeContributionUseCase ??
  new RevokeContributionUseCase(nomineePoolRepository, transactionManager)

export const checkApplicationGatesUseCase =
  globalForEmploymentDI.checkApplicationGatesUseCase ??
  new CheckApplicationGatesUseCase(employmentRepository)

export const employmentLedgerTemporalService =
  globalForEmploymentDI.employmentLedgerTemporalService ??
  new EmploymentLedgerTemporalService()

if (process.env.NODE_ENV !== 'production') {
  globalForEmploymentDI.employmentRepository = employmentRepository
  globalForEmploymentDI.nomineePoolRepository = nomineePoolRepository
  globalForEmploymentDI.applyEmploymentUseCase = applyEmploymentUseCase
  globalForEmploymentDI.publishEmploymentApplicationUseCase = publishEmploymentApplicationUseCase
  globalForEmploymentDI.appointNomineeUseCase = appointNomineeUseCase
  globalForEmploymentDI.advanceEmploymentWorkflowUseCase = advanceEmploymentWorkflowUseCase
  globalForEmploymentDI.attachSignedFormAUseCase = attachSignedFormAUseCase
  globalForEmploymentDI.revokeContributionUseCase = revokeContributionUseCase
  globalForEmploymentDI.checkApplicationGatesUseCase = checkApplicationGatesUseCase
  globalForEmploymentDI.employmentLedgerTemporalService = employmentLedgerTemporalService
  globalForEmploymentDI.spine = spine
  globalForEmploymentDI.txManager = transactionManager
}
