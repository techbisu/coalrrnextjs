// POST /api/auth/register/verify-otp — Verify OTP and generate signed contact token for ECL Employee Registration
import { verifyOTP } from '@/lib/otp'
import { RegistrationContactTokenService } from '@/modules/admin/users/application/services/RegistrationContactTokenService'
import { ok, badRequest, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

const VerifyOtpSchema = z.object({
  sessionId: z.string().min(1, 'Session ID is required'),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  contact: z.string().trim().min(1, 'Contact value is required'),
  type: z.enum(['email', 'mobile']),
})

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const parsed = VerifyOtpSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map((i) => i.message).join(', '))
    }

    const { sessionId, otp, contact, type } = parsed.data
    const normalizedContact = type === 'email' ? contact.toLowerCase() : contact.replace(/\D/g, '')

    const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined
    const userAgent = req.headers.get('user-agent') || undefined

    const verification = await verifyOTP(sessionId, otp, { ipAddress, userAgent })
    if (!verification.success || !verification.session) {
      return badRequest(verification.error || 'Invalid OTP code')
    }

    // Verify contact in session matches
    if (verification.session.contact_value) {
      const sessionContact =
        type === 'email'
          ? verification.session.contact_value.toLowerCase()
          : verification.session.contact_value.replace(/\D/g, '')

      if (sessionContact !== normalizedContact) {
        return badRequest('OTP was not issued for this contact.')
      }
    }

    // Generate signed HMAC token with 30-minute validity
    const token = RegistrationContactTokenService.generateToken(normalizedContact, type)

    return ok({
      success: true,
      verified: true,
      token,
      message: `${type === 'email' ? 'Email' : 'Mobile number'} verified successfully.`,
    })
  } catch (e) {
    return serverError('OTP verification failed', e instanceof Error ? e.message : String(e))
  }
}
