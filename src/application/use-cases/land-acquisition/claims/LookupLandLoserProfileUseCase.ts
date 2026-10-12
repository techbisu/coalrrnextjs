import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { ILandOwnerRepository, LandLoserLookupResult } from '@/modules/land-acquisition/interfaces/ILandOwnerRepository'

export interface LookupLandLoserDTO {
  authType: 'pan' | 'aadhaar' | 'epic'
  identifier: string
}

export class LookupLandLoserProfileUseCase implements IUseCase<LookupLandLoserDTO, LandLoserLookupResult> {
  constructor(private landOwnerRepo: ILandOwnerRepository) {}

  async execute(req: LookupLandLoserDTO): Promise<Result<LandLoserLookupResult>> {
    try {
      if (!req.identifier) {
        return Fail('Identifier is required')
      }

      const result = await this.landOwnerRepo.lookupProfileByIdentifier(req.authType, req.identifier)
      return Ok(result)
    } catch (error: any) {
      console.error('[LookupLandLoserProfileUseCase] Failed:', error)
      return Fail(error.message || 'Failed to lookup Land Loser profile')
    }
  }
}

