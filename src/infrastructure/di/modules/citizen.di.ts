import { PrismaGrievanceRepository } from '@/infrastructure/repositories/citizen/PrismaGrievanceRepository'
import { SubmitGrievanceUseCase } from '@/application/use-cases/citizen/grievance/SubmitGrievanceUseCase'
import { GetCitizenGrievancesUseCase } from '@/application/use-cases/citizen/grievance/GetCitizenGrievancesUseCase'
import { WithdrawGrievanceUseCase } from '@/application/use-cases/citizen/grievance/WithdrawGrievanceUseCase'

export const grievanceRepository = new PrismaGrievanceRepository()
export const submitGrievanceUseCase = new SubmitGrievanceUseCase(grievanceRepository)
export const getCitizenGrievancesUseCase = new GetCitizenGrievancesUseCase(grievanceRepository)
export const withdrawGrievanceUseCase = new WithdrawGrievanceUseCase(grievanceRepository)
