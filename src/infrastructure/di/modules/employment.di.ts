import { PrismaEmploymentRepository } from '@/infrastructure/persistence/repositories/PrismaEmploymentRepository'
import { ApplyEmploymentUseCase } from '@/application/use-cases/employment/ApplyEmploymentUseCase'
import { PublishEmploymentApplicationUseCase } from '@/application/use-cases/employment/PublishEmploymentApplicationUseCase'
import { AttachSignedFormAUseCase } from '@/application/use-cases/employment/AttachSignedFormAUseCase'
import { nomineePoolRepository } from './core.di'
import { transactionManager } from './transaction.di'
import { workflowSpineEngine } from './workflow.di'

// Note: Do not cache stateless repository/use-case instances in globalThis across Next.js dev HMR.
// Only `db` (src/lib/db.ts) is cached in globalThis; caching use-cases pins stale class prototypes
// and constructor wiring (such as an old broken txManager) across HMR reloads until server restart.
export const employmentRepository = new PrismaEmploymentRepository()

export const applyEmploymentUseCase = new ApplyEmploymentUseCase(
  employmentRepository,
  transactionManager,
  workflowSpineEngine
)

export const publishEmploymentApplicationUseCase = new PublishEmploymentApplicationUseCase()

export const attachSignedFormAUseCase = new AttachSignedFormAUseCase(
  nomineePoolRepository,
  employmentRepository,
  transactionManager
)
