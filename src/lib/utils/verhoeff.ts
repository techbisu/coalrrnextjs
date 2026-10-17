/**
 * Verhoeff Check Digit Algorithm (ISO/IEC 7064 Mod 10,8)
 *
 * Canonical, pure, zero-dependency implementation of the Verhoeff algorithm.
 * Guarantees detection of 100% of single-digit substitutions and 100% of adjacent transpositions.
 *
 * Dihedral group D5 multiplication table, permutation table, and inverse table.
 */

// Dihedral group D5 multiplication table
const D: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
] as const

// Permutation table (8 x 10)
const P: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
] as const

// Multiplicative inverse table in D5
const INV: readonly number[] = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9] as const

/**
 * Computes the Verhoeff check digit for a string of decimal digits.
 * @param digits - Decimal digits string (e.g. 15 digits)
 * @returns Single check digit (0-9)
 */
export function verhoeffCheckDigit(digits: string): number {
  if (!digits || !/^\d+$/.test(digits)) {
    throw new Error('VERHOEFF_INVALID_INPUT: digits must be a non-empty numeric string')
  }

  let c = 0
  const len = digits.length

  // Process digits from right to left (index 0 is adjacent to the check digit position)
  for (let i = 0; i < len; i++) {
    const digit = digits.charCodeAt(len - 1 - i) - 48
    c = D[c][P[(i + 1) % 8][digit]]
  }

  return INV[c]
}

/**
 * Validates a string containing data digits and its appended Verhoeff check digit.
 * @param digitsWithCheck - Complete numeric string including the trailing check digit
 * @returns true if checksum is valid, false otherwise
 */
export function verhoeffValidate(digitsWithCheck: string): boolean {
  if (!digitsWithCheck || typeof digitsWithCheck !== 'string') {
    return false
  }

  // Strip spaces and hyphens before validating
  const cleaned = digitsWithCheck.replace(/[\s-]/g, '')
  if (!/^\d+$/.test(cleaned) || cleaned.length < 2) {
    return false
  }

  let c = 0
  const len = cleaned.length

  // Process all digits including check digit from right to left
  for (let i = 0; i < len; i++) {
    const digit = cleaned.charCodeAt(len - 1 - i) - 48
    c = D[c][P[i % 8][digit]]
  }

  return c === 0
}
