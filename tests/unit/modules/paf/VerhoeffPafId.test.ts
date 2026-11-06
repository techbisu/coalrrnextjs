import { describe, it, expect } from 'vitest'
import {
  generateVerhoeffPafId,
  validateVerhoeff,
  verhoeffCheckDigit,
  verhoeffValidate,
} from '@/shared/utils/Verhoeff'

describe('Verhoeff 16-Digit CSPRNG PAF ID Generator & Validator (BR-36, DEC-11)', () => {
  describe('1. 16-Digit Numeric Generation', () => {
    it('generates a 16-digit numeric string with valid Verhoeff checksum', () => {
      const pafId = generateVerhoeffPafId('4101')
      expect(pafId).toMatch(/^\d{16}$/)
      expect(pafId.startsWith('4101')).toBe(true)
      expect(validateVerhoeff(pafId)).toBe(true)
    })

    it('zero-pads short area prefixes to 4 digits', () => {
      const pafId = generateVerhoeffPafId('101')
      expect(pafId).toMatch(/^\d{16}$/)
      expect(pafId.startsWith('0101')).toBe(true)
      expect(validateVerhoeff(pafId)).toBe(true)
    })

    it('handles alphanumeric project codes by extracting numeric digits', () => {
      const pafId = generateVerhoeffPafId('PROJ-4101-M')
      expect(pafId).toMatch(/^\d{16}$/)
      expect(pafId.startsWith('4101')).toBe(true)
      expect(validateVerhoeff(pafId)).toBe(true)
    })

    it('generates 16 digits even without area prefix', () => {
      const pafId = generateVerhoeffPafId()
      expect(pafId).toMatch(/^\d{16}$/)
      expect(validateVerhoeff(pafId)).toBe(true)
    })
  })

  describe('2. Verhoeff Checksum Detection Capabilities', () => {
    it('detects 100% of single-digit substitutions', () => {
      const valid = generateVerhoeffPafId('4101')
      expect(validateVerhoeff(valid)).toBe(true)

      // Mutate each digit position to all other possible digits
      for (let pos = 0; pos < 16; pos++) {
        const originalDigit = parseInt(valid[pos], 10)
        for (let replacement = 0; replacement < 10; replacement++) {
          if (replacement === originalDigit) continue

          const mutated =
            valid.slice(0, pos) + replacement.toString() + valid.slice(pos + 1)
          expect(validateVerhoeff(mutated)).toBe(false)
        }
      }
    })

    it('detects 100% of adjacent transpositions', () => {
      const valid = generateVerhoeffPafId('4101')
      expect(validateVerhoeff(valid)).toBe(true)

      // Swap adjacent digits
      for (let i = 0; i < 15; i++) {
        if (valid[i] === valid[i + 1]) continue // Identical adjacent digits swap is a no-op

        const swapped =
          valid.slice(0, i) +
          valid[i + 1] +
          valid[i] +
          valid.slice(i + 2)

        expect(validateVerhoeff(swapped)).toBe(false)
      }
    })

    it('rejects strings with invalid lengths or non-numeric characters', () => {
      expect(validateVerhoeff('410184729305164')).toBe(false) // 15 digits
      expect(validateVerhoeff('41018472930516478')).toBe(false) // 17 digits
      expect(validateVerhoeff('')).toBe(false)
      expect(validateVerhoeff(null as any)).toBe(false)
      expect(validateVerhoeff(undefined as any)).toBe(false)
    })

    it('tolerates presentation spacing and hyphens by stripping them', () => {
      const valid = generateVerhoeffPafId('4101')
      const spaced = `${valid.slice(0, 4)} ${valid.slice(4, 8)} ${valid.slice(8, 12)} ${valid.slice(12, 16)}`
      const hyphenated = `${valid.slice(0, 4)}-${valid.slice(4, 8)}-${valid.slice(8, 12)}-${valid.slice(12, 16)}`

      expect(validateVerhoeff(spaced)).toBe(true)
      expect(validateVerhoeff(hyphenated)).toBe(true)
    })
  })

  describe('3. Entropy and Collision Prevention', () => {
    it('generates distinct IDs on successive invocations with high entropy', () => {
      const generated = new Set<string>()
      const count = 500

      for (let i = 0; i < count; i++) {
        const id = generateVerhoeffPafId('4101')
        expect(generated.has(id)).toBe(false)
        generated.add(id)
      }

      expect(generated.size).toBe(count)
    })
  })
})
