import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository'
import { Decimal } from 'decimal.js'

export interface NominateEmploymentRequest {
  nominee_aadhaar_hash?: string
  nominee_pan_hash?: string
  nominee_name?: string
  relationship?: string
  claimId?: string
  share_acres?: string | number
  share_reg_id?: string
  proj_cd?: string
  project_id?: string
  actor_id?: string
}

export class NominateEmploymentUseCase implements IUseCase<NominateEmploymentRequest, any, string> {
  constructor(private readonly nomineePoolRepo: INomineePoolRepository) {}

  async execute(request: NominateEmploymentRequest): Promise<Result<any, string>> {
    const nomineeHash = request.nominee_pan_hash || request.nominee_aadhaar_hash
    if (!nomineeHash || !request.nominee_name || !request.claimId || !request.share_acres) {
      return Result.fail('nominee_aadhaar_hash (or nominee_pan_hash), nominee_name, claimId, share_acres required')
    }

    const shareAcres = new Decimal(request.share_acres.toString())
    if (shareAcres.lte(0)) {
      return Result.fail('Share acres must be greater than 0')
    }

    try {
      const pool = await this.nomineePoolRepo.nominateClaim({
        nomineeHash,
        nomineeName: request.nominee_name,
        relationship: request.relationship,
        claimId: request.claimId,
        shareAcres,
        shareRegId: request.share_reg_id,
        projCd: request.proj_cd || request.project_id,
        actorId: request.actor_id || 'system',
      })

      return Result.ok(pool)
    } catch (e: any) {
      return Result.fail(e.message || String(e))
    }
  }
}
