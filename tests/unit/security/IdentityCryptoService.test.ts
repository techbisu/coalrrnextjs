import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

describe('IdentityCryptoService', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  describe('Encryption & Decryption (Two-way AES-256-GCM)', () => {
    it('should encrypt and decrypt sensitive data correctly in development', () => {
      vi.stubEnv('NODE_ENV', 'development')
      delete process.env.ENCRYPTION_SECRET

      const plain = 'ABCDE1234F'
      const encrypted = IdentityCryptoService.encrypt(plain)
      expect(encrypted).toBeTruthy()
      expect(encrypted).not.toBe(plain)

      const decrypted = IdentityCryptoService.decrypt(encrypted)
      expect(decrypted).toBe(plain)
    })

    it('should return null when decrypting tampered or invalid ciphertext', () => {
      expect(IdentityCryptoService.decrypt(null)).toBeNull()
      expect(IdentityCryptoService.decrypt('')).toBeNull()
      expect(IdentityCryptoService.decrypt('invalid:token:format')).toBeNull()
      expect(IdentityCryptoService.decrypt('completely_invalid_ciphertext')).toBeNull()
    })

    it('should return null when encrypting empty or whitespace strings', () => {
      expect(IdentityCryptoService.encrypt(null)).toBeNull()
      expect(IdentityCryptoService.encrypt('')).toBeNull()
      expect(IdentityCryptoService.encrypt('   ')).toBeNull()
    })
  })

  describe('Deterministic Hashing (PAN and Mobile blind index)', () => {
    it('should compute deterministic HMAC-SHA256 for PAN', () => {
      const pan1 = 'abcde1234f'
      const pan2 = 'ABCDE1234F'
      const hash1 = IdentityCryptoService.hashPAN(pan1)
      const hash2 = IdentityCryptoService.hashPAN(pan2)

      expect(hash1).toBeTruthy()
      expect(hash1).toBe(hash2) // Case-insensitive normalization
      expect(hash1?.length).toBe(64) // SHA-256 hex length
    })

    it('should compute deterministic blind index hash for mobile numbers with normalization', () => {
      const rawMobile1 = '9876543210'
      const rawMobile2 = '+91 98765 43210'
      const rawMobile3 = '09876543210'
      const rawMobile4 = '+91-98765-43210'

      const hash1 = IdentityCryptoService.hashMobile(rawMobile1)
      const hash2 = IdentityCryptoService.hashMobile(rawMobile2)
      const hash3 = IdentityCryptoService.hashMobile(rawMobile3)
      const hash4 = IdentityCryptoService.hashMobile(rawMobile4)

      expect(hash1).toBeTruthy()
      expect(hash1?.length).toBe(64)
      expect(hash1).toBe(hash2)
      expect(hash1).toBe(hash3)
      expect(hash1).toBe(hash4)
    })

    it('should return null for invalid or short mobile numbers', () => {
      expect(IdentityCryptoService.hashMobile(null)).toBeNull()
      expect(IdentityCryptoService.hashMobile('')).toBeNull()
      expect(IdentityCryptoService.hashMobile('12345')).toBeNull()
    })
  })

  describe('Production Environment Guardrails (Fail-Closed Key Resolution)', () => {
    it('throws [SECURITY FATAL] in production if ENCRYPTION_SECRET is missing', () => {
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.ENCRYPTION_SECRET
      delete process.env.PAN_HASH_SECRET
      delete process.env.PAN_HASH_PEPPER

      expect(() => IdentityCryptoService.getEncryptionSecret()).toThrow('[SECURITY FATAL]')
    })

    it('throws [SECURITY FATAL] in production if ENCRYPTION_SECRET is too short (< 32 chars)', () => {
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.PAN_HASH_SECRET
      delete process.env.PAN_HASH_PEPPER
      process.env.ENCRYPTION_SECRET = 'short_secret_key'

      expect(() => IdentityCryptoService.getEncryptionSecret()).toThrow('[SECURITY FATAL]')
    })

    it('throws [SECURITY FATAL] in production if ENCRYPTION_SECRET is set to known default development secret', () => {
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.PAN_HASH_SECRET
      delete process.env.PAN_HASH_PEPPER
      process.env.ENCRYPTION_SECRET = 'coalrr_enterprise_secure_key_32b!'

      expect(() => IdentityCryptoService.getEncryptionSecret()).toThrow('[SECURITY FATAL]')
    })

    it('throws [SECURITY FATAL] in production if PAN_HASH_SECRET is missing or set to known default dev secret', () => {
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.ENCRYPTION_SECRET
      delete process.env.PAN_HASH_PEPPER
      delete process.env.PAN_HASH_SECRET

      expect(() => IdentityCryptoService.getPanHashSecret()).toThrow('[SECURITY FATAL]')

      process.env.ENCRYPTION_SECRET = 'a_valid_custom_production_secret_key_32b_length!'
      process.env.PAN_HASH_SECRET = 'coalrr_pan_hmac_secret_key_v1!'
      expect(() => IdentityCryptoService.getPanHashSecret()).toThrow('[SECURITY FATAL]')
    })

    it('falls back to valid >= 32 char PAN_HASH_PEPPER in production if PAN_HASH_SECRET is omitted', () => {
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.PAN_HASH_SECRET
      delete process.env.ENCRYPTION_SECRET
      process.env.PAN_HASH_PEPPER = 'prod_pepper_fallback_32_characters_long_key!'

      const panSecret = IdentityCryptoService.getPanHashSecret()
      expect(panSecret).toBe('prod_pepper_fallback_32_characters_long_key!')
    })

    it('returns ONLY the validated primary secret in getDecryptionSecrets() in production', () => {
      vi.stubEnv('NODE_ENV', 'production')
      process.env.ENCRYPTION_SECRET = 'prod_super_secure_encryption_key_32chars_min!!'

      const secrets = IdentityCryptoService.getDecryptionSecrets()
      expect(secrets).toEqual(['prod_super_secure_encryption_key'])
      expect(secrets).toHaveLength(1)
    })

    it('rejects legacy dev ciphertext and unencrypted PAN/mobile plaintext in production decrypt()', () => {
      vi.stubEnv('NODE_ENV', 'development')
      delete process.env.ENCRYPTION_SECRET
      const devCiphertext = IdentityCryptoService.encrypt('ABCDE1234F')

      vi.stubEnv('NODE_ENV', 'production')
      process.env.ENCRYPTION_SECRET = 'prod_super_secure_encryption_key_32chars_min!!'

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      expect(IdentityCryptoService.decrypt(devCiphertext)).toBeNull()
      expect(IdentityCryptoService.decrypt('ABCDE1234F')).toBeNull()
      expect(IdentityCryptoService.decrypt('9876543210')).toBeNull()
      expect(warnSpy).toHaveBeenCalled()
      warnSpy.mockRestore()
    })

    it('should succeed in production with valid, distinct, >= 32 character secrets', () => {
      vi.stubEnv('NODE_ENV', 'production')
      process.env.ENCRYPTION_SECRET = 'prod_super_secure_encryption_key_32chars_min!!'
      process.env.PAN_HASH_SECRET = 'prod_super_secure_pan_hmac_secret_key_32chars_min!!'

      const secret = IdentityCryptoService.getEncryptionSecret()
      expect(secret).toBe('prod_super_secure_encryption_key')

      const panSecret = IdentityCryptoService.getPanHashSecret()
      expect(panSecret).toBe('prod_super_secure_pan_hmac_secret_key_32chars_min!!')

      const plain = 'TEST_SENSITIVE_DATA'
      const encrypted = IdentityCryptoService.encrypt(plain)
      expect(IdentityCryptoService.decrypt(encrypted)).toBe(plain)
    })

    it.each([
      'default_secret',
      'default_secret!!!!!!!!!!!!!!!!!',
      'default_secret!!!!!!!!!!!!!!!!!!',
      'coalrr_enterprise_secure_key_32b!',
      'coalrr_enterprise_secure_key_32b',
      'coalrr_pan_hmac_secret_key_v1!',
      'coalrr_pan_hmac_secret_key_v1!!!',
      'a_very_secure_32_byte_key_min_32!',
    ])('rejects known dev secret %s across getEncryptionSecret, getDecryptionSecrets, and getPanHashSecret in production', (devSecret) => {
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.PAN_HASH_PEPPER
      process.env.ENCRYPTION_SECRET = devSecret
      process.env.PAN_HASH_SECRET = devSecret

      expect(() => IdentityCryptoService.getEncryptionSecret()).toThrow('[SECURITY FATAL]')
      expect(() => IdentityCryptoService.getDecryptionSecrets()).toThrow('[SECURITY FATAL]')
      expect(() => IdentityCryptoService.getPanHashSecret()).toThrow('[SECURITY FATAL]')
    })

    it('throws [SECURITY FATAL] in production when PAN_HASH_SECRET is < 32 chars or getDecryptionSecrets lacks a valid key', () => {
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.ENCRYPTION_SECRET
      delete process.env.PAN_HASH_PEPPER
      process.env.PAN_HASH_SECRET = 'short_pan_secret_under_32'

      expect(() => IdentityCryptoService.getPanHashSecret()).toThrow('[SECURITY FATAL]')
      expect(() => IdentityCryptoService.getDecryptionSecrets()).toThrow('[SECURITY FATAL]')
      expect(() => IdentityCryptoService.hashPAN('ABCDE1234F')).toThrow('[SECURITY FATAL]')
      expect(() => IdentityCryptoService.hashMobile('9876543210')).toThrow('[SECURITY FATAL]')
      expect(() => IdentityCryptoService.encrypt('ABCDE1234F')).toThrow('[SECURITY FATAL]')
    })

    it('strips surrounding double and single quotes from ENCRYPTION_SECRET, PAN_HASH_SECRET, and PAN_HASH_PEPPER', () => {
      vi.stubEnv('NODE_ENV', 'production')
      const cleanEnc = 'prod_super_secure_encryption_key_32chars_min!!'
      const cleanPan = 'prod_super_secure_pan_hmac_secret_key_32chars_min!!'
      const cleanPepper = 'prod_pepper_fallback_32_characters_long_key!'

      process.env.ENCRYPTION_SECRET = cleanEnc
      process.env.PAN_HASH_SECRET = cleanPan
      delete process.env.PAN_HASH_PEPPER

      const expectedEncKey = IdentityCryptoService.getEncryptionSecret()
      const expectedPanKey = IdentityCryptoService.getPanHashSecret()
      const expectedPanHash = IdentityCryptoService.hashPAN('ABCDE1234F')
      const expectedMobileHash = IdentityCryptoService.hashMobile('9876543210')

      process.env.ENCRYPTION_SECRET = `  "${cleanEnc}"  `
      process.env.PAN_HASH_SECRET = `'${cleanPan}'`

      expect(IdentityCryptoService.getEncryptionSecret()).toBe(expectedEncKey)
      expect(IdentityCryptoService.getPanHashSecret()).toBe(expectedPanKey)
      expect(IdentityCryptoService.hashPAN('ABCDE1234F')).toBe(expectedPanHash)
      expect(IdentityCryptoService.hashMobile('9876543210')).toBe(expectedMobileHash)

      // Also verify quoted PAN_HASH_PEPPER fallback matches unquoted
      delete process.env.ENCRYPTION_SECRET
      delete process.env.PAN_HASH_SECRET
      process.env.PAN_HASH_PEPPER = cleanPepper
      const unquotedPepperHash = IdentityCryptoService.hashMobile('9876543210')
      const unquotedPepperEnc = IdentityCryptoService.getEncryptionSecret()

      process.env.PAN_HASH_PEPPER = `"${cleanPepper}"`
      expect(IdentityCryptoService.hashMobile('9876543210')).toBe(unquotedPepperHash)
      expect(IdentityCryptoService.getEncryptionSecret()).toBe(unquotedPepperEnc)
    })

    it('rejects quoted known dev secrets in production with [SECURITY FATAL]', () => {
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.PAN_HASH_PEPPER
      process.env.ENCRYPTION_SECRET = '"coalrr_enterprise_secure_key_32b!"'
      process.env.PAN_HASH_SECRET = "'coalrr_pan_hmac_secret_key_v1!'"

      expect(() => IdentityCryptoService.getEncryptionSecret()).toThrow('[SECURITY FATAL]')
      expect(() => IdentityCryptoService.getPanHashSecret()).toThrow('[SECURITY FATAL]')
    })
  })

  describe('Identifier Masking & Base64url Token Shape', () => {
    it('masks PAN, EPIC, and empty values safely for UI display', () => {
      expect(IdentityCryptoService.mask('ABCDE1234F', 'PAN')).toBe('ABCDE****F')
      expect(IdentityCryptoService.mask('WB/04/012/384910', 'EPIC')).toBe('WB/0****910')
      expect(IdentityCryptoService.mask('1234', 'GENERAL')).toBe('****')
      expect(IdentityCryptoService.mask(null)).toBe('—')
      expect(IdentityCryptoService.panLast4('ABCDE1234F')).toBe('234F')
    })

    it('encodes encrypted tokens as base64url without outer colons', () => {
      vi.stubEnv('NODE_ENV', 'test')
      const token = IdentityCryptoService.encrypt('ABCDE1234F')
      expect(token).toBeTruthy()
      expect(token).not.toContain(':')
      expect(IdentityCryptoService.decrypt(token)).toBe('ABCDE1234F')
    })
  })
})
