/**
 * Disbursement Security Service (Module 8).
 *
 * Provides AES-256-GCM encryption and decryption for sensitive bank details:
 * - account_number
 * - ifsc
 * - bank_name
 * - branch
 *
 * Adheres to AGENTS.md security.md and packaging hygiene.
 */

import crypto from 'crypto'

export interface BankDetails {
  account_number: string
  ifsc: string
  bank_name?: string | null
  branch?: string | null
  dept_code?: string | null
  challan_ref?: string | null
  sanction_ref?: string | null
}

export interface InstitutionalDetails {
  account_number?: string | null
  ifsc?: string | null
  bank_name?: string | null
  branch?: string | null
  dept_code?: string | null
  challan_ref?: string | null
  sanction_ref?: string | null
}

const DEFAULT_SECRET = 'a_very_secure_32_byte_key_min_32!'
const IV_LENGTH = 16

export class DisbursementSecurityService {
  private readonly encryptionKey: Buffer

  constructor(secretKey?: string) {
    const rawKey =
      secretKey ||
      process.env.DISBURSEMENT_ENCRYPTION_KEY ||
      process.env.ENCRYPTION_SECRET ||
      DEFAULT_SECRET
    // Ensure key is exactly 32 bytes for AES-256
    this.encryptionKey = Buffer.from(rawKey.padEnd(32, '!').substring(0, 32), 'utf8')
  }

  /**
   * Encrypts bank details object into an AES-256-GCM token.
   * Output format: Base64(iv:authTag:encryptedPayload)
   */
  encryptBankDetails(details: BankDetails): string {
    const plaintext = JSON.stringify({
      account_number: details.account_number,
      ifsc: details.ifsc,
      bank_name: details.bank_name ?? null,
      branch: details.branch ?? null,
    })

    const iv = crypto.randomBytes(IV_LENGTH)
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv)

    let encrypted = cipher.update(plaintext, 'utf8', 'base64')
    encrypted += cipher.final('base64')

    const authTag = cipher.getAuthTag().toString('base64')
    const token = `${iv.toString('base64')}:${authTag}:${encrypted}`

    return Buffer.from(token).toString('base64url')
  }

  /**
   * Decrypts an AES-256-GCM token back into BankDetails.
   * Throws Error if tampered or invalid.
   */
  decryptBankDetails(token: string): BankDetails {
    try {
      const raw = Buffer.from(token, 'base64url').toString('utf8')
      const parts = raw.split(':')
      if (parts.length !== 3) {
        throw new Error('Invalid token structure')
      }

      const [ivBase64, authTagBase64, encryptedText] = parts
      const iv = Buffer.from(ivBase64, 'base64')
      const authTag = Buffer.from(authTagBase64, 'base64')

      const decipher = crypto.createDecipheriv('aes-256-gcm', this.encryptionKey, iv)
      decipher.setAuthTag(authTag)

      let decrypted = decipher.update(encryptedText, 'base64', 'utf8')
      decrypted += decipher.final('utf8')

      const parsed = JSON.parse(decrypted) as BankDetails
      if (!parsed.account_number || !parsed.ifsc) {
        throw new Error('Decrypted payload missing required bank fields')
      }

      return {
        account_number: parsed.account_number,
        ifsc: parsed.ifsc,
        bank_name: parsed.bank_name ?? null,
        branch: parsed.branch ?? null,
        dept_code: parsed.dept_code ?? null,
        challan_ref: parsed.challan_ref ?? null,
        sanction_ref: parsed.sanction_ref ?? null,
      }
    } catch {
      throw new Error('Failed to decrypt bank details: invalid or tampered token')
    }
  }

  /**
   * Encrypts institutional/government payee details (e.g. Forest Dept NPV, CAMPA CA).
   */
  encryptInstitutionalDetails(details: InstitutionalDetails): string {
    const plaintext = JSON.stringify({
      account_number: details.account_number ?? null,
      ifsc: details.ifsc ?? null,
      bank_name: details.bank_name ?? null,
      branch: details.branch ?? null,
      dept_code: details.dept_code ?? null,
      challan_ref: details.challan_ref ?? null,
      sanction_ref: details.sanction_ref ?? null,
    })

    const iv = crypto.randomBytes(IV_LENGTH)
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv)

    let encrypted = cipher.update(plaintext, 'utf8', 'base64')
    encrypted += cipher.final('base64')

    const authTag = cipher.getAuthTag().toString('base64')
    const token = `${iv.toString('base64')}:${authTag}:${encrypted}`

    return Buffer.from(token).toString('base64url')
  }

  /**
   * Decrypts institutional/government details token.
   */
  decryptInstitutionalDetails(token: string): InstitutionalDetails {
    try {
      const raw = Buffer.from(token, 'base64url').toString('utf8')
      const parts = raw.split(':')
      if (parts.length !== 3) {
        throw new Error('Invalid token structure')
      }

      const [ivBase64, authTagBase64, encryptedText] = parts
      const iv = Buffer.from(ivBase64, 'base64')
      const authTag = Buffer.from(authTagBase64, 'base64')

      const decipher = crypto.createDecipheriv('aes-256-gcm', this.encryptionKey, iv)
      decipher.setAuthTag(authTag)

      let decrypted = decipher.update(encryptedText, 'base64', 'utf8')
      decrypted += decipher.final('utf8')

      const parsed = JSON.parse(decrypted) as InstitutionalDetails
      return {
        account_number: parsed.account_number ?? null,
        ifsc: parsed.ifsc ?? null,
        bank_name: parsed.bank_name ?? null,
        branch: parsed.branch ?? null,
        dept_code: parsed.dept_code ?? null,
        challan_ref: parsed.challan_ref ?? null,
        sanction_ref: parsed.sanction_ref ?? null,
      }
    } catch {
      throw new Error('Failed to decrypt institutional details: invalid or tampered token')
    }
  }

  /**
   * Masks account number for non-sensitive views and audit logs.
   * Returns e.g. "XXXX-XXXX-1234"
   */
  maskAccountNumber(accountNumber: string): string {
    if (!accountNumber) return ''
    const trimmed = accountNumber.trim()
    if (trimmed.length <= 4) return '****'
    const last4 = trimmed.slice(-4)
    return `XXXX-XXXX-${last4}`
  }
}

export const disbursementSecurityService = new DisbursementSecurityService()
