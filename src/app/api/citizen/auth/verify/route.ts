// POST /api/citizen/auth/verify — verify OTP, capture DPDP consent, bind PAN↔mobile KYC, open a citizen session
import { NextResponse } from 'next/server'
import { badRequest, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { verifyOTP } from '@/lib/otp'
import { db } from '@/lib/db'
import { bindCitizenAccount, createCitizenSessionToken, findCitizenByMobile } from '@/lib/citizen-auth'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { CitizenVerifyOtpSchema } from '@/shared/schemas/citizen-auth.schema'
import { Container } from '@/core/di/Container'
import { getRealIp } from '@/core/audit/utils/getRealIp'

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
    const rawBody = await readJson<unknown>(req)
    if (!rawBody) {
      return badRequest('Request payload is required')
    }

    const parseResult = CitizenVerifyOtpSchema.safeParse(rawBody)
    if (!parseResult.success) {
      const issue = parseResult.error.issues[0]
      return badRequest(issue?.message || 'Invalid request payload')
    }

    const body = parseResult.data

    if (!body.sessionId && !body.mobile_no) {
      return badRequest('Either sessionId or mobile_no is required')
    }

    const rawPan = body.pan || body.pan_number
    const pan = rawPan?.trim().toUpperCase()

    // Resolve OTP session state
    let dbSession = body.sessionId
      ? await db.otp_session.findUnique({
          where: { id: body.sessionId },
        })
      : null

    if (!dbSession && body.mobile_no) {
      dbSession = await db.otp_session.findFirst({
        where: {
          contact_value: body.mobile_no,
          expires_at: { gt: new Date() },
        },
        orderBy: { entry_ts: 'desc' },
      })
    }

    if (!dbSession) {
      return badRequest('Invalid or expired OTP session')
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
      const result = await verifyOTP(dbSession.id, (body.otp || '').trim())
      if (!result.success) {
        return badRequest(result.error || 'OTP verification failed')
      }
      verifiedMobile = result.session?.contact_value
    }

    if (!verifiedMobile) {
      return badRequest('OTP session has no bound contact — restart login')
    }

    const dpdpConsentAt = new Date()
    const dpdpConsentVersion = body.dpdp_consent_version || '2023.1'

    // CASE 1: Standard OTP verification (Step 1.2 / Login) without PAN provided yet
    if (!pan) {
      const account = await findCitizenByMobile(verifiedMobile)

      // If this was a registration OTP (purpose = CITIZEN_REGISTER) and no account exists yet:
      if (!account && dbSession.purpose === 'CITIZEN_REGISTER') {
        return NextResponse.json({
          success: true,
          kyc_required: true,
          message: 'Mobile verified. Please proceed with PAN & DOB.',
        })
      }

      // If logging in but account is not registered, restrict access
      if (!account) {
        return badRequest('Mobile number is not registered. Please complete registration first.')
      }

      // Record DPDP Act 2023 consent on login verification
      try {
        const ipAddress = await getRealIp()
        const h = await headers()
        await Container.citizenRepository.recordConsent({
          citizen_id: account.id,
          purpose: `DPDP_ACT_2023_v${dpdpConsentVersion}`,
          consent_text:
            body.consent_text ||
            `DPDP Act 2023 Statutory Consent v${dpdpConsentVersion} captured during mobile OTP verification.`,
          ip_address: ipAddress ?? undefined,
          user_agent: h.get('user-agent') ?? undefined,
        }).catch(() => {})
      } catch {
        // Non-blocking consent record
      }

      // Create session token for registered citizen then apply cookies on response
      const sess = await createCitizenSessionToken(account.id)
      const plainPan = account.pan_number_enc ? IdentityCryptoService.decrypt(account.pan_number_enc) : null
      const panLast4 = plainPan ? (IdentityCryptoService.panLast4(plainPan) || '') : ((account as any).pan_last4 || '')

      const response = NextResponse.json({
        success: true,
        kyc_required: false,
        citizen: {
          id: account.id,
          pan_hash: account.pan_hash,
          pan_last4: panLast4,
          pan_number: plainPan,
          mobile: verifiedMobile,
          father_husband_name: (account as any).father_husband_name || null,
          gender: (account as any).gender || null,
          date_of_birth: (account as any).date_of_birth || null,
          kyc_status: account.kyc_status,
          full_name: account.full_name,
          dpdp_consent_at: dpdpConsentAt.toISOString(),
          dpdp_consent_version: dpdpConsentVersion,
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
      dpdpConsentVersion,
    })
    if (!binding.account) {
      return badRequest(binding.error || 'KYC binding failed')
    }

    // Create session token (DB-only) then apply cookies on response
    const sess = await createCitizenSessionToken(binding.account.id)
    const panLast4 = IdentityCryptoService.panLast4(pan) || pan.slice(-4).toUpperCase()

    const response = NextResponse.json({
      success: true,
      kyc_required: false,
      citizen: {
        id: binding.account.id,
        pan_hash: binding.account.pan_hash,
        pan_last4: panLast4,
        pan_number: pan,
        mobile: verifiedMobile,
        father_husband_name: body.father_husband_name?.trim() || null,
        gender: body.gender?.trim() || null,
        date_of_birth: body.dob?.trim() || null,
        kyc_status: binding.account.kyc_status,
        full_name: binding.account.full_name,
        dpdp_consent_at: dpdpConsentAt.toISOString(),
        dpdp_consent_version: dpdpConsentVersion,
      },
    })
    return attachSessionCookies(response, sess)
  } catch (e) {
    return serverError('Failed to verify OTP', e instanceof Error ? e.message : String(e))
  }
}
