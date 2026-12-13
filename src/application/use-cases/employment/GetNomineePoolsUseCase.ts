import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import {
  INomineePoolRepository,
  NomineePoolListItem,
} from '@/modules/employment/interfaces/INomineePoolRepository'
import { employmentConfig } from '@/core/config/employment.config'
import { Decimal } from 'decimal.js'
import { normalizePoolApplications } from '@/shared/utils/employment.utils'

export interface GetNomineePoolsQuery {
  proj_cd?: string
  status?: string
  search?: string
}

export class GetNomineePoolsUseCase
  implements IUseCase<GetNomineePoolsQuery | undefined | void, NomineePoolListItem[]>
{
  constructor(private poolRepository: INomineePoolRepository) {}

  async execute(params?: GetNomineePoolsQuery): Promise<Result<NomineePoolListItem[]>> {
    try {
      const pools = await this.poolRepository.findAllPools(params)

      const dtoPromises = pools.map(async (p) => {
        const pooledAcres = new Decimal(p.pooled_acreage?.toString() ?? '0')
        const isThresholdMet =
          Boolean(p.threshold_met) || pooledAcres.gte(employmentConfig.minPoolAcreage)

        const poolApps = normalizePoolApplications(p.application)
        let status: string = employmentConfig.poolStatuses.FORMING
        if (p.status === employmentConfig.poolStatuses.CONSUMED) {
          status = employmentConfig.poolStatuses.CONSUMED
        } else if (poolApps.length > 0) {
          status = employmentConfig.poolStatuses.APPLICATION_SUBMITTED
        } else if (isThresholdMet) {
          status = employmentConfig.poolStatuses.THRESHOLD_MET
        }

        const firstApp = poolApps[0] ?? null
        const appDto = firstApp
          ? {
              application_id: firstApp.application_id,
              application_code: firstApp.application_code,
              state: firstApp.state ?? '',
              job_serial_code: firstApp.job_serial_code ?? null,
            }
          : null

        const activeContribCount = await this.poolRepository.countActiveContributions(p.pool_id)
        const signedFormACount = await this.poolRepository.countSignedFormAContributions(p.pool_id)
        const allFormAUploaded = activeContribCount > 0 && signedFormACount === activeContribCount

        return {
          pool_id: p.pool_id,
          nominee_pan_hash: p.nominee_pan_hash,
          nominee_pan_last4: p.nominee_pan_last4 ?? null,
          nominee_name: p.nominee_name ?? '',
          proj_cd: p.proj_cd ?? '',
          project_name: p.project?.name ?? p.project?.projNm ?? p.proj_cd ?? '',
          pooled_acreage: pooledAcres.toFixed(4),
          threshold_met: isThresholdMet,
          status,
          contribution_count: p._count?.nominee_pool_contribution ?? 0,
          signed_form_a_count: signedFormACount,
          active_contribution_count: activeContribCount,
          all_form_a_uploaded: allFormAUploaded,
          application: appDto,
          entry_ts: typeof p.entry_ts === 'bigint' ? Number(p.entry_ts) : (p.entry_ts ? Number(p.entry_ts) : 0),
        }
      })

      // Resolve async DTOs
      let result = await Promise.all(dtoPromises)

      if (params?.status && params.status !== 'all') {
        const targetStatus = params.status.toUpperCase()
        result = result.filter((r) => r.status.toUpperCase() === targetStatus)
      }

      if (params?.proj_cd) {
        result = result.filter((r) => r.proj_cd === params.proj_cd)
      }

      if (params?.search) {
        const s = params.search.trim().toLowerCase()
        if (s) {
          result = result.filter(
            (r) =>
              r.nominee_name.toLowerCase().includes(s) ||
              r.nominee_pan_hash.toLowerCase().includes(s) ||
              (r.nominee_pan_last4 && r.nominee_pan_last4.toLowerCase().includes(s))
          )
        }
      }

      return Result.ok(result)
    } catch (error: any) {
      return Result.fail(error instanceof Error ? error.message : String(error))
    }
  }
}
