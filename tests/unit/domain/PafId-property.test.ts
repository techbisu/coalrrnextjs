import { describe, it, expect } from 'vitest'
import { PafId } from '@/domain/value-objects/PafId'
import { verhoeffCheckDigit } from '@/lib/utils/verhoeff'

describe('PafId Property Invariant (10k Codes Regression Bar)', () => {
  const REAL_AREA_CODES = ['4101', '4102', '4103', '4201', '0101', '1005', '0042']

  it('detects 100% of single-digit mutations and adjacent transpositions across 10,000 codes', () => {
    const NUM_ITERATIONS = 10000
    let singleMutationFailures = 0
    let adjacentTranspositionFailures = 0

    for (let iter = 0; iter < NUM_ITERATIONS; iter++) {
      const areaCd = REAL_AREA_CODES[iter % REAL_AREA_CODES.length]
      const validCode = PafId.generate(areaCd)

      // Base validity assertion
      if (!PafId.validate(validCode)) {
        throw new Error(`Generated invalid code at iter ${iter}: ${validCode}`)
      }

      // 1. Single-digit mutation test across all 16 positions (including area prefix and check digit)
      // Pick random position and random different digit
      const pos = iter % 16
      const originalDigit = Number(validCode[pos])
      const mutationDigit = (originalDigit + 1 + (iter % 9)) % 10
      const mutatedCode =
        validCode.slice(0, pos) + mutationDigit.toString() + validCode.slice(pos + 1)

      if (PafId.validate(mutatedCode)) {
        singleMutationFailures++
      }

      // 2. Adjacent transposition test across all 15 adjacent pairs (including inside area prefix 0, 1, 2)
      const transPos = iter % 15
      const d1 = validCode[transPos]
      const d2 = validCode[transPos + 1]

      if (d1 !== d2) {
        const transposedCode =
          validCode.slice(0, transPos) + d2 + d1 + validCode.slice(transPos + 2)

        if (PafId.validate(transposedCode)) {
          adjacentTranspositionFailures++
        }
      }
    }

    expect(singleMutationFailures).toBe(0)
    expect(adjacentTranspositionFailures).toBe(0)
  })

  it('asserts check digit recomputation rule upon mutating meaningful prefix digits', () => {
    // Generate valid code
    const validCode = PafId.generate('4101')
    const originalCheck = validCode[15]

    // Mutate prefix '4101' -> '4102' but keep original check digit
    const tampered = '4102' + validCode.slice(4, 15) + originalCheck
    expect(PafId.validate(tampered)).toBe(false)

    // Recomputed check digit must validate
    const recomputed = '4102' + validCode.slice(4, 15)
    const newCheck = verhoeffCheckDigit(recomputed)
    expect(PafId.validate(recomputed + newCheck)).toBe(true)
  })
})
