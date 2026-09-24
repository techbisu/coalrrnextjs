// POST /api/citizen/auth/login — request an OTP for the citizen portal (mobile-first)
// The citizen enters PAN + mobile; we only confirm the OTP was dispatched.
// Identity binding happens at verify-time (after the mobile is proven).
import { badRequest, ok, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { generateAndSendOTP } from '@/lib/otp'
import { getRealIp } from '@/core/audit/utils/getRealIp'
import { headers } from 'next/headers'
import { findCitizenByMobile } from '@/lib/citizen-auth'

export async function POST(req: NextRequest) {
  try {
    const body = await readJson<{ mobile?: string; mode?: 'login' | 'register' }>(req)
    const mobile = body?.mobile?.trim()
    const digits = mobile?.replace(/\D/g, '')

    if (!digits || digits.length < 10) {
      return badRequest('A valid mobile number is required')
    }

    // Check if the mobile number is already registered
    const registered = await findCitizenByMobile(digits)
    if (body?.mode === 'login' && !registered) {
      return badRequest('Mobile number is not registered. Please register your account first.')
    }

    const h = await headers()
    const result = await generateAndSendOTP(
      null, // no employee user — citizen OTP rides contact_value only
      'citizen-portal',
      digits,
      'CITIZEN_LOGIN',
      { ipAddress: (await getRealIp()) ?? undefined, userAgent: h.get('user-agent') ?? undefined }
    )

    return ok({
      success: true,
      sessionId: result.sessionId,
      devOtp: result.devOtp,
      isRegistered: Boolean(registered),
      message: registered
        ? 'OTP sent to your registered mobile number.'
        : 'OTP sent to your mobile number. Proceed to verify and register.',
    })
  } catch (e) {
    return serverError('Failed to send OTP', e instanceof Error ? e.message : String(e))
  }
}
