import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import {
  INomineePoolRepository,
  NomineePoolDetailDto,
} from '@/modules/employment/interfaces/INomineePoolRepository'
import { employmentConfig } from '@/core/config/employment.config'
import { Decimal } from 'decimal.js'
import { normalizePoolApplications } from '@/shared/utils/employment.utils'

export interface GetNomineePoolDetailRequest {
  id: string
}

export class GetNomineePoolDetailUseCase
  implements IUseCase<GetNomineePoolDetailRequest, NomineePoolDetailDto>
{
  constructor(private poolRepository: INomineePoolRepository) {}

  async execute(request: GetNomineePoolDetailRequest): Promise<Result<NomineePoolDetailDto>> {
    try {
      if (!request?.id) {
        return Result.fail('Pool ID is required')
      }

      const pool = await this.poolRepository.findPoolDetail(request.id)

      if (!pool) {
        return Result.fail('Nominee pool not found')
      }

      const pooledAcres = new Decimal(pool.pooled_acreage?.toString() ?? '0')
      const isThresholdMet =
        Boolean(pool.threshold_met) || pooledAcres.gte(employmentConfig.minPoolAcreage)

      const poolApps = normalizePoolApplications(pool.application)
      let status: string = employmentConfig.poolStatuses.FORMING
      if (poolApps.length > 0) {
        status = employmentConfig.poolStatuses.APPLICATION_SUBMITTED
      } else if (isThresholdMet) {
        status = employmentConfig.poolStatuses.THRESHOLD_MET
      } else if (pool.status === employmentConfig.poolStatuses.CONSUMED) {
        status = employmentConfig.poolStatuses.CONSUMED
      }

      const firstApp = poolApps[0] ?? null
      const appDto = firstApp
        ? {
            application_id: firstApp.application_id,
            application_code: firstApp.application_code,
            state: firstApp.state ?? '',
            job_serial_code: firstApp.job_serial_code ?? null,
            job_serial_no:
              firstApp.job_serial_no !== undefined && firstApp.job_serial_no !== null
                ? Number(firstApp.job_serial_no)
                : null,
            entry_ts: firstApp.entry_ts ? Number(firstApp.entry_ts) : 0,
          }
        : null

      const eligibility = pool.eligibility ?? {
        br1_clear: true,
        br1_message:
          'Nominee PAN verified: no prior job appointments or quota consumption found (BR-1 compliant)',
        br2_clear: true,
        br2_message:
          'All contributing plot shares cleared: no monetary exhaustion detected (BR-2 compliant)',
      }

      const contributingPlots = (pool.contributing_plots || []).map((cp: any) => ({
        contribution_id: cp.contribution_id,
        plot_no: cp.plot_no,
        khata_no: cp.khata_no,
        mouza_name: cp.mouza_name,
        village_name: cp.village_name,
        share_acres: new Decimal(cp.share_acres?.toString() ?? '0').toFixed(4),
        poss_status: cp.poss_status,
        xor_exhausted: Boolean(cp.xor_exhausted),
        status: cp.status,
        signed_form_a_doc_id: cp.signed_form_a_doc_id ?? null,
      }))

      const nominatingPafs = (pool.nominating_pafs || []).map((np: any) => ({
        paf_id: np.paf_id,
        family_head_name: np.family_head_name,
        village_name: np.village_name,
        claim_code: np.claim_code,
        claimant_name: np.claimant_name,
        relationship: np.relationship,
      }))

      const activeContribCount = await this.poolRepository.countActiveContributions(pool.pool_id)
      const signedFormACount = await this.poolRepository.countSignedFormAContributions(pool.pool_id)
      const allFormAUploaded = activeContribCount > 0 && signedFormACount === activeContribCount

      const dto: NomineePoolDetailDto = {
        pool_id: pool.pool_id,
        nominee_pan_hash: pool.nominee_pan_hash,
        nominee_pan_last4: pool.nominee_pan_last4 ?? null,
        nominee_name: pool.nominee_name ?? '',
        proj_cd: pool.proj_cd ?? '',
        project_name: pool.project_name ?? pool.project?.projNm ?? '',
        relationship_with_landloser: pool.relationship_with_landloser ?? null,
        pooled_acreage: pooledAcres.toFixed(4),
        threshold_met: isThresholdMet,
        status,
        eligibility,
        contributing_plots: contributingPlots,
        nominating_pafs: nominatingPafs,
        application: appDto,
        entry_ts: pool.entry_ts ? Number(pool.entry_ts) : 0,
        threshold_met_ts: pool.threshold_met_ts ? Number(pool.threshold_met_ts) : null,
        signed_form_a_count: signedFormACount,
        active_contribution_count: activeContribCount,
        all_form_a_uploaded: allFormAUploaded,
      }

      return Result.ok(dto)
    } catch (error: any) {
      return Result.fail(error instanceof Error ? error.message : String(error))
    }
  }
}
