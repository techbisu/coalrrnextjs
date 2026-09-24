// POST /api/citizen/auth/verify — verify OTP, bind PAN↔mobile KYC, open a citizen session
import { NextResponse } from 'next/server'
import { badRequest, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { verifyOTP } from '@/lib/otp'
import { db } from '@/lib/db'
import { bindCitizenAccount, createCitizenSessionToken, findCitizenByMobile } from '@/lib/citizen-auth'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

/** Helper: attach session cookies onto a NextResponse object (Route Handler safe). */
function attachSessionCookies(
  response: NextResponse,
  sess: Awaited<ReturnType<typeof createCitizenSessionToken>>
): NextResponse {
  response.cookies.set(sess.cookieName, sess.token, sess.cookieOpts)
  response.cookies.set(sess.timestampCookieName, Date.now().toString(), sess.cookieOpts)
  return response
}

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

    const pan = body.pan_number?.trim().toUpperCase()

    // Check OTP session state
    const dbSession = await db.otp_session.findUnique({
      where: { id: body.sessionId },
    })

    if (!dbSession) {
      return badRequest('Invalid OTP session')
    }

    let verifiedMobile: string | undefined

    if (dbSession.is_used) {
      // If already verified recently (within last 15 minutes) and submitting PAN KYC:
      const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000)
      if (dbSession.updt_ts > fifteenMinsAgo && pan && dbSession.contact_value) {
        verifiedMobile = dbSession.contact_value
      } else {
        return badRequest('OTP has already been used or expired. Please request a new OTP.')
      }
    } else {
      const result = await verifyOTP(body.sessionId, body.otp.trim())
      if (!result.success) {
        return badRequest(result.error || 'OTP verification failed')
      }
      verifiedMobile = result.session?.contact_value
    }

    if (!verifiedMobile) {
      return badRequest('OTP session has no bound contact — restart login')
    }

    // CASE 1: Standard OTP verification (Step 1.2) without PAN provided yet
    if (!pan) {
      // Check if this mobile already belongs to an active registered citizen
      let account = await findCitizenByMobile(verifiedMobile)
      if (!account) {
        // Auto-provision an active citizen account for this verified mobile
        const mobileHash = IdentityCryptoService.hashPAN('MOBILE:' + verifiedMobile)!
        const mobileEnc = IdentityCryptoService.encrypt(verifiedMobile)
        account = await db.account.create({
          data: {
            pan_hash: mobileHash,
            mobile_number_enc: mobileEnc,
            full_name: 'Citizen (' + verifiedMobile.slice(-4) + ')',
            kyc_status: 'PENDING',
            status: 'ACTIVE',
            updt_by: 'citizen-portal',
          } as any,
        })
      }

      // Create session token (DB-only) then apply cookies on response
      const sess = await createCitizenSessionToken(account.id)
      const response = NextResponse.json({
        success: true,
        kyc_required: false,
        citizen: {
          id: account.id,
          pan_hash: account.pan_hash,
          kyc_status: account.kyc_status,
          full_name: account.full_name,
        },
      })
      return attachSessionCookies(response, sess)
    }

    // CASE 2: KYC registration / binding with PAN provided (Step 3)
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
      return badRequest('Valid 10-digit PAN format (e.g. ABCDE1234F) is required')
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

    // Create session token (DB-only) then apply cookies on response
    const sess = await createCitizenSessionToken(binding.account.id)
    const response = NextResponse.json({
      success: true,
      kyc_required: false,
      citizen: {
        id: binding.account.id,
        pan_hash: binding.account.pan_hash,
        kyc_status: binding.account.kyc_status,
      },
    })
    return attachSessionCookies(response, sess)
  } catch (e) {
    return serverError('Failed to verify OTP', e instanceof Error ? e.message : String(e))
  }
}
