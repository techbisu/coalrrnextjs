/**
 * PafId Value Object
 *
 * Format: PAF/<PROJ_CD>/<seq 0001>
 * Example: PAF/PRJ0001/0042
 *
 * - PROJ_CD: 1–30 uppercase alphanumeric/underscore chars
 * - seq: zero-padded 4-digit integer (0001–9999)
 *
 * Usage:
 *   const id = PafId.create('PAF/PRJ0001/0042')
 *   const id = PafId.fromParts('PRJ0001', 42)  // → 'PAF/PRJ0001/0042'
 */
import { Result, Ok, Fail } from '@/core/result/Result'

const PAF_ID_FORMAT_REGEX = /^PAF\/[A-Z0-9_]{1,30}\/\d{4}$/

export class PafId {
  private readonly _value: string

  private constructor(value: string) {
    this._value = value
  }

  static create(raw: string): Result<PafId, string> {
    if (!raw || typeof raw !== 'string') {
      return Fail('validation.paf_id_invalid')
    }
    const trimmed = raw.trim().toUpperCase()
    if (!PAF_ID_FORMAT_REGEX.test(trimmed)) {
      return Fail('validation.paf_id_invalid')
    }
    return Ok(new PafId(trimmed))
  }

  /**
   * Builds a PAF ID from parts (used by the allocator after sequence increment).
   */
  static fromParts(projCd: string, seq: number): Result<PafId, string> {
    const raw = `PAF/${projCd.toUpperCase()}/${String(seq).padStart(4, '0')}`
    return PafId.create(raw)
  }

  get value(): string {
    return this._value
  }

  get projCd(): string {
    return this._value.split('/')[1]
  }

  get seq(): number {
    return parseInt(this._value.split('/')[2], 10)
  }

  toString(): string {
    return this._value
  }
}

// ============================================================
// Asset ID VO (simpler — 'AST/<paf_id>/<n>')
// ============================================================

export class AssetId {
  private readonly _value: string

  private constructor(value: string) {
    this._value = value
  }

  static fromParts(pafId: string, seq: number): AssetId {
    return new AssetId(`AST/${pafId}/${String(seq).padStart(3, '0')}`)
  }

  get value(): string {
    return this._value
  }

  toString(): string {
    return this._value
  }
}
