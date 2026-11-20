/**
 * UpdatePafAssetUseCase
 *
 * Updates an asset on a PAF record before census lock.
 * Enforces lifecycle state rule: Mutations only permitted in INTAKE, FIELDSURVEY, or SUBMITTED.
 */
import { nowEpoch } from '@/shared/utils/epoch'
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository, PafAssetRow, UpdateAssetDto } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { AssetQuantity } from '@/domain/value-objects/AssetQuantity'
import type { PafAssetClass } from '@/core/config/paf.config'

export interface UpdatePafAssetRequest {
  paf_id: string
  asset_id: string
  patch: {
    asset_class?: string
    asset_type?: string
    description?: string | null
    quantity?: number
    unit?: string
    plot_no?: string | null
    schedule_id?: number | bigint | null
    mouza_lgd?: number | null
    dimensions?: Record<string, unknown> | null
    geometry?: Record<string, unknown> | null
    justification?: string | null
  }
  actor_user_id: string
}

export class UpdatePafAssetUseCase implements IUseCase<UpdatePafAssetRequest, PafAssetRow> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: UpdatePafAssetRequest): Promise<Result<PafAssetRow>> {
    if (!request.paf_id || !request.asset_id) return Fail('validation.required')

    const family = await this.repo.findById(request.paf_id)
    if (!family) return Fail('paf.not_found')
    if (family.census_state === 'LOCKED') return Fail('paf.locked_no_edit')

    const asset = (family.assets ?? []).find((a) => a.asset_id === request.asset_id)
    if (!asset) return Fail('paf.asset_not_found')

    const p = request.patch || {}

    // If quantity or unit changed, validate with AssetQuantity
    const targetClass = p.asset_class ?? asset.asset_class
    const targetQty = p.quantity !== undefined ? p.quantity : asset.quantity
    const targetUnit = p.unit !== undefined ? p.unit : asset.unit

    if (p.quantity !== undefined || p.unit !== undefined) {
      const qtyRes = AssetQuantity.create(targetQty, targetUnit, targetClass as PafAssetClass)
      if (qtyRes.isFailure) return Fail(qtyRes.error)
    }

    const dto: UpdateAssetDto = {
      asset_class: p.asset_class,
      asset_type: p.asset_type,
      description: p.description,
      quantity: p.quantity,
      unit: p.unit,
      plot_no: p.plot_no,
      schedule_id: p.schedule_id,
      mouza_lgd: p.mouza_lgd,
      dimensions: p.dimensions,
      geometry: p.geometry,
      justification: p.justification,
      updt_by: request.actor_user_id,
      updt_ts: nowEpoch(),
    }

    return this.repo.updateAsset(request.asset_id, dto)
  }
}
