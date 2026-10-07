import { PrismaEmploymentRepository } from '@/infrastructure/persistence/repositories/PrismaEmploymentRepository'
import { ApplyEmploymentUseCase } from '@/application/use-cases/employment/ApplyEmploymentUseCase'

const globalForEmploymentDI = globalThis as unknown as {
  employmentRepository: PrismaEmploymentRepository | undefined
  applyEmploymentUseCase: ApplyEmploymentUseCase | undefined
}

export const employmentRepository =
  globalForEmploymentDI.employmentRepository ?? new PrismaEmploymentRepository()

export const applyEmploymentUseCase =
  globalForEmploymentDI.applyEmploymentUseCase ?? new ApplyEmploymentUseCase(employmentRepository)

if (process.env.NODE_ENV !== 'production') {
  globalForEmploymentDI.employmentRepository = employmentRepository
  globalForEmploymentDI.applyEmploymentUseCase = applyEmploymentUseCase
}
