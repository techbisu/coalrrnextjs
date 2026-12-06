import { createSession } from '@/lib/auth'
import { createCitizenSession, findCitizenByMobile } from '@/lib/citizen-auth'
import { adminUserRepository } from '@/infrastructure/di/Container'
import { ok, badRequest, serverError } from '../../_lib'
import type { NextRequest } from 'next/server'
import { verifyOTP } from '@/lib/otp'
import { z } from 'zod'
import { authRateLimiter, getClientIdentifier } from '@/infrastructure/security'

const VerifyOTPSchema = z.object({
  sessionId: z.string(),
  otp: z.string().regex(/^\d{6}$/, 'OTP must be exactly 6 digits'),
})

export async function POST(req: NextRequest) {
  // Rate limit: 10 req/min per IP, fail-closed (OTP brute-force protection)
  const rl = authRateLimiter.check(getClientIdentifier(req))
  if (!rl.allowed) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rl.retryAfter ?? 60), 'X-RateLimit-Limit': '10', 'X-RateLimit-Remaining': '0' },
    })
  }
  try {
    const body = await req.json()
    const parsed = VerifyOTPSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
    }

    const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined
    const userAgent = req.headers.get('user-agent') || undefined
    const verification = await verifyOTP(parsed.data.sessionId, parsed.data.otp, { ipAddress, userAgent })

    if (!verification.success || !verification.session) {
      return badRequest(verification.error || 'Invalid OTP')
    }

    // 1. Employee ECL Login (user_id is present)
    if (verification.session.user_id) {
      const user = await adminUserRepository.findById(verification.session.user_id)
      if (!user) return badRequest('User not found')

      const authUser = await createSession(user.id.toString())

      return ok({
        user: {
          id: authUser.id,
          name: authUser.name,
          tenant_id: authUser.tenant_id,
          email: authUser.email,
          designation: authUser.designation,
        },
        message: `Welcome back, ${authUser.name}`,
      })
    }

    // 2. Public Citizen Login (contact_value holds verified mobile)
    const verifiedMobile = verification.session.contact_value
    if (!verifiedMobile) {
      return badRequest('No contact found in OTP session')
    }

    // Find citizen in citizen.account matching verified mobile
    const matchedCitizen = await findCitizenByMobile(verifiedMobile)

    if (!matchedCitizen) {
      return ok({
        requireRegister: true,
        verified_mobile: verifiedMobile,
        message: 'Mobile verified. Please complete your registration.',
      })
    }

    await createCitizenSession(matchedCitizen.id)

    return ok({
      user: {
        id: matchedCitizen.id,
        name: matchedCitizen.full_name,
        tenant_id: 'public',
        mobile: verifiedMobile,
        roles: ['citizen'],
      },
      message: `Welcome back, ${matchedCitizen.full_name}`,
    })
  } catch (e) {
    return serverError('OTP Verification failed', e instanceof Error ? e.message : String(e))
  }
}
