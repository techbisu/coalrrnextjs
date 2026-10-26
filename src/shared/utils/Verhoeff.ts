/**
 * Verhoeff 16-Digit CSPRNG Utility (DEC-11, BR-36)
 *
 * Canonical generator and validator for 16-digit numeric PAF IDs.
 * Combines CSPRNG randomness with ISO/IEC 7064 Mod 10,8 (Verhoeff) checksum.
 */

import crypto from 'crypto'
import { verhoeffCheckDigit, verhoeffValidate } from '@/lib/utils/verhoeff'

export { verhoeffCheckDigit, verhoeffValidate }

/**
 * Generates a canonical 16-digit CSPRNG numeric PAF ID where the 16th digit
 * is the Verhoeff checksum of the first 15 digits (BR-36, DEC-11).
 *
 * @param areaPrefix Optional 1-4 digit area/project code prefix (e.g. '4101' or '101').
 *                   If omitted or non-numeric, 15 CSPRNG random digits are generated.
 *                   If provided, zero-padded/sliced to 4 digits + 11 CSPRNG random digits.
 * @returns 16-digit numeric string
 */
export function generateVerhoeffPafId(areaPrefix?: string): string {
  let prefix = ''
  if (areaPrefix && typeof areaPrefix === 'string') {
    const digitsOnly = areaPrefix.replace(/\D/g, '')
    if (digitsOnly.length > 0) {
      prefix = digitsOnly.length >= 4 ? digitsOnly.slice(-4) : digitsOnly.padStart(4, '0')
    }
  }

  const remainingDigits = 15 - prefix.length
  let body = ''
  for (let i = 0; i < remainingDigits; i++) {
    body += crypto.randomInt(0, 10).toString()
  }

  const digits15 = prefix + body
  const checkDigit = verhoeffCheckDigit(digits15)
  return digits15 + checkDigit.toString()
}

/**
 * Validates a 16-digit numeric string against the Verhoeff check digit algorithm.
 *
 * @param pafId Candidate PAF ID (spaces and hyphens stripped)
 * @returns true if format is exactly 16 digits and Verhoeff check passes
 */
export function validateVerhoeff(pafId: string): boolean {
  if (!pafId || typeof pafId !== 'string') return false
  const cleaned = pafId.replace(/[\s-]/g, '')
  if (!/^\d{16}$/.test(cleaned)) return false
  return verhoeffValidate(cleaned)
}
