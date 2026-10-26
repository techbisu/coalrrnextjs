import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { Decimal } from 'decimal.js'
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository'
import { employmentConfig } from '@/core/config/employment.config'

export interface VerifyNomineePoolRequest {
  pool_id: string
  remarks?: string
  actor_id: string
}

export class VerifyNomineePoolUseCase implements IUseCase<VerifyNomineePoolRequest, any> {
  constructor(private readonly poolRepository: INomineePoolRepository) {}

  async execute(request: VerifyNomineePoolRequest): Promise<Result<any>> {
    try {
      const pool = await this.poolRepository.findPoolById(request.pool_id)
      if (!pool) {
        return Result.fail('employment.pool_not_found')
      }

      const pooledAcres = new Decimal(pool.pooled_acreage.toString())
      const minThreshold = new Decimal(employmentConfig.minPoolAcreage.toFixed(4))

      if (pooledAcres.lt(minThreshold)) {
        return Result.fail('employment.insufficient_pooled_acreage')
      }

      const contributions = pool.nominee_pool_contribution || []
      const activeContributions = contributions.filter(
        (c: any) => c.status === employmentConfig.contributionStatuses.ACTIVE
      )

      const activeTotal = activeContributions.reduce(
        (acc: Decimal, c: any) => acc.add(new Decimal(c.share_acres.toString())),
        new Decimal(0)
      )

      if (activeTotal.lt(minThreshold)) {
        return Result.fail('employment.insufficient_pooled_acreage')
      }

      const verified = await this.poolRepository.verifyPool(
        request.pool_id,
        request.actor_id,
        request.remarks
      )

      return Result.ok(verified)
    } catch (error: any) {
      return Result.fail(error.message || 'employment.failed_to_verify_pool')
    }
  }
}
