import { describe, it, expect } from 'vitest'
import crypto from 'crypto'
import {
  CitizenVerifyOtpSchema,
  CitizenKycSchema,
} from '@/shared/schemas/citizen-auth.schema'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { CLAIMS_OFFICER_PANEL_ALLOW_APPLY } from '@/app/(dashboard)/claims/page'

describe('Citizen Authentication & DPDP Act 2023 Consent (Plan 9.03)', () => {
  describe('CitizenVerifyOtpSchema', () => {
    it('verifies valid payload with mandatory dpdp_consent=true', () => {
      const payload = {
        mobile_no: '9876543210',
        otp: '123456',
        dpdp_consent: true,
      }
      const res = CitizenVerifyOtpSchema.safeParse(payload)
      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.data.dpdp_consent).toBe(true)
        expect(res.data.dpdp_consent_version).toBe('2023.1')
        expect(res.data.mobile_no).toBe('9876543210')
        expect(res.data.otp).toBe('123456')
      }
    })

    it('rejects payload when dpdp_consent is false', () => {
      const payload = {
        mobile_no: '9876543210',
        otp: '123456',
        dpdp_consent: false,
      }
      const res = CitizenVerifyOtpSchema.safeParse(payload)
      expect(res.success).toBe(false)
      if (!res.success) {
        const errorMessages = res.error.issues.map((i) => i.message)
        expect(errorMessages).toContain('validation.dpdp_consent_required')
      }
    })

    it('rejects payload when dpdp_consent is missing', () => {
      const payload = {
        mobile_no: '9876543210',
        otp: '123456',
      }
      const res = CitizenVerifyOtpSchema.safeParse(payload)
      expect(res.success).toBe(false)
      if (!res.success) {
        const errorMessages = res.error.issues.map((i) => i.message)
        expect(errorMessages).toContain('validation.dpdp_consent_required')
      }
    })

    it('rejects invalid mobile number format (must start with 6-9 and be 10 digits)', () => {
      const payload = {
        mobile_no: '1234567890', // starts with 1
        otp: '123456',
        dpdp_consent: true,
      }
      const res = CitizenVerifyOtpSchema.safeParse(payload)
      expect(res.success).toBe(false)
      if (!res.success) {
        expect(res.error.issues.some((i) => i.path.includes('mobile_no'))).toBe(true)
      }
    })

    it('rejects invalid OTP format (must be 6 digits)', () => {
      const payload = {
        mobile_no: '9876543210',
        otp: '123', // only 3 digits
        dpdp_consent: true,
      }
      const res = CitizenVerifyOtpSchema.safeParse(payload)
      expect(res.success).toBe(false)
      if (!res.success) {
        expect(res.error.issues.some((i) => i.path.includes('otp'))).toBe(true)
      }
    })

    it('accepts valid optional PAN and preserves custom consent version', () => {
      const payload = {
        mobile_no: '9876543210',
        otp: '654321',
        pan: 'ABCDE1234F',
        dpdp_consent: true,
        dpdp_consent_version: '2023.2',
      }
      const res = CitizenVerifyOtpSchema.safeParse(payload)
      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.data.pan).toBe('ABCDE1234F')
        expect(res.data.dpdp_consent_version).toBe('2023.2')
      }
    })

    it('rejects invalid PAN format', () => {
      const payload = {
        mobile_no: '9876543210',
        otp: '654321',
        pan: 'INVALID_PAN_NUMBER',
        dpdp_consent: true,
      }
      const res = CitizenVerifyOtpSchema.safeParse(payload)
      expect(res.success).toBe(false)
      if (!res.success) {
        expect(res.error.issues.some((i) => i.path.includes('pan'))).toBe(true)
      }
    })
  })

  describe('CitizenKycSchema', () => {
    it('accepts valid KYC profile with optional bank details', () => {
      const validKyc = {
        full_name: 'Biswajit Mukherjee',
        father_husband_name: 'Late S. Mukherjee',
        gender: 'MALE' as const,
        dob: '1985-05-15',
        pan: 'ABCDE1234F',
        mobile_no: '9876543210',
        account_number: '123456789012',
        ifsc_code: 'SBIN0001234',
        bank_name: 'State Bank of India',
        branch_name: 'Kulti Branch',
        account_holder_name: 'Biswajit Mukherjee',
        dpdp_consent: true,
      }
      const res = CitizenKycSchema.safeParse(validKyc)
      expect(res.success).toBe(true)
    })

    it('rejects bank account number without corresponding IFSC code', () => {
      const invalidBankKyc = {
        full_name: 'Biswajit Mukherjee',
        pan: 'ABCDE1234F',
        account_number: '123456789012',
        // ifsc_code omitted
        dpdp_consent: true,
      }
      const res = CitizenKycSchema.safeParse(invalidBankKyc)
      expect(res.success).toBe(false)
      if (!res.success) {
        expect(res.error.issues.some((i) => i.path.includes('ifsc_code'))).toBe(true)
      }
    })

    it('rejects KYC when dpdp_consent is false', () => {
      const noConsentKyc = {
        full_name: 'Biswajit Mukherjee',
        pan: 'ABCDE1234F',
        dpdp_consent: false,
      }
      const res = CitizenKycSchema.safeParse(noConsentKyc)
      expect(res.success).toBe(false)
      if (!res.success) {
        expect(res.error.issues.some((i) => i.message === 'validation.dpdp_consent_required')).toBe(true)
      }
    })
  })

  describe('IdentityCryptoService: Canonical PAN Hashing & AES-256-GCM (BR-14)', () => {
    const samplePan = 'ABCDE1234F'

    it('generates a canonical 64-character SHA256 hex string for PAN hash', () => {
      const hash = IdentityCryptoService.hashPAN(samplePan)
      expect(hash).toBeDefined()
      expect(typeof hash).toBe('string')
      expect(hash?.length).toBe(64)
      expect(/^[0-9a-f]{64}$/.test(hash!)).toBe(true)
    })

    it('is completely deterministic regardless of casing or whitespace', () => {
      const hashUpper = IdentityCryptoService.hashPAN('ABCDE1234F')
      const hashLower = IdentityCryptoService.hashPAN('abcde1234f')
      const hashSpaced = IdentityCryptoService.hashPAN('  ABCDE1234F  \n')

      expect(hashUpper).toBe(hashLower)
      expect(hashUpper).toBe(hashSpaced)
    })

    it('returns null for empty or null PAN inputs', () => {
      expect(IdentityCryptoService.hashPAN('')).toBeNull()
      expect(IdentityCryptoService.hashPAN('   ')).toBeNull()
      expect(IdentityCryptoService.hashPAN(null)).toBeNull()
      expect(IdentityCryptoService.hashPAN(undefined)).toBeNull()
    })

    it('extracts safe panLast4 for UI rendering without exposing sensitive prefix', () => {
      expect(IdentityCryptoService.panLast4('ABCDE1234F')).toBe('234F')
      expect(IdentityCryptoService.panLast4(null)).toBeNull()
    })

    it('encrypts sensitive PAN into reversible AES-256-GCM ciphertext without plaintext leakage', () => {
      const ciphertext = IdentityCryptoService.encrypt(samplePan)
      expect(ciphertext).toBeDefined()
      expect(ciphertext).not.toContain(samplePan)

      const decrypted = IdentityCryptoService.decrypt(ciphertext)
      expect(decrypted).toBe(samplePan)
    })

    it('successfully decrypts payloads encrypted with legacy development fallback keys', () => {
      // 1. Manually encrypt using legacy "default_secret" fallback
      const legacyKey1 = Buffer.from('default_secret'.padEnd(32, '!').substring(0, 32))
      const iv1 = crypto.randomBytes(16)
      const cipher1 = crypto.createCipheriv('aes-256-gcm', legacyKey1, iv1)
      let enc1 = cipher1.update('9876543210', 'utf8', 'base64')
      enc1 += cipher1.final('base64')
      const tag1 = cipher1.getAuthTag().toString('base64')
      const legacyToken1 = Buffer.from(`${iv1.toString('base64')}:${tag1}:${enc1}`).toString('base64url')

      expect(IdentityCryptoService.decrypt(legacyToken1)).toBe('9876543210')

      // 2. Manually encrypt using legacy "coalrr_enterprise_secure_key_32b!" fallback
      const legacyKey2 = Buffer.from('coalrr_enterprise_secure_key_32b!'.padEnd(32, '!').substring(0, 32))
      const iv2 = crypto.randomBytes(16)
      const cipher2 = crypto.createCipheriv('aes-256-gcm', legacyKey2, iv2)
      let enc2 = cipher2.update('ABCDE1234F', 'utf8', 'base64')
      enc2 += cipher2.final('base64')
      const tag2 = cipher2.getAuthTag().toString('base64')
      const legacyToken2 = Buffer.from(`${iv2.toString('base64')}:${tag2}:${enc2}`).toString('base64url')

      expect(IdentityCryptoService.decrypt(legacyToken2)).toBe('ABCDE1234F')
    })

    it('produces distinct hash values for different PAN numbers', () => {
      const hash1 = IdentityCryptoService.hashPAN('ABCDE1234F')
      const hash2 = IdentityCryptoService.hashPAN('WXYZK5678M')
      expect(hash1).not.toBe(hash2)
    })
  })

  describe('Strict Realm Isolation Guard (DEC-38)', () => {
    it('enforces CLAIMS_OFFICER_PANEL_ALLOW_APPLY is strictly false', () => {
      // Invariant: The internal dashboard (/claims) must never allow internal staff
      // to self-originate Form-I claims. Form-I intake is exclusive to /citizen.
      expect(CLAIMS_OFFICER_PANEL_ALLOW_APPLY).toBe(false)
    })
  })
})
