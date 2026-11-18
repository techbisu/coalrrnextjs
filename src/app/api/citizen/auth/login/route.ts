// POST /api/citizen/auth/login — request an OTP for the citizen portal (mobile-first)
// The citizen enters PAN + mobile; we only confirm the OTP was dispatched.
// Identity binding happens at verify-time (after the mobile is proven).
import { badRequest, ok, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { generateAndSendOTP } from '@/lib/otp'
import { getRealIp } from '@/core/audit/utils/getRealIp'
import { headers } from 'next/headers'
import { findCitizenByMobile } from '@/lib/citizen-auth'
import { z } from 'zod'

const CitizenLoginSchema = z.object({
  mobile: z.string().regex(/^\d{10}$/, 'A valid 10-digit mobile number is required'),
  mode: z.enum(['login', 'register']).optional(),
})

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const parsed = CitizenLoginSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
    }

    const mobile = parsed.data.mobile.trim()
    const digits = mobile.replace(/\D/g, '')

    const mode = parsed.data.mode ?? 'login'

    // Check if the mobile number is already registered in citizen accounts
    const registered = await findCitizenByMobile(digits)

    // Rule: First register, then login. Unregistered citizens cannot log in.
    if (mode === 'login' && !registered) {
      return badRequest('Mobile number is not registered. Please register your account first.')
    }

    if (mode === 'register' && registered) {
      return badRequest('Mobile number is already registered. Please proceed to login.')
    }

    const h = await headers()
    const result = await generateAndSendOTP(
      null, // no employee user — citizen OTP rides contact_value only
      'citizen-portal',
      digits,
      mode === 'register' ? 'CITIZEN_REGISTER' : 'CITIZEN_LOGIN',
      { ipAddress: (await getRealIp()) ?? undefined, userAgent: h.get('user-agent') ?? undefined }
    )

    return ok({
      success: true,
      sessionId: result.sessionId,
      devOtp: result.devOtp,
      isRegistered: Boolean(registered),
      message: registered
        ? 'OTP sent to your registered mobile number.'
        : 'OTP sent to your mobile number. Proceed to verify and complete registration.',
    })
  } catch (e) {
    return serverError('Failed to send OTP', e instanceof Error ? e.message : String(e))
  }
}
