import { Result } from '@/core/result/Result'
import {
  IGrievanceRepository,
  GrievanceEntity,
} from '@/modules/citizen/interfaces/IGrievanceRepository'

export class GetCitizenGrievancesUseCase {
  constructor(private grievanceRepo: IGrievanceRepository) {}

  async execute(citizenId: string): Promise<Result<GrievanceEntity[], string>> {
    try {
      if (!citizenId) {
        return Result.fail('Citizen identity required')
      }
      const grievances = await this.grievanceRepo.findByCitizenId(citizenId)
      return Result.ok(grievances)
    } catch (err: any) {
      return Result.fail(err.message || 'Failed to retrieve grievances')
    }
  }
}
