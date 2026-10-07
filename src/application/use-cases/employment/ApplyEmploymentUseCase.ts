import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IEmploymentRepository, ApplicationDTO } from '@/modules/employment/interfaces/IEmploymentRepository'

export interface ApplyEmploymentRequest {
  pool_id: string
  actor_id: string
}

export class ApplyEmploymentUseCase implements IUseCase<ApplyEmploymentRequest, ApplicationDTO, string> {
  constructor(private readonly employmentRepo: IEmploymentRepository) {}

  async execute(request: ApplyEmploymentRequest): Promise<Result<ApplicationDTO, string>> {
    const { pool_id, actor_id } = request
    if (!pool_id) {
      return Result.fail('pool_id is required')
    }

    try {
      const application = await this.employmentRepo.createApplicationForPool(pool_id, actor_id)
      return Result.ok(application)
    } catch (e: any) {
      return Result.fail(e.message || String(e))
    }
  }
}
