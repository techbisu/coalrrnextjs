import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result } from '@/core/result/Result';
import { INomineePoolRepository, PoolDashboardDto } from '@/modules/employment/interfaces/INomineePoolRepository';

export interface GetPoolDashboardRequest {
  poolId?: string;
  nomineePan?: string;
}

export class GetPoolDashboardUseCase implements IUseCase<GetPoolDashboardRequest, PoolDashboardDto> {
  constructor(private readonly poolRepository: INomineePoolRepository) {}

  async execute(request: GetPoolDashboardRequest): Promise<Result<PoolDashboardDto>> {
    let poolId = request.poolId;

    if (!poolId && request.nomineePan) {
      const pool = await this.poolRepository.findByNomineePan(request.nomineePan);
      if (pool) {
        poolId = pool.id;
      }
    }

    if (!poolId) {
      return Result.fail('validation.pool_not_found');
    }

    const dashboard = await this.poolRepository.getPoolDashboard(poolId);
    if (!dashboard) {
      return Result.fail('validation.pool_not_found');
    }

    return Result.ok(dashboard);
  }
}
