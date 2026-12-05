// POST /api/auth/register — Public citizen registration (Mobile + OTP -> PAN + DOB)
import { db } from '@/lib/db'
import { bindCitizenAccount, createCitizenSessionToken } from '@/lib/citizen-auth'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { verifyOTP } from '@/lib/otp'
import { ok, badRequest, serverError } from '../../_lib'
import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { authRateLimiter, getClientIdentifier } from '@/infrastructure/security'
import { validateCaptchaUseCase } from '@/infrastructure/di/modules/captcha.di'

const RegisterSchema = z.object({
  pan_number: z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Valid 10-digit PAN format (e.g. ABCDE1234F) is required'),
  dob: z.string().optional(),
  name: z.string().min(1),
  father_husband_name: z.string().optional(),
  gender: z.string().optional(),
  mobile: z.string().regex(/^\d{10}$/, 'Mobile must be 10 digits'),
  otp: z.string().min(1),
  sessionId: z.string().min(1),
  consent_text: z.string().optional(),
  captcha_id: z.string().min(1, 'CAPTCHA ID is required'),
  captcha_solution: z.string().min(1, 'CAPTCHA solution is required'),
})

export async function POST(req: NextRequest) {
  // Rate limit: 5 req/min per IP, fail-closed (registration spam protection)
  const rl = authRateLimiter.check(getClientIdentifier(req))
  if (!rl.allowed) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rl.retryAfter ?? 60), 'X-RateLimit-Limit': '5', 'X-RateLimit-Remaining': '0' },
    })
  }
  try {
    const body = await req.json()
    const parsed = RegisterSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
    }

    // CAPTCHA validation before account creation
    const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined
    const captchaRes = await validateCaptchaUseCase.execute(
      parsed.data.captcha_id,
      parsed.data.captcha_solution,
      ipAddress
    )
    if (!captchaRes.valid) {
      return badRequest(captchaRes.reason || 'Invalid or expired CAPTCHA')
    }

    const { pan_number, dob, name, father_husband_name, gender, mobile, otp, sessionId, consent_text } = parsed.data

    const mobileDigits = mobile.replace(/\D/g, '')

    const pan = pan_number.trim().toUpperCase()
    const pan_hash = IdentityCryptoService.hashPAN(pan)!

    const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined
    const userAgent = req.headers.get('user-agent') || undefined

    const verification = await verifyOTP(sessionId, otp, { ipAddress, userAgent })
    if (!verification.success || !verification.session) {
      return badRequest(verification.error || 'Invalid OTP')
    }

    if (verification.session.contact_value !== mobileDigits) {
      return badRequest('OTP was not issued for this mobile number')
    }

    // Check if PAN already registered and active in citizen.account
    const existingCitizen = await db.account.findUnique({ where: { pan_hash } })
    if (existingCitizen && existingCitizen.status === 'ACTIVE' && existingCitizen.kyc_status === 'VERIFIED') {
      return badRequest('This PAN is already registered. Please log in with your verified mobile number.')
    }

    // 1. Create or bind citizen.account and record DPDP consent in citizen schema
    const binding = await bindCitizenAccount({
      panNumber: pan,
      verifiedMobile: mobileDigits,
      fullName: name.trim(),
      fatherHusbandName: father_husband_name?.trim() || undefined,
      gender: gender?.trim() || undefined,
      dateOfBirth: dob?.trim() || undefined,
      consentText: consent_text || 'I confirm that the provided name, father/husband name, gender, PAN, DOB and mobile details are accurate and belong to me as per official records.',
    })

    if (!binding.account) {
      return badRequest(binding.error || 'Failed to register Citizen account')
    }

    // 2. Open dedicated citizen realm session (stored in citizen.session + coalrr_citizen_session cookie)
    const sess = await createCitizenSessionToken(binding.account.id)

    const response = ok(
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
    response.cookies.set(sess.cookieName, sess.token, sess.cookieOpts)
    response.cookies.set(sess.timestampCookieName, Date.now().toString(), sess.cookieOpts)
    return response
  } catch (e) {
    return serverError('Registration failed', e instanceof Error ? e.message : String(e))
  }
}
