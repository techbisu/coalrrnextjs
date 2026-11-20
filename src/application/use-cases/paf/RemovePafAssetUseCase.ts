/**
 * RemovePafAssetUseCase
 *
 * Pre-lock: hard delete.
 * Post-lock: supersession (audit trail preserved, new row created).
 */
import { nowEpoch } from '@/shared/utils/epoch';
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { RemoveAssetSchema } from '@/shared/schemas/paf.schema'

export interface RemovePafAssetRequest {
  paf_id: string
  asset_id: string
  actor_user_id: string
  reason?: string
}

export class RemovePafAssetUseCase implements IUseCase<RemovePafAssetRequest, void> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: RemovePafAssetRequest): Promise<Result<void>> {
    if (!request.asset_id) return Fail('validation.required')

    const parsed = RemoveAssetSchema.safeParse({ reason: request.reason })
    if (!parsed.success) {
      return Fail(parsed.error.issues[0]?.message ?? 'validation.invalid_input')
    }

    const family = await this.repo.findById(request.paf_id)
    if (!family) return Fail('paf.not_found')

    const asset = family.assets.find((a) => a.asset_id === request.asset_id)
    if (!asset) return Fail('paf.asset_not_found')

    if (asset.freeze_status === 'FLAGGED' && !request.reason) {
      return Fail('paf.flagged_asset_requires_justification')
    }

    if (family.census_state === 'LOCKED') {
      return Fail('paf.locked_no_edit')
    }

    return this.repo.removeAsset(
      request.asset_id,
      false,
      request.actor_user_id,
      nowEpoch(),
      request.reason,
    )
  }
}
