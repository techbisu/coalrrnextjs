/**
 * PafId Value Object (DEC-11, BR-36)
 *
 * Replaces the legacy §75 hex card-sample format (XXXX-AAAA-XXXX-XXXX) and
 * old slash-based format (PAF/<PROJ_CD>/<SEQ>) with an Aadhaar-style 16-digit numeric code:
 *
 * - Digit  1–4  : area_cd, zero-padded to 4 digits (e.g. '4101' Bankola)
 * - Digit  5–15 : 11 CSPRNG digits (crypto.randomInt)
 * - Digit  16   : Verhoeff check digit over digits 1–15, computed LAST
 *
 * Stored Form   : 16-digit numeric STRING ('4101847293051647') — the ONE true form
 *                 across DB, URLs, timeline, portal.
 * Display Form  : '4101 8472 9305 1647' (4-4-4-4 Aadhaar spacing) — render-only via PafCardFormatter.
 * Validity      : Verhoeff algorithm, generator-agnostic, detection-only (proves structure + no-typo).
 * Uniqueness    : Allocator's collision check-and-retry against paf.paf_family.
 * Area Semantics: Prefix = office-level traceability / analytics grouping only;
 *                 NEVER used for identity resolution (exact full-string equality always).
 */

import crypto from 'crypto'
import { Result, Ok, Fail } from '@/core/result/Result'
import { verhoeffCheckDigit, verhoeffValidate } from '@/lib/utils/verhoeff'

export class PafId {
  private readonly _value: string

  private constructor(value: string) {
    this._value = value
  }

  /**
   * Extracts and pads the meaningful 4-digit area prefix.
   * Fail loud: empty/non-numeric area throws 'PAF_ID_AREA_REQUIRED' (BR-21).
   * Short codes (e.g. '101') are zero-padded to 4 digits ('0101').
   */
  static buildMeaningfulDigits(areaCd: string): string {
    if (!areaCd || typeof areaCd !== 'string') {
      throw new Error('PAF_ID_AREA_REQUIRED')
    }
    const digitsOnly = areaCd.replace(/\D/g, '')
    if (!digitsOnly) {
      throw new Error('PAF_ID_AREA_REQUIRED')
    }
    return digitsOnly.length >= 4 ? digitsOnly.slice(-4) : digitsOnly.padStart(4, '0')
  }

  /**
   * Generates a 16-digit canonical PAF ID string (DEC-11).
   * 4 area digits + 11 CSPRNG digits + 1 Verhoeff check digit (computed LAST).
   * Check digit is always appended, never precomputed over stale digits.
   */
  static generate(areaCd: string): string {
    const prefix = PafId.buildMeaningfulDigits(areaCd)
    let body = ''
    for (let i = 0; i < 11; i++) {
      body += crypto.randomInt(0, 10).toString()
    }
    const digits15 = prefix + body
    const checkDigit = verhoeffCheckDigit(digits15)
    return digits15 + checkDigit
  }

  /**
   * Generator-agnostic structural and checksum validator.
   * Strips spaces/hyphens, checks 16 digits, and verifies Verhoeff checksum.
   * Detection-only: proves structure + transcription accuracy (validity != existence != authenticity).
   */
  static validate(raw: string): boolean {
    if (!raw || typeof raw !== 'string') return false
    const cleaned = raw.replace(/[\s-]/g, '')
    if (!/^\d{16}$/.test(cleaned)) return false
    return verhoeffValidate(cleaned)
  }

  /**
   * Extracts 4-digit area prefix for grouping and analytics ONLY.
   * Identity resolution MUST always use full-string equality.
   */
  static areaOf(pafId: string): string {
    if (!pafId || typeof pafId !== 'string') return ''
    const cleaned = pafId.replace(/[\s-]/g, '')
    return cleaned.slice(0, 4)
  }

  /**
   * Value Object factory returning Result<PafId, string>.
   */
  static create(raw: string): Result<PafId, string> {
    if (!raw || typeof raw !== 'string') {
      return Fail('validation.paf_code_format')
    }
    const trimmed = raw.trim()
    // Identify legacy formats to return a specific unsupported format error
    if (/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(trimmed) || /^PAF\//.test(trimmed)) {
      return Fail('validation.paf_code_unsupported_format')
    }
    const cleaned = trimmed.replace(/[\s-]/g, '')
    if (!/^\d{16}$/.test(cleaned)) {
      return Fail('validation.paf_code_format')
    }
    if (!verhoeffValidate(cleaned)) {
      return Fail('validation.paf_code_checksum')
    }
    return Ok(new PafId(cleaned))
  }

  /**
   * Parse helper returning Result<PafId, string>
   */
  static parse(raw: string): Result<PafId, string> {
    return PafId.create(raw)
  }

  get value(): string {
    return this._value
  }

  toString(): string {
    return this._value
  }
}

// ============================================================
// Asset ID VO (retained: 'AST/<paf_id>/<seq>')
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
