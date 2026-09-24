/**
 * PanNumber Value Object
 *
 * PII-minimisation rules (hard):
 * - The full PAN string is NEVER stored, logged, or returned via any GET endpoint.
 * - Only `pan_hash` (HMAC-SHA256 with server pepper) and `pan_last4` are persisted.
 * - `PanNumber` instances are server-only; never instantiate in Client Components.
 *
 * Usage:
 *   const pan = PanNumber.create(rawPanInput)
 *   if (pan.isFailure) return ...
 *   const { hash, last4 } = pan.value.toStorable()   // store these
 *   const masked = pan.value.masked                   // display: "PAN ••••ABCD"
 */
import { createHmac } from 'crypto'
import { Result, Ok, Fail } from '@/core/result/Result'
import { env } from '@/core/config/env'

const DEV_PEPPER_FALLBACK = 'COALRR_PAF_DEV_PEPPER_NOT_FOR_PRODUCTION_USE'
const INDIVIDUAL_4TH_CHAR = 'P'

function getPepper(): string {
  if (env.PAN_HASH_PEPPER) return env.PAN_HASH_PEPPER
  if (env.NODE_ENV === 'production') {
    throw new Error('PAN_HASH_PEPPER env var is required in production')
  }
  // Development warning (never throws, just logs once)
  if (typeof globalThis.__panPepperWarned === 'undefined') {
    console.warn('[PanNumber] PAN_HASH_PEPPER not set — using dev fallback. Set a real pepper in .env for production.')
    ;(globalThis as any).__panPepperWarned = true
  }
  return DEV_PEPPER_FALLBACK
}

function getPanAadhaarPepper(): string {
  if (env.AADHAAR_HASH_PEPPER) return env.AADHAAR_HASH_PEPPER
  return getPepper() // fallback to PAN pepper in dev
}

export type PanHashable = {
  pan_hash: string
  pan_last4: string
}

export class PanNumber {
  /** Normalised PAN (uppercase, no spaces) — NEVER expose outside this class */
  private readonly _normalised: string

  private constructor(normalised: string) {
    this._normalised = normalised
  }

  /** Factory: validate, normalise, wrap. Returns Result so no exception escapes. */
  static create(raw: string): Result<PanNumber, string> {
    if (!raw || typeof raw !== 'string') {
      return Fail('validation.pan_format_invalid')
    }

    const normalised = raw.trim().replace(/\s+/g, '').toUpperCase()

    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(normalised)) {
      return Fail('validation.pan_format_invalid')
    }

    if (normalised[3] !== INDIVIDUAL_4TH_CHAR) {
      return Fail('validation.pan_holder_type_must_be_individual')
    }

    return Ok(new PanNumber(normalised))
  }

  /** Last 4 chars of PAN (safe to store/display) */
  get last4(): string {
    return this._normalised.slice(-4)
  }

  /**
   * Masked display chip: "PAN ••••ABCD"
   * This is the ONLY form that can appear in UI.
   */
  get masked(): string {
    return `PAN ••••${this.last4}`
  }

  /**
   * HMAC-SHA256 hash of the normalised PAN with the server pepper.
   * Deterministic: same PAN + same pepper → same hash (used for deduplication).
   */
  get hash(): string {
    return createHmac('sha256', getPepper())
      .update(this._normalised)
      .digest('hex')
  }

  /**
   * Returns only the values safe to persist in the database.
   * The full PAN never leaves this method.
   */
  toStorable(): PanHashable {
    return {
      pan_hash: this.hash,
      pan_last4: this.last4,
    }
  }

  /** Never call .toString() to get the full PAN — use .masked or .toStorable() */
  toString(): string {
    return this.masked
  }
}

// ============================================================
// Aadhaar hashing (same pattern, separate pepper)
// ============================================================

export type AadhaarHashable = {
  aadhaar_hash: string
  aadhaar_last4: string
}

export function hashAadhaar(raw: string): AadhaarHashable {
  const normalised = raw.trim().replace(/\s+/g, '')
  const hash = createHmac('sha256', getPanAadhaarPepper())
    .update(normalised)
    .digest('hex')
  return {
    aadhaar_hash: hash,
    aadhaar_last4: normalised.slice(-4),
  }
}
