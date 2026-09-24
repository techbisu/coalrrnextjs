import { db } from '@/lib/db'
import { createSession } from '@/lib/auth'
import { createCitizenSession } from '@/lib/citizen-auth'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { ok, badRequest, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { verifyOTP } from '@/lib/otp'
import { authRateLimiter, getClientIdentifier } from '@/infrastructure/security'

export async function POST(req: NextRequest) {
  // Rate limit: 5 req/min per IP, fail-closed (OTP brute-force protection)
  const rl = authRateLimiter.check(getClientIdentifier(req))
  if (!rl.allowed) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rl.retryAfter ?? 60), 'X-RateLimit-Limit': '5', 'X-RateLimit-Remaining': '0' },
    })
  }
  try {
    const body = await readJson<{ sessionId?: string; otp?: string }>(req)

    if (!body?.sessionId || !body?.otp) {
      return badRequest('sessionId and otp are required')
    }

    if (!/^\d{6}$/.test(body.otp)) {
      return badRequest('OTP must be exactly 6 digits')
    }

    const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined
    const userAgent = req.headers.get('user-agent') || undefined
    const verification = await verifyOTP(body.sessionId, body.otp, { ipAddress, userAgent })

    if (!verification.success || !verification.session) {
      return badRequest(verification.error || 'Invalid OTP')
    }

    // 1. Employee ECL Login (user_id is present)
    if (verification.session.user_id) {
      const user = await db.user.findUnique({ where: { id: verification.session.user_id } })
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

    // Find citizen in citizen.account matching decrypted mobile
    const allCitizens = await db.citizen_account.findMany({
      where: { status: 'ACTIVE' },
    })

    const matchedCitizen = allCitizens.find((c) => {
      if (!c.mobile_number_enc) return false
      try {
        const dec = IdentityCryptoService.decrypt(c.mobile_number_enc)
        return dec === verifiedMobile
      } catch {
        return false
      }
    })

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

