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
import crypto from 'crypto'
import { Result, Ok, Fail } from '@/core/result/Result'
import { PAF_ID_FORMAT_REGEX } from '@/core/config/paf.config'

const CARD_CODE_REGEX = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/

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
   * Generates a unique PAF ID matching the digital card sample code:
   * Format: XXXX-AAAA-XXXX-XXXX (e.g. D763-4101-E9FD-ADC9)
   * where AAAA is the embedded 4-digit Area Code (default '4101').
   * Carries 48 bits of cryptographic random entropy across the other 3 segments.
   */
  static generate(areaCd: string = '4101'): PafId {
    const cleanArea = String(areaCd || '4101').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
    const normArea = cleanArea.length >= 4 ? cleanArea.slice(-4) : cleanArea.padStart(4, '0')

    const bytes = crypto.randomBytes(6).toString('hex').toUpperCase()
    const part1 = bytes.slice(0, 4)
    const part3 = bytes.slice(4, 8)
    const part4 = crypto.randomBytes(2).toString('hex').toUpperCase()

    const code = `${part1}-${normArea}-${part3}-${part4}`
    return new PafId(code)
  }

  /**
   * Parse helper returning Result<PafId, string>
   */
  static parse(raw: string): Result<PafId, string> {
    return PafId.create(raw)
  }

  /**
   * Builds a PAF ID from parts (for legacy sequence support or explicit parts).
   */
  static fromParts(projCdOrArea: string, seq?: number): Result<PafId, string> {
    if (seq !== undefined) {
      const raw = `PAF/${projCdOrArea.toUpperCase()}/${String(seq).padStart(4, '0')}`
      return PafId.create(raw)
    }
    return Ok(PafId.generate(projCdOrArea))
  }

  get value(): string {
    return this._value
  }

  get isCardFormat(): boolean {
    return CARD_CODE_REGEX.test(this._value)
  }

  /**
   * Extracts embedded area code (segment 2) if in card format.
   */
  get areaCd(): string | null {
    if (this.isCardFormat) {
      return this._value.split('-')[1]
    }
    return null
  }

  get projCd(): string {
    if (this._value.includes('/')) {
      return this._value.split('/')[1]
    }
    return this._value.split('-')[1] || 'ECL'
  }

  get seq(): number {
    if (this._value.includes('/')) {
      return parseInt(this._value.split('/')[2], 10)
    }
    return 1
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
