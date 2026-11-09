// POST /api/auth/register — Public citizen registration (Mobile + OTP -> PAN + DOB)
import { db } from '@/lib/db'
import { bindCitizenAccount, createCitizenSession } from '@/lib/citizen-auth'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { verifyOTP } from '@/lib/otp'
import { ok, badRequest, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'

export async function POST(req: NextRequest) {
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

    if (!body?.sessionId || !body?.otp) {
      return badRequest('OTP session ID and verification code are required')
    }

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

    const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined
    const userAgent = req.headers.get('user-agent') || undefined

    const verification = await verifyOTP(body.sessionId, body.otp, { ipAddress, userAgent })
    if (!verification.success || !verification.session) {
      return badRequest(verification.error || 'Invalid OTP')
    }

    if (verification.session.contact_value !== mobileDigits) {
      return badRequest('OTP was not issued for this mobile number')
    }

    const pan_hash = IdentityCryptoService.hashPAN(pan)!

    // Check if PAN already registered and active in citizen.account
    const existingCitizen = await db.account.findUnique({ where: { pan_hash } })
    if (existingCitizen && existingCitizen.status === 'ACTIVE' && existingCitizen.kyc_status === 'VERIFIED') {
      return badRequest('This PAN is already registered. Please log in with your verified mobile number.')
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
