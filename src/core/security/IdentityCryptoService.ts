import crypto from 'crypto'
import { env, sanitizeEnvValue } from '@/core/config/env'

const KNOWN_DEV_SECRETS = new Set([
  'default_secret',
  'default_secret!!!!!!!!!!!!!!!!!',
  'default_secret!!!!!!!!!!!!!!!!!!',
  'coalrr_enterprise_secure_key_32b!',
  'coalrr_enterprise_secure_key_32b',
  'coalrr_pan_hmac_secret_key_v1!',
  'coalrr_pan_hmac_secret_key_v1!!!',
  'a_very_secure_32_byte_key_min_32!',
])

let warnedDevEncryption = false
let warnedDevPanHash = false

const IV_LENGTH = 16

/**
 * Global Enterprise Two-Way Cryptography Service (AES-256-GCM)
 * Provides authenticated two-way encryption, decryption, and display masking
 * for sensitive citizen data like PAN, Voter EPIC, Aadhaar, and Bank Accounts.
 */
export class IdentityCryptoService {
  /**
   * Resolves the encryption secret (AES-256 requires 32 bytes).
   * In production (`NODE_ENV === 'production'`), fails fast if missing, too short, or default dev secret.
   */
  static getEncryptionSecret(): string {
    const isProd = process.env.NODE_ENV === 'production'
    const raw =
      sanitizeEnvValue(process.env.ENCRYPTION_SECRET) ||
      sanitizeEnvValue(process.env.PAN_HASH_SECRET) ||
      sanitizeEnvValue(process.env.PAN_HASH_PEPPER)

    if (isProd) {
      if (!raw || raw.length < 32 || KNOWN_DEV_SECRETS.has(raw)) {
        throw new Error(
          '[SECURITY FATAL] ENCRYPTION_SECRET must be at least 32 characters and not a default dev secret in production.'
        )
      }
      return raw.substring(0, 32)
    }

    if (!raw || raw.length < 32 || KNOWN_DEV_SECRETS.has(raw)) {
      if (!warnedDevEncryption) {
        warnedDevEncryption = true
        console.warn(
          '[SECURITY WARNING] IdentityCryptoService is using development fallback for ENCRYPTION_SECRET. Ensure a strong secret is configured in production.'
        )
      }
      return (raw || 'default_secret').padEnd(32, '!').substring(0, 32)
    }

    return raw.substring(0, 32)
  }

  /**
   * Resolves the HMAC secret for deterministic hashing (PAN, Mobile, etc.).
   * In production (`NODE_ENV === 'production'`), fails fast if missing, too short, or default dev secret.
   */
  static getPanHashSecret(): string {
    const isProd = process.env.NODE_ENV === 'production'
    const raw =
      sanitizeEnvValue(process.env.PAN_HASH_SECRET) ||
      sanitizeEnvValue(process.env.PAN_HASH_PEPPER) ||
      sanitizeEnvValue(process.env.ENCRYPTION_SECRET)

    if (isProd) {
      if (!raw || raw.length < 32 || KNOWN_DEV_SECRETS.has(raw)) {
        throw new Error(
          '[SECURITY FATAL] PAN_HASH_SECRET must be at least 32 characters and not a default dev secret in production.'
        )
      }
      return raw
    }

    if (!raw || raw.length < 32 || KNOWN_DEV_SECRETS.has(raw)) {
      if (!warnedDevPanHash) {
        warnedDevPanHash = true
        console.warn(
          '[SECURITY WARNING] IdentityCryptoService is using development fallback for PAN_HASH_SECRET. Ensure a strong secret is configured in production.'
        )
      }
      return (raw || 'coalrr_pan_hmac_secret_key_v1!').padEnd(32, '!')
    }

    return raw
  }

  /**
   * Resolves list of candidate encryption secrets for decryption.
   * In production, strictly returns only the validated primary secret (fail-closed).
   * In non-production environments, appends legacy dev candidate keys for local/test compatibility.
   */
  static getDecryptionSecrets(): string[] {
    const primary = IdentityCryptoService.getEncryptionSecret()

    if (process.env.NODE_ENV === 'production') {
      return [primary]
    }

    const candidates = [
      primary,
      'coalrr_enterprise_secure_key_32b!'.substring(0, 32),
      'coalrr_enterprise_secure_key_32b!'.padEnd(32, '!').substring(0, 32),
      'default_secret'.padEnd(32, '!').substring(0, 32),
      'a_very_secure_32_byte_key_min_32!'.substring(0, 32),
    ]

    return Array.from(new Set(candidates))
  }

