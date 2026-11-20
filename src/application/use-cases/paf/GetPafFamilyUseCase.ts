/**
 * GetPafFamilyUseCase
 *
 * Returns full family detail. PAN hash is NEVER included in the response.
 * Computes `is_displaced` for R&R benefit readiness and colony plot eligibility (BR-46).
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository, PafFamilyDetail } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { RnrEntitlementCalculationService } from '@/domain/services/rnr/RnrEntitlementCalculationService'

export interface GetPafFamilyRequest {
  paf_id: string
}

/** Safe DTO — no pan_hash, no aadhaar_hash */
export type PafFamilyDto = Omit<PafFamilyDetail, 'pan_hash' | 'aadhaar_hash'> & {
  is_displaced?: boolean
}

export class GetPafFamilyUseCase implements IUseCase<GetPafFamilyRequest, PafFamilyDto> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: GetPafFamilyRequest): Promise<Result<PafFamilyDto>> {
    if (!request.paf_id) return Fail('validation.required')

    const detail = await this.repo.findById(request.paf_id)
    if (!detail) return Fail('paf.not_found')

    // Compute statutory displacement status (BR-46) based on residential structure/homestead loss
    const isDisplaced = RnrEntitlementCalculationService.isDisplaced({
      paf_id: detail.paf_id,
      paf_assets: detail.assets as any,
    })

    // Strip PII hashes — never send to API response
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { pan_hash, aadhaar_hash, ...safeDetail } = detail

    return Ok({
      ...safeDetail,
      is_displaced: isDisplaced,
    })
  }
}
