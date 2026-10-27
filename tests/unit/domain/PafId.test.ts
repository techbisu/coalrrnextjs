import { describe, it, expect } from 'vitest'
import { PafId } from '@/domain/value-objects/PafId'
import { verhoeffValidate, verhoeffCheckDigit } from '@/lib/utils/verhoeff'

describe('PafId Value Object (DEC-11, BR-36)', () => {
  describe('buildMeaningfulDigits', () => {
    it('extracts digits and zero-pads short area codes to 4 digits', () => {
      expect(PafId.buildMeaningfulDigits('4101')).toBe('4101')
      expect(PafId.buildMeaningfulDigits('101')).toBe('0101')
      expect(PafId.buildMeaningfulDigits('5')).toBe('0005')
      expect(PafId.buildMeaningfulDigits('AREA4101')).toBe('4101')
      expect(PafId.buildMeaningfulDigits('410199')).toBe('0199')
    })

    it('fails loud with PAF_ID_AREA_REQUIRED when area code is missing or empty', () => {
      expect(() => PafId.buildMeaningfulDigits('')).toThrow('PAF_ID_AREA_REQUIRED')
      expect(() => PafId.buildMeaningfulDigits('   ')).toThrow('PAF_ID_AREA_REQUIRED')
      expect(() => PafId.buildMeaningfulDigits('NO_DIGITS')).toThrow('PAF_ID_AREA_REQUIRED')
      expect(() => (PafId as any).buildMeaningfulDigits(null)).toThrow('PAF_ID_AREA_REQUIRED')
      expect(() => (PafId as any).buildMeaningfulDigits(undefined)).toThrow('PAF_ID_AREA_REQUIRED')
    })
  })

  describe('generate', () => {
    it('generates a 16-digit numeric string with correct area prefix and valid Verhoeff check digit', () => {
      const pafId = PafId.generate('4101')
      expect(typeof pafId).toBe('string')
      expect(pafId).toMatch(/^\d{16}$/)
      expect(pafId.startsWith('4101')).toBe(true)
      expect(verhoeffValidate(pafId)).toBe(true)
    })

    it('computes the check digit LAST over the 15 preceding digits', () => {
      const pafId = PafId.generate('4101')
      const body15 = pafId.slice(0, 15)
      const expectedCheck = verhoeffCheckDigit(body15)
      expect(pafId[15]).toBe(String(expectedCheck))
    })

    it('guarantees uniqueness across 100 consecutively generated IDs', () => {
      const ids = new Set<string>()
      for (let i = 0; i < 100; i++) {
        const id = PafId.generate('4101')
        expect(ids.has(id)).toBe(false)
        ids.add(id)
      }
      expect(ids.size).toBe(100)
    })
  })

  describe('validate', () => {
    it('validates correct 16-digit codes and rejects tampered ones', () => {
      const valid = PafId.generate('4101')
      expect(PafId.validate(valid)).toBe(true)

      // Spaced / hyphenated formats are accepted by validate
      const spaced = `${valid.slice(0, 4)} ${valid.slice(4, 8)} ${valid.slice(8, 12)} ${valid.slice(12, 16)}`
      expect(PafId.validate(spaced)).toBe(true)

      // Corrupted check digit
      const last = Number(valid[15])
      const corrupted = valid.slice(0, 15) + String((last + 1) % 10)
      expect(PafId.validate(corrupted)).toBe(false)

      // Length mismatch
      expect(PafId.validate(valid.slice(0, 15))).toBe(false)
      expect(PafId.validate(valid + '0')).toBe(false)

      // Non-numeric
      expect(PafId.validate('410184729305164A')).toBe(false)
    })
  })

  describe('areaOf', () => {
    it('extracts the 4-digit area prefix', () => {
      const pafId = PafId.generate('4101')
      expect(PafId.areaOf(pafId)).toBe('4101')

      const spaced = `0101 8472 9305 1647`
      expect(PafId.areaOf(spaced)).toBe('0101')
    })
  })

  describe('create and parse (Result interface)', () => {
    it('returns Ok with PafId instance for valid code', () => {
      const valid = PafId.generate('4101')
      const res = PafId.create(valid)
      expect(res.isSuccess).toBe(true)
      expect(res.value!.value).toBe(valid)
      expect(res.value!.toString()).toBe(valid)
    })

    it('returns Fail with validation.paf_code_unsupported_format for legacy formats', () => {
      const legacyHex = 'D763-4101-E9FD-ADC9'
      const res1 = PafId.create(legacyHex)
      expect(res1.isFailure).toBe(true)
      expect(res1.error).toBe('validation.paf_code_unsupported_format')

      const legacySlash = 'PAF/ECL/0001'
      const res2 = PafId.create(legacySlash)
      expect(res2.isFailure).toBe(true)
      expect(res2.error).toBe('validation.paf_code_unsupported_format')
    })

    it('returns Fail with validation.paf_code_checksum on transcription/check digit errors', () => {
      const valid = PafId.generate('4101')
      const last = Number(valid[15])
      const corrupted = valid.slice(0, 15) + String((last + 1) % 10)
      const res = PafId.create(corrupted)
      expect(res.isFailure).toBe(true)
      expect(res.error).toBe('validation.paf_code_checksum')
    })
  })
})
