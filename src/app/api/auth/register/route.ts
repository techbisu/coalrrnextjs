// POST /api/auth/register — Public citizen registration (Mobile + OTP -> PAN + DOB)
import { db } from '@/lib/db'
import { bindCitizenAccount, createCitizenSession } from '@/lib/citizen-auth'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { ok, badRequest, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authRateLimiter, getClientIdentifier } from '@/infrastructure/security'

export async function POST(req: NextRequest) {
  // Rate limit: 5 req/min per IP, fail-closed (spam registration protection)
  const rl = authRateLimiter.check(getClientIdentifier(req))
  if (!rl.allowed) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rl.retryAfter ?? 60), 'X-RateLimit-Limit': '5', 'X-RateLimit-Remaining': '0' },
    })
  }
  try {
    const body = await readJson<{
      pan_number?: string
      dob?: string
      name?: string
      father_husband_name?: string
      gender?: string
      mobile?: string
      otp?: string
      sessionId?: string
      consent_text?: string
    }>(req)

    if (!body?.mobile || !body.name) {
      return badRequest('Mobile and Name are required')
    }

    const mobileDigits = body.mobile.replace(/\D/g, '')
    if (mobileDigits.length !== 10) {
      return badRequest('Mobile must be 10 digits')
    }

    const pan = body.pan_number?.trim().toUpperCase()
    if (!pan || !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
      return badRequest('Valid 10-digit PAN format (e.g. ABCDE1234F) is required')
    }

    const pan_hash = IdentityCryptoService.hashPAN(pan)!

    // Check if PAN already registered and active in citizen.account
    const existingCitizen = await db.citizen_account.findUnique({ where: { pan_hash } })
    if (existingCitizen && existingCitizen.status === 'ACTIVE' && existingCitizen.kyc_status === 'VERIFIED') {
      // If already active, create session directly
      await createCitizenSession(existingCitizen.id)
      return ok({
        user: {
          id: existingCitizen.id,
          name: existingCitizen.full_name,
          tenant_id: 'public',
          roles: ['citizen'],
        },
        message: 'Account already registered. Logging you in.',
      })
    }

    // 1. Create or bind citizen.account and record DPDP consent in citizen schema
    const binding = await bindCitizenAccount({
      panNumber: pan,
      verifiedMobile: mobileDigits,
      fullName: body.name.trim(),
      fatherHusbandName: body.father_husband_name?.trim() || undefined,
      gender: body.gender?.trim() || undefined,
      dateOfBirth: body.dob?.trim() || undefined,
      consentText: body.consent_text || 'I confirm that the provided name, father/husband name, gender, PAN, DOB and mobile details are accurate and belong to me as per official records.',
    })

    if (!binding.account) {
      return badRequest(binding.error || 'Failed to register Citizen account')
    }

    // 2. Open dedicated citizen realm session (stored in citizen.session + coalrr_citizen_session cookie)
    await createCitizenSession(binding.account.id)

    return ok(
      {
        user: {
          id: binding.account.id,
          name: binding.account.full_name,
          tenant_id: 'public',
          roles: ['citizen'],
        },
        message: 'Registration successful. Welcome to COALRR Citizen Portal.',
      },
      { status: 201 }
    )
  } catch (e) {
    return serverError('Registration failed', e instanceof Error ? e.message : String(e))
  }
}

