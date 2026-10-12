import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { ILandOwnerRepository, SyncClaimantResult } from '@/modules/land-acquisition/interfaces/ILandOwnerRepository'

export interface SyncVerifiedLandOwnerDTO {
  claimId: string
  actor: string
}

export type SyncVerifiedLandOwnerResult = SyncClaimantResult

export class SyncVerifiedLandOwnerUseCase implements IUseCase<SyncVerifiedLandOwnerDTO, SyncVerifiedLandOwnerResult> {
  constructor(private landOwnerRepo: ILandOwnerRepository) {}

  async execute(req: SyncVerifiedLandOwnerDTO): Promise<Result<SyncVerifiedLandOwnerResult>> {
    try {
      const { claimId, actor } = req
      if (!claimId) return Fail('Claim ID is required')
      if (!actor) return Fail('Actor identifier is required')

      const result = await this.landOwnerRepo.syncVerifiedClaimant({ claimId, actor })
      return Ok(result)
    } catch (err: any) {
      console.error('[SyncVerifiedLandOwnerUseCase] Failed:', err)
      return Fail(err.message || 'Failed to sync verified landowner')
    }
  }
}

