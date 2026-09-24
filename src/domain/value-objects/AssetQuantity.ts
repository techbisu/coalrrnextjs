/**
 * AssetQuantity Value Object
 *
 * Validates quantity + unit combinations against per-asset-class rules.
 * Warns (but allows with override) when unit mismatches the master default.
 */
import { Result, Ok, Fail } from '@/core/result/Result'
import { PAF_ASSET_UNITS_BY_CLASS, type PafAssetClass } from '@/core/config/paf.config'

export class AssetQuantity {
  private readonly _quantity: number
  private readonly _unit: string
  private readonly _assetClass: PafAssetClass

  private constructor(quantity: number, unit: string, assetClass: PafAssetClass) {
    this._quantity = quantity
    this._unit = unit
    this._assetClass = assetClass
  }

  static create(
    quantity: number,
    unit: string,
    assetClass: PafAssetClass,
  ): Result<AssetQuantity, string> {
    if (!quantity || quantity <= 0) {
      return Fail('validation.positive_number')
    }
    if (!unit || typeof unit !== 'string') {
      return Fail('validation.required')
    }
    const allowedUnits = PAF_ASSET_UNITS_BY_CLASS[assetClass]
    if (!allowedUnits) {
      return Fail('validation.paf_asset_class_invalid')
    }
    if (!allowedUnits.includes(unit)) {
      return Fail(`validation.paf_unit_not_allowed`)
    }
    return Ok(new AssetQuantity(quantity, unit, assetClass))
  }

  get quantity(): number { return this._quantity }
  get unit(): string { return this._unit }
  get assetClass(): PafAssetClass { return this._assetClass }

  /** Check if unit matches the class default (warns in UI, not a block) */
  isDefaultUnit(): boolean {
    return PAF_ASSET_UNITS_BY_CLASS[this._assetClass]?.[0] === this._unit
  }
}
