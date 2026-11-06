import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import {
  INomineePoolRepository,
  NomineePoolListItem,
} from '@/modules/employment/interfaces/INomineePoolRepository'
import { employmentConfig } from '@/core/config/employment.config'
import { Decimal } from 'decimal.js'

export class GetNomineePoolsUseCase implements IUseCase<void, NomineePoolListItem[]> {
  constructor(private poolRepository: INomineePoolRepository) {}

  async execute(): Promise<Result<NomineePoolListItem[]>> {
    try {
      const pools = await this.poolRepository.findAllPools()

      const result: NomineePoolListItem[] = pools.map((p) => {
        const pooledAcres = new Decimal(p.pooled_acreage?.toString() ?? '0')
        const isThresholdMet =
          Boolean(p.threshold_met) || pooledAcres.gte(employmentConfig.minPoolAcreage)

        let status: string = employmentConfig.poolStatuses.FORMING
        if (p.application && p.application.length > 0) {
          status = employmentConfig.poolStatuses.APPLICATION_SUBMITTED
        } else if (isThresholdMet) {
          status = employmentConfig.poolStatuses.THRESHOLD_MET
        } else if (p.status === employmentConfig.poolStatuses.CONSUMED) {
          status = employmentConfig.poolStatuses.CONSUMED
        }

        const firstApp =
          p.application && p.application.length > 0 ? p.application[0] : null
        const appDto = firstApp
          ? {
              application_id: firstApp.application_id,
              application_code: firstApp.application_code,
              state: firstApp.state ?? '',
              job_serial_code: firstApp.job_serial_code ?? null,
            }
          : null

        return {
          pool_id: p.pool_id,
          nominee_pan_hash: p.nominee_pan_hash,
          nominee_pan_last4: p.nominee_pan_last4 ?? null,
          nominee_name: p.nominee_name ?? '',
          proj_cd: p.proj_cd ?? '',
          project_name: p.project?.projNm ?? '',
          pooled_acreage: pooledAcres.toFixed(4),
          threshold_met: isThresholdMet,
          status,
          contribution_count: p._count?.nominee_pool_contribution ?? 0,
          application: appDto,
          entry_ts: p.entry_ts ? Number(p.entry_ts) : 0,
        }
      })

      return Result.ok(result)
    } catch (error: any) {
      return Result.fail(error instanceof Error ? error.message : String(error))
    }
  }
}
