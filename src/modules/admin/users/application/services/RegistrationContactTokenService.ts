import crypto from 'crypto'

export interface RegistrationContactPayload {
  contact: string
  type: 'email' | 'mobile'
  timestamp: number
}

/**
 * Service to generate and cryptographically verify signed tokens for ECL Registration contact verification (Email & Mobile OTPs).
 * Enforces a 30-minute expiry window and HMAC-SHA256 signature verification.
 */
export class RegistrationContactTokenService {
  public static readonly EXPIRY_MS = 30 * 60 * 1000 // 30 minutes

  private static getSecret(): string {
    return (
      process.env.REGISTRATION_TOKEN_SECRET ||
      process.env.SESSION_SECRET ||
      process.env.NEXTAUTH_SECRET ||
      'coalrr-registration-contact-secret-key-32chars'
    )
  }

  /**
   * Normalizes contact string: lowercase for email, digits only for mobile.
   */
  private static normalizeContact(contact: string, type: 'email' | 'mobile'): string {
    if (type === 'email') {
      return contact.trim().toLowerCase()
    }
    return contact.replace(/\D/g, '').trim()
  }

  /**
   * Generates a signed token for a verified contact (email or mobile).
   * @param contact Email address or 10-digit mobile number
   * @param type 'email' | 'mobile'
   * @param customTimestamp Optional timestamp override (used for testing token expiration)
   */
  static generateToken(
    contact: string,
    type: 'email' | 'mobile',
    customTimestamp?: number
  ): string {
    const timestamp = customTimestamp ?? Date.now()
    const normalized = this.normalizeContact(contact, type)
    const payload: RegistrationContactPayload = {
      contact: normalized,
      type,
      timestamp,
    }

    const payloadJson = JSON.stringify(payload)
    const encodedPayload = Buffer.from(payloadJson, 'utf8').toString('base64url')
    const signature = crypto
      .createHmac('sha256', this.getSecret())
      .update(encodedPayload)
      .digest('hex')

    return `${encodedPayload}.${signature}`
  }

  /**
   * Verifies the authenticity, contact match, and expiry of a signed token.
   * Returns true if valid and within 30 minutes; false otherwise.
   */
  static verifyToken(
    token: string,
    contact: string,
    type: 'email' | 'mobile'
  ): boolean {
    if (!token || !contact || !type) return false

    try {
      const parts = token.split('.')
      if (parts.length !== 2) return false

      const [encodedPayload, providedSignature] = parts
      const expectedSignature = crypto
        .createHmac('sha256', this.getSecret())
        .update(encodedPayload)
        .digest('hex')

      // Constant-time comparison
      const providedBuf = Buffer.from(providedSignature, 'hex')
      const expectedBuf = Buffer.from(expectedSignature, 'hex')

      if (
        providedBuf.length !== expectedBuf.length ||
        !crypto.timingSafeEqual(providedBuf, expectedBuf)
      ) {
        return false
      }

      const decodedJson = Buffer.from(encodedPayload, 'base64url').toString('utf8')
      const payload: RegistrationContactPayload = JSON.parse(decodedJson)

      const normalizedExpected = this.normalizeContact(contact, type)
      if (payload.contact !== normalizedExpected) {
        return false
      }

      if (payload.type !== type) {
        return false
      }

      const now = Date.now()
      if (typeof payload.timestamp !== 'number') {
        return false
      }

      if (now - payload.timestamp > this.EXPIRY_MS) {
        return false // Expired (> 30 mins)
      }

      // Reject tokens with timestamp more than 1 minute in the future
      if (payload.timestamp > now + 60_000) {
        return false
      }

      return true
    } catch {
      return false
    }
  }

  /**
   * Instance-method aliases for dependency-injected consumers
   */
  generateToken(contact: string, type: 'email' | 'mobile', customTimestamp?: number): string {
    return RegistrationContactTokenService.generateToken(contact, type, customTimestamp)
  }

  verifyToken(token: string, contact: string, type: 'email' | 'mobile'): boolean {
    return RegistrationContactTokenService.verifyToken(token, contact, type)
  }

  verify(token: string, contact: string, type: 'email' | 'mobile'): boolean {
    return RegistrationContactTokenService.verifyToken(token, contact, type)
  }
}
