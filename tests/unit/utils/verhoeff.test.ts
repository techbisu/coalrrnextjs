import { describe, it, expect } from 'vitest'
import { verhoeffCheckDigit, verhoeffValidate } from '@/lib/utils/verhoeff'

describe('Verhoeff Algorithm Canonical Utility', () => {
  describe('Published Test Vectors', () => {
    it('correctly calculates check digits for known test vectors', () => {
      expect(verhoeffCheckDigit('236')).toBe(3)
      expect(verhoeffCheckDigit('12345')).toBe(1)
      expect(verhoeffCheckDigit('142857')).toBe(0)
      expect(verhoeffCheckDigit('847290')).toBe(2)
      expect(verhoeffCheckDigit('410184729305164')).toBe(0)
    })

    it('validates known strings with appended check digit', () => {
      expect(verhoeffValidate('2363')).toBe(true)
      expect(verhoeffValidate('123451')).toBe(true)
      expect(verhoeffValidate('1428570')).toBe(true)
      expect(verhoeffValidate('8472902')).toBe(true)
      expect(verhoeffValidate('4101847293051640')).toBe(true)
    })

    it('rejects corrupted check digits', () => {
      expect(verhoeffValidate('2360')).toBe(false)
      expect(verhoeffValidate('2369')).toBe(false)
      expect(verhoeffValidate('123452')).toBe(false)
      expect(verhoeffValidate('1428579')).toBe(false)
    })

    it('handles formatted strings with spaces and hyphens', () => {
      expect(verhoeffValidate('123 451')).toBe(true)
      expect(verhoeffValidate('14-28-57-0')).toBe(true)
      expect(verhoeffValidate(' 2363 ')).toBe(true)
    })

    it('rejects invalid inputs safely', () => {
      expect(verhoeffValidate('')).toBe(false)
      expect(verhoeffValidate('abc')).toBe(false)
      expect(verhoeffValidate('1')).toBe(false)
      expect(() => verhoeffCheckDigit('')).toThrow('VERHOEFF_INVALID_INPUT')
      expect(() => verhoeffCheckDigit('abc')).toThrow('VERHOEFF_INVALID_INPUT')
    })
  })
})
