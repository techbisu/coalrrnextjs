/**
 * AddPafAssetUseCase
 */
import { nowEpoch } from '@/shared/utils/epoch';
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository, PafAssetRow } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { AddAssetSchema, type PafAssetInput } from '@/shared/schemas/paf.schema'
import { AssetQuantity } from '@/domain/value-objects/AssetQuantity'
import { AssetId } from '@/domain/value-objects/PafId'

export type AddPafAssetRequest = PafAssetInput & {
  paf_id: string
  actor_user_id: string
}

export class AddPafAssetUseCase implements IUseCase<AddPafAssetRequest, PafAssetRow> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: AddPafAssetRequest): Promise<Result<PafAssetRow>> {
    const parsed = AddAssetSchema.safeParse(request)
    if (!parsed.success) {
      return Fail(parsed.error.issues[0]?.message ?? 'validation.invalid_input')
    }

    const data = parsed.data as PafAssetInput

    // Validate quantity/unit combination
    const qtyResult = AssetQuantity.create(data.quantity, data.unit, data.asset_class)
    if (qtyResult.isFailure) return Fail(qtyResult.error)

    // Check family is not locked
    const family = await this.repo.findById(request.paf_id)
    if (!family) return Fail('paf.not_found')
    if (family.census_state === 'LOCKED') return Fail('paf.locked_no_edit')

    // Count existing active assets to generate seq
    const currentCount = family.assets.length
    const assetId = AssetId.fromParts(request.paf_id, currentCount + 1).toString()

    const photoFileId = (data as any).photo_file_id || (data as any).dimensions?.photo_file_id || null
    const dimensions = {
      ...((data as any).dimensions ?? {}),
      ...(photoFileId ? { photo_file_id: photoFileId } : {}),
    }

    const result = await this.repo.addAsset({
      asset_id: assetId,
      paf_id: request.paf_id,
      asset_class: data.asset_class,
      asset_type: data.asset_type,
      description: (data as any).description ?? null,
      schedule_id: data.schedule_id ?? null,
      mouza_lgd: data.mouza_lgd ?? null,
      plot_no: data.plot_no ?? null,
      geometry: (data as any).geometry ?? null,
      quantity: data.quantity,
      unit: data.unit,
      dimensions: Object.keys(dimensions).length > 0 ? dimensions : null,
      freeze_status: 'PENDING',
      entry_by: request.actor_user_id,
      entry_ts: nowEpoch(),
    })

    return result
  }
}
