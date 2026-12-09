// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { POST as sendOtpPost } from '@/app/api/auth/register/send-otp/route'
import { POST as verifyOtpPost } from '@/app/api/auth/register/verify-otp/route'
import { eclSendOtpSchema, eclVerifyOtpSchema } from '@/shared/schemas/ecl-registration.schema'
import { db } from '@/lib/db'
import { generateAndSendOTP, verifyOTP } from '@/lib/otp'
import { validateCaptchaUseCase } from '@/infrastructure/di/modules/captcha.di'
import { authRateLimiter } from '@/infrastructure/security'

vi.mock('@/lib/db', () => ({
  db: {
    user: {
      findFirst: vi.fn(),
    },
  },
}))

vi.mock('@/lib/otp', () => ({
  generateAndSendOTP: vi.fn(),
  verifyOTP: vi.fn(),
}))

vi.mock('@/infrastructure/di/modules/captcha.di', () => ({
  validateCaptchaUseCase: {
    execute: vi.fn(),
  },
}))

vi.mock('@/infrastructure/security', () => ({
  authRateLimiter: {
    check: vi.fn(() => ({ allowed: true })),
  },
  getClientIdentifier: vi.fn(() => '127.0.0.1'),
}))

describe('ECL Self-Registration OTP Routes & Schemas', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(authRateLimiter.check).mockReturnValue({ allowed: true } as any)
  })

  function createRequest(url: string, body: unknown): NextRequest {
    return new NextRequest(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  }

  describe('eclSendOtpSchema & POST /api/auth/register/send-otp', () => {
    it('rejects payloads missing captcha_id and captcha_solution with clear validation errors', async () => {
      const parsed = eclSendOtpSchema.safeParse({
        contact: 'officer@easterncoal.gov.in',
        type: 'email',
      })
      expect(parsed.success).toBe(false)

      const req = createRequest('http://localhost:3000/api/auth/register/send-otp', {
        contact: 'officer@easterncoal.gov.in',
        type: 'email',
      })
      const res = await sendOtpPost(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toBe('Invalid request body: CAPTCHA ID is required, CAPTCHA solution is required')
      expect(validateCaptchaUseCase.execute).not.toHaveBeenCalled()
    })

    it('rejects request when CAPTCHA validation fails', async () => {
      vi.mocked(validateCaptchaUseCase.execute).mockResolvedValue({
        valid: false,
        reason: 'Incorrect answer',
      })

      const req = createRequest('http://localhost:3000/api/auth/register/send-otp', {
        contact: 'officer@easterncoal.gov.in',
        type: 'email',
        captcha_id: 'captcha-1',
        captcha_solution: 'wrong',
      })
      const res = await sendOtpPost(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toBe('Incorrect answer')
      expect(generateAndSendOTP).not.toHaveBeenCalled()
    })

    it('sends email OTP when CAPTCHA and unused email pass validation', async () => {
      vi.mocked(validateCaptchaUseCase.execute).mockResolvedValue({ valid: true })
      vi.mocked(db.user.findFirst).mockResolvedValue(null)
      vi.mocked(generateAndSendOTP).mockResolvedValue({
        sessionId: 'otp-session-email-1',
        devOtp: '123456',
      })

      const req = createRequest('http://localhost:3000/api/auth/register/send-otp', {
        contact: 'Officer@EasternCoal.gov.in',
        type: 'email',
        captcha_id: 'captcha-1',
        captcha_solution: '42',
      })
      const res = await sendOtpPost(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.sessionId).toBe('otp-session-email-1')
      expect(validateCaptchaUseCase.execute).toHaveBeenCalledWith('captcha-1', '42', undefined)
      expect(generateAndSendOTP).toHaveBeenCalledWith(
        null,
        'ecl-registration',
        'officer@easterncoal.gov.in',
        'REGISTRATION_EMAIL',
        { ipAddress: undefined, userAgent: undefined }
      )
    })

    it('sends mobile OTP when CAPTCHA and unused 10-digit mobile pass validation', async () => {
      vi.mocked(validateCaptchaUseCase.execute).mockResolvedValue({ valid: true })
      vi.mocked(db.user.findFirst).mockResolvedValue(null)
      vi.mocked(generateAndSendOTP).mockResolvedValue({
        sessionId: 'otp-session-mobile-1',
        devOtp: '654321',
      })

      const req = createRequest('http://localhost:3000/api/auth/register/send-otp', {
        contact: '9876543210',
        type: 'mobile',
        captcha_id: 'captcha-2',
        captcha_solution: '15',
      })
      const res = await sendOtpPost(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.sessionId).toBe('otp-session-mobile-1')
      expect(generateAndSendOTP).toHaveBeenCalledWith(
        null,
        'ecl-registration',
        '9876543210',
        'REGISTRATION_MOBILE',
        { ipAddress: undefined, userAgent: undefined }
      )
    })

    it('rejects email already bound to an active or verified account', async () => {
      vi.mocked(validateCaptchaUseCase.execute).mockResolvedValue({ valid: true })
      vi.mocked(db.user.findFirst).mockResolvedValue({ user_id: 10 } as any)

      const req = createRequest('http://localhost:3000/api/auth/register/send-otp', {
        contact: 'existing@easterncoal.gov.in',
        type: 'email',
        captcha_id: 'captcha-3',
        captcha_solution: '9',
      })
      const res = await sendOtpPost(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('already in use')
      expect(generateAndSendOTP).not.toHaveBeenCalled()
    })
  })

  describe('eclVerifyOtpSchema & POST /api/auth/register/verify-otp', () => {
    it('validates and verifies email OTP and issues signed contact token', async () => {
      const payload = {
        sessionId: 'otp-session-email-1',
        otp: '123456',
        contact: 'officer@easterncoal.gov.in',
        type: 'email' as const,
      }
      expect(eclVerifyOtpSchema.safeParse(payload).success).toBe(true)

      vi.mocked(verifyOTP).mockResolvedValue({
        success: true,
        session: { contact_value: 'officer@easterncoal.gov.in' },
      })

      const req = createRequest('http://localhost:3000/api/auth/register/verify-otp', payload)
      const res = await verifyOtpPost(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.verified).toBe(true)
      expect(typeof data.token).toBe('string')
      expect(data.token.length).toBeGreaterThan(0)
    })

    it('rejects malformed OTP codes via eclVerifyOtpSchema', async () => {
      const req = createRequest('http://localhost:3000/api/auth/register/verify-otp', {
        sessionId: 'otp-session-email-1',
        otp: '123',
        contact: 'officer@easterncoal.gov.in',
        type: 'email',
      })
      const res = await verifyOtpPost(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toBe('Invalid request body: OTP must be 6 digits')
      expect(verifyOTP).not.toHaveBeenCalled()
    })
  })
})
