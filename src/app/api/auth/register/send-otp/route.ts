// POST /api/auth/register/send-otp — Request OTP for ECL Employee Registration (Email or Mobile)
import { db } from '@/lib/db'
import { generateAndSendOTP } from '@/lib/otp'
import { ok, badRequest, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { authRateLimiter, getClientIdentifier } from '@/infrastructure/security'
import { validateCaptchaUseCase } from '@/infrastructure/di/modules/captcha.di'

const SendOtpSchema = z.object({
  contact: z.string().trim().min(1, 'Contact value is required'),
  type: z.enum(['email', 'mobile']),
  captcha_id: z.string().min(1, 'CAPTCHA ID is required'),
  captcha_solution: z.string().min(1, 'CAPTCHA solution is required'),
})

export async function POST(req: NextRequest) {
  // Rate limit: 10 req/min per IP, fail-closed (OTP flood / SMS bombing protection)
  const rl = authRateLimiter.check(getClientIdentifier(req))
  if (!rl.allowed) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rl.retryAfter ?? 60), 'X-RateLimit-Limit': '10', 'X-RateLimit-Remaining': '0' },
    })
  }
  try {
    const body = await req.json()
    const parsed = SendOtpSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
    }

    // CAPTCHA validation before OTP issuance
    const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined
    const captchaRes = await validateCaptchaUseCase.execute(
      parsed.data.captcha_id,
      parsed.data.captcha_solution,
      ipAddress
    )
    if (!captchaRes.valid) {
      return badRequest(captchaRes.reason || 'Invalid or expired CAPTCHA')
    }

    const { contact, type } = parsed.data
    let normalizedContact = contact

    if (type === 'email') {
      const emailValidation = z.string().email().safeParse(contact)
      if (!emailValidation.success) {
        return badRequest('Invalid email format')
      }
      normalizedContact = contact.toLowerCase()

      // Check if already in use by an active or verified user in public.user
      const existingUser = await db.user.findFirst({
        where: {
          email: { equals: normalizedContact, mode: 'insensitive' },
          OR: [
            { is_active: true },
            { verified_at: { not: null } },
          ],
        },
      })

      if (existingUser) {
        return badRequest('This email address is already in use by an active or verified employee account. Please proceed to login.')
      }
    } else {
      const digits = contact.replace(/\D/g, '')
      if (digits.length !== 10) {
        return badRequest('Mobile number must be exactly 10 digits')
      }
      normalizedContact = digits

      // Check if already in use by an active or verified user in public.user
      const existingUser = await db.user.findFirst({
        where: {
          mobile: normalizedContact,
          OR: [
            { is_active: true },
            { verified_at: { not: null } },
          ],
        },
      })

      if (existingUser) {
        return badRequest('This mobile number is already in use by an active or verified employee account. Please proceed to login.')
      }
    }

    const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined
    const userAgent = req.headers.get('user-agent') || undefined

    const purpose = type === 'email' ? 'REGISTRATION_EMAIL' : 'REGISTRATION_MOBILE'
    const result = await generateAndSendOTP(
      null,
      'ecl-registration',
      normalizedContact,
      purpose,
      { ipAddress, userAgent }
    )

    return ok({
      success: true,
      sessionId: result.sessionId,
      devOtp: result.devOtp,
      message: `OTP sent successfully to your ${type}.`,
    })
  } catch (e) {
    return serverError('Failed to send OTP', e instanceof Error ? e.message : String(e))
  }
}
