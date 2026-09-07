import crypto from 'crypto'
import { env } from '@/core/config/env'

const ENCRYPTION_SECRET = (env.ENCRYPTION_SECRET || 'coalrr_enterprise_secure_key_32b!').padEnd(32, '!').substring(0, 32)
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
}