  /**
   * Two-Way Encrypt: Encrypts sensitive plain text using AES-256-GCM.
   * Returns a tamper-proof URL-safe base64 string formatted as: iv:authTag:ciphertext
   */
  static encrypt(plainText: string | null | undefined): string | null {
    if (!plainText || !plainText.trim()) return null
    const secret = IdentityCryptoService.getEncryptionSecret()
    try {
      const iv = crypto.randomBytes(IV_LENGTH)
      const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(secret), iv)
      let encrypted = cipher.update(plainText.trim(), 'utf8', 'base64')
      encrypted += cipher.final('base64')
      const authTag = cipher.getAuthTag().toString('base64')

      const token = `${iv.toString('base64')}:${authTag}:${encrypted}`
      return Buffer.from(token).toString('base64url')
    } catch (err) {
      console.error('IdentityCryptoService.encrypt error:', err)
      return null
    }
  }

  /**
   * Two-Way Decrypt: Decrypts an AES-256-GCM encrypted token back to plain text.
   * Verifies authenticity via GCM auth tag. Returns null if invalid or tampered.
   * In non-production environments, attempts decryption across candidate secrets (including legacy dev keys).
   */
  static decrypt(cipherToken: string | null | undefined): string | null {
    if (!cipherToken || !cipherToken.trim()) return null
    const cleanToken = cipherToken.trim()
    const isProd = process.env.NODE_ENV === 'production'

    // Legacy plaintext fallback strictly restricted to non-production for 10-char PAN or 10-digit mobile
    if (!isProd && (/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanToken) || /^\d{10}$/.test(cleanToken))) {
      return cleanToken
    }

    // Resolve decryption keys outside try/catch so production key validation errors fail fast
    const secrets = IdentityCryptoService.getDecryptionSecrets()

    try {
      const raw = Buffer.from(cleanToken, 'base64url').toString('utf8')
      const parts = raw.split(':')
      if (parts.length !== 3) {
        console.warn('[IdentityCryptoService] Malformed encrypted token structure during decrypt')
        return null
      }

      const [ivBase64, authTagBase64, encryptedText] = parts
      if (!ivBase64 || !authTagBase64 || !encryptedText) {
        console.warn('[IdentityCryptoService] Incomplete encrypted token components during decrypt')
        return null
      }

      const iv = Buffer.from(ivBase64, 'base64')
      const authTag = Buffer.from(authTagBase64, 'base64')

      for (const secret of secrets) {
        try {
          const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(secret), iv)
          decipher.setAuthTag(authTag)

          let decrypted = decipher.update(encryptedText, 'base64', 'utf8')
          decrypted += decipher.final('utf8')
          return decrypted
        } catch {
          // If auth tag verification fails for this secret candidate, continue to next
          continue
        }
      }

      console.warn('[IdentityCryptoService] Decryption failed: GCM auth tag verification failed')
      return null
    } catch (err) {
      console.warn(
        '[IdentityCryptoService] Decryption failed with error:',
        err instanceof Error ? err.message : String(err)
      )
      return null
    }
  }

  /**
   * Mask: Formats sensitive identifiers for safe UI rendering.
   * e.g., PAN "ABCDE1234F" -> "ABCDE****F"
   * e.g., EPIC "WB/04/012/384910" -> "WB/04/****910"
   */
  static mask(text: string | null | undefined, type: 'PAN' | 'EPIC' | 'GENERAL' = 'GENERAL'): string {
    if (!text || !text.trim()) return '—'
    const clean = text.trim()
    if (type === 'PAN' && clean.length === 10) {
      return `${clean.slice(0, 5)}****${clean.slice(-1)}`
    }
    if (clean.length <= 4) return '****'
    return `${clean.slice(0, Math.min(4, Math.floor(clean.length / 3)))}****${clean.slice(-Math.min(3, Math.floor(clean.length / 3)))}`
  }

  /**
   * Deterministic HMAC-SHA256 hash of a PAN.
   * Used as the unique key in citizen.account (@@index on pan_hash).
   * The same PAN always produces the same hash — safe for WHERE clause deduplication.
   */
  static hashPAN(pan: string | null | undefined): string | null {
    if (!pan || !pan.trim()) return null
    const clean = pan.trim().toUpperCase()
    const secret = IdentityCryptoService.getPanHashSecret()
    return crypto.createHmac('sha256', secret).update(clean).digest('hex')
  }

  /**
   * Deterministic HMAC-SHA256 hash of a verified mobile number.
   * Strips all non-digit characters, normalizes country code (+91 / 0) if present,
   * canonicalizes to a 10-digit number, and computes HMAC-SHA256.
   * Used for deterministic indexed blind-index mobile lookups (O(1)).
   */
  static hashMobileNumber(mobile: string | null | undefined): string | null {
    if (!mobile || !mobile.trim()) return null
    let clean = mobile.replace(/\D/g, '')
    if (!clean || clean.length < 10) return null
    clean = clean.slice(-10)
    const secret = IdentityCryptoService.getPanHashSecret()
    return crypto.createHmac('sha256', secret).update(clean).digest('hex')
  }

  /**
   * Alias for hashMobileNumber.
   */
  static hashMobile(mobile: string | null | undefined): string | null {
    return IdentityCryptoService.hashMobileNumber(mobile)
  }

  /**
   * Returns the last 4 characters of a plain-text PAN for safe display.
   * e.g., "ABCDE1234F" -> "234F"
   */
  static panLast4(pan: string | null | undefined): string | null {
    if (!pan || pan.length < 4) return null
    return pan.slice(-4)
  }
}
