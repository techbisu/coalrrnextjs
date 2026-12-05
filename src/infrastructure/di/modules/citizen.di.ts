import { PrismaGrievanceRepository } from '@/infrastructure/repositories/citizen/PrismaGrievanceRepository'
import { SubmitGrievanceUseCase } from '@/application/use-cases/citizen/grievance/SubmitGrievanceUseCase'
import { GetCitizenGrievancesUseCase } from '@/application/use-cases/citizen/grievance/GetCitizenGrievancesUseCase'
import { WithdrawGrievanceUseCase } from '@/application/use-cases/citizen/grievance/WithdrawGrievanceUseCase'
import { CitizenCapabilitiesService } from '@/application/services/citizen/CitizenCapabilitiesService'
import { citizenRepository } from './auth.di'
import { claimRepository, shareRegisterRepository } from './land.di'
import { pafFamilyRepository, pafRepository } from './paf.di'

export const grievanceRepository = new PrismaGrievanceRepository()
export const submitGrievanceUseCase = new SubmitGrievanceUseCase(grievanceRepository)
export const getCitizenGrievancesUseCase = new GetCitizenGrievancesUseCase(grievanceRepository)
export const withdrawGrievanceUseCase = new WithdrawGrievanceUseCase(grievanceRepository)

export const citizenCapabilitiesService = new CitizenCapabilitiesService(
  citizenRepository,
  claimRepository,
  shareRegisterRepository,
  pafFamilyRepository || pafRepository
)
