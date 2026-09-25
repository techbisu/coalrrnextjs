import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IPlotRepository } from '@/domain/entities/plot/IPlotRepository'

import { UserScopeService, EffectiveScope } from '@/core/authorization/services/UserScopeService'

export interface GetPlotsDTO {
  userId?: string
  scope?: EffectiveScope | any
  state_lgd?: string
  district_lgd?: string
  block_lgd?: string
  mouza_lgd?: string
  search?: string
  limit?: number
}

export class GetPlotsUseCase implements IUseCase<GetPlotsDTO, any[]> {
  constructor(private plotRepository: IPlotRepository) {}

  async execute(dto?: GetPlotsDTO): Promise<Result<any[]>> {
    try {
      const plots = await this.plotRepository.findAllPlots(dto)
      return Result.ok(plots)
    } catch (error: any) {
      return Result.fail(error.message || String(error))
    }
  }
}
