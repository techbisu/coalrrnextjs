// POST /api/citizen/auth/verify — verify OTP, bind PAN↔mobile KYC, open a citizen session
import { badRequest, ok, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { verifyOTP } from '@/lib/otp'
import { bindCitizenAccount, createCitizenSession } from '@/lib/citizen-auth'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export async function POST(req: NextRequest) {
  try {
    const body = await readJson<{
      sessionId?: string
      otp?: string
      pan_number?: string
      full_name?: string
      father_husband_name?: string
      gender?: string
      dob?: string
      consent_text?: string
    }>(req)

    if (!body?.sessionId || !body?.otp) {
      return badRequest('sessionId and otp are required')
    }

    const result = await verifyOTP(body.sessionId, body.otp.trim())
    if (!result.success) {
      return badRequest(result.error || 'OTP verification failed')
    }

    // The OTP was bound to a contact_value at request time — that mobile is now PROVEN.
    const verifiedMobile = result.session?.contact_value
    if (!verifiedMobile) {
      return badRequest('OTP session has no bound contact — restart login')
    }

    // KYC binding: PAN identifies the citizen; the verified mobile proves control.
    const pan = body.pan_number?.trim().toUpperCase()
    if (!pan) {
      return ok({
        success: true,
        kyc_required: true,
        verified_mobile: verifiedMobile,
        mobile_masked: verifiedMobile.length >= 10
          ? `+91 ******${verifiedMobile.slice(-4)}`
          : verifiedMobile,
      })
    }

    const binding = await bindCitizenAccount({
      panNumber: pan,
      verifiedMobile,
      fullName: body.full_name?.trim() || '',
      fatherHusbandName: body.father_husband_name?.trim() || undefined,
      gender: body.gender?.trim() || undefined,
      dateOfBirth: body.dob?.trim() || undefined,
      consentText: body.consent_text || undefined,
    })
    if (!binding.account) {
      return badRequest(binding.error || 'KYC binding failed')
    }

    await createCitizenSession(binding.account.id)

    return ok({
      success: true,
      kyc_required: false,
      citizen: {
        id: binding.account.id,
        pan_hash: binding.account.pan_hash,
        kyc_status: binding.account.kyc_status,
      },
    })
  } catch (e) {
    return serverError('Failed to verify OTP', e instanceof Error ? e.message : String(e))
  }
}
