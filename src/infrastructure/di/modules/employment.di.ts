import { PrismaEmploymentRepository } from '@/infrastructure/persistence/repositories/PrismaEmploymentRepository'
import { ApplyEmploymentUseCase } from '@/application/use-cases/employment/ApplyEmploymentUseCase'
import { PublishEmploymentApplicationUseCase } from '@/application/use-cases/employment/PublishEmploymentApplicationUseCase'

const globalForEmploymentDI = globalThis as unknown as {
  employmentRepository: PrismaEmploymentRepository | undefined
  applyEmploymentUseCase: ApplyEmploymentUseCase | undefined
  publishEmploymentApplicationUseCase: PublishEmploymentApplicationUseCase | undefined
}

export const employmentRepository =
  globalForEmploymentDI.employmentRepository ?? new PrismaEmploymentRepository()

export const applyEmploymentUseCase =
  globalForEmploymentDI.applyEmploymentUseCase ?? new ApplyEmploymentUseCase(employmentRepository)

export const publishEmploymentApplicationUseCase =
  globalForEmploymentDI.publishEmploymentApplicationUseCase ?? new PublishEmploymentApplicationUseCase()

if (process.env.NODE_ENV !== 'production') {
  globalForEmploymentDI.employmentRepository = employmentRepository
  globalForEmploymentDI.applyEmploymentUseCase = applyEmploymentUseCase
  globalForEmploymentDI.publishEmploymentApplicationUseCase = publishEmploymentApplicationUseCase
}
