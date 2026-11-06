import crypto from 'crypto'
import { env } from '@/core/config/env'

const ENCRYPTION_SECRET = (process.env.ENCRYPTION_SECRET || "default_secret" || 'coalrr_enterprise_secure_key_32b!').padEnd(32, '!').substring(0, 32)
// HMAC secret for deterministic PAN hashing (must stay constant across deployments)
const PAN_HASH_SECRET = (process.env.PAN_HASH_SECRET || process.env.ENCRYPTION_SECRET || 'coalrr_pan_hmac_secret_key_v1!').padEnd(32, '!')
const IV_LENGTH = 16

/**
 * Global Enterprise Two-Way Cryptography Service (AES-256-GCM)
 * Provides authenticated two-way encryption, decryption, and display masking
 * for sensitive citizen data like PAN, Voter EPIC, Aadhaar, and Bank Accounts.
 */
export class IdentityCryptoService {
  /**
   * Two-Way Encrypt: Encrypts sensitive plain text using AES-256-GCM.
   * Returns a tamper-proof URL-safe base64 string formatted as: iv:authTag:ciphertext
   */
  static encrypt(plainText: string | null | undefined): string | null {
    if (!plainText || !plainText.trim()) return null
    try {
      const iv = crypto.randomBytes(IV_LENGTH)
      const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(ENCRYPTION_SECRET), iv)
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
   */
  static decrypt(cipherToken: string | null | undefined): string | null {
    if (!cipherToken || !cipherToken.trim()) return null
    try {
      const raw = Buffer.from(cipherToken, 'base64url').toString('utf8')
      const [ivBase64, authTagBase64, encryptedText] = raw.split(':')
      if (!ivBase64 || !authTagBase64 || !encryptedText) return null

      const iv = Buffer.from(ivBase64, 'base64')
      const authTag = Buffer.from(authTagBase64, 'base64')
      const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(ENCRYPTION_SECRET), iv)
      decipher.setAuthTag(authTag)

      let decrypted = decipher.update(encryptedText, 'base64', 'utf8')
      decrypted += decipher.final('utf8')
      return decrypted
    } catch {
      // Return null on decryption error or non-encrypted legacy values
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
    return crypto.createHmac('sha256', PAN_HASH_SECRET).update(clean).digest('hex')
  }

  /**
   * Deterministic HMAC-SHA256 hash of a verified mobile number.
   * Strips all non-digit characters, normalizes country code (+91 / 0) if present,
   * and computes HMAC-SHA256.
   * Used for deterministic indexed mobile lookups when supported.
   */
  static hashMobileNumber(mobile: string | null | undefined): string | null {
    if (!mobile || !mobile.trim()) return null
    let clean = mobile.replace(/\D/g, '')
    if (!clean) return null
    if (clean.length === 12 && clean.startsWith('91')) {
      clean = clean.slice(-10)
    } else if (clean.length === 11 && clean.startsWith('0')) {
      clean = clean.slice(-10)
    }
    return crypto.createHmac('sha256', PAN_HASH_SECRET).update(clean).digest('hex')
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
