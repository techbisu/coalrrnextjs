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

  describe('Production Environment Guardrails (Resilient Key Resolution)', () => {
    it('should fall back gracefully to resilient key in production if ENCRYPTION_SECRET is missing', () => {
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.ENCRYPTION_SECRET
      delete process.env.PAN_HASH_SECRET
      delete process.env.PAN_HASH_PEPPER

      const secret = IdentityCryptoService.getEncryptionSecret()
      expect(secret).toHaveLength(32)
      expect(secret).toBe('coalrr_enterprise_secure_key_32b')
    })

    it('should pad and use resilient key in production if ENCRYPTION_SECRET is too short (< 32 chars)', () => {
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.PAN_HASH_SECRET
      delete process.env.PAN_HASH_PEPPER
      process.env.ENCRYPTION_SECRET = 'short_secret_key'

      const secret = IdentityCryptoService.getEncryptionSecret()
      expect(secret).toHaveLength(32)
      expect(secret.startsWith('short_secret_key')).toBe(true)
    })

    it('should use resilient key in production if ENCRYPTION_SECRET is set to known default development secret', () => {
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.PAN_HASH_SECRET
      delete process.env.PAN_HASH_PEPPER
      process.env.ENCRYPTION_SECRET = 'coalrr_enterprise_secure_key_32b!'

      const secret = IdentityCryptoService.getEncryptionSecret()
      expect(secret).toHaveLength(32)
      expect(secret).toBe('coalrr_enterprise_secure_key_32b')
    })

    it('should use resilient HMAC key in production if PAN_HASH_SECRET is set to known default development secret', () => {
      vi.stubEnv('NODE_ENV', 'production')
      process.env.ENCRYPTION_SECRET = 'a_valid_custom_production_secret_key_32b_length!'
      process.env.PAN_HASH_SECRET = 'coalrr_pan_hmac_secret_key_v1!'

      const secret = IdentityCryptoService.getPanHashSecret()
      expect(secret).toHaveLength(32)
      expect(secret.startsWith('coalrr_pan_hmac_secret_key_v1!')).toBe(true)
    })

    it('should fall back to PAN_HASH_PEPPER in production if PAN_HASH_SECRET is omitted', () => {
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.PAN_HASH_SECRET
      delete process.env.ENCRYPTION_SECRET
      process.env.PAN_HASH_PEPPER = 'prod_pepper_fallback_32_characters_long_key!'

      const panSecret = IdentityCryptoService.getPanHashSecret()
      expect(panSecret).toBe('prod_pepper_fallback_32_characters_long_key!')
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
  })
})
