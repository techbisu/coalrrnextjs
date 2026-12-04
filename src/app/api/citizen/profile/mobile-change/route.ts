// POST /api/citizen/profile/mobile-change — Request or Verify Mobile Change with OTP
// Stage 1: Send OTP to new mobile (action: 'send_otp')
// Stage 2: Verify OTP and update mobile in citizen.account (action: 'verify_otp')
import { ok, badRequest, serverError, unauthorized, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { generateAndSendOTP, verifyOTP } from '@/lib/otp'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import {
  citizenMobileChangeSendOtpSchema,
  citizenMobileChangeVerifyOtpSchema,
} from '@/shared/schemas/citizen-profile.schema'
import { getRealIp } from '@/core/audit/utils/getRealIp'
import { Container } from '@/core/di/Container'

export async function POST(req: NextRequest) {
  try {
    const citizen = await getCurrentCitizen().catch((err) => {
      console.warn('[POST /api/citizen/profile/mobile-change] Failed to resolve citizen session:', err)
      return null
    })
    if (!citizen) return unauthorized('Authentication required to change mobile number')

    const body = await readJson<Record<string, unknown>>(req)
    if (!body || typeof body !== 'object') {
      return badRequest('Request payload is required')
    }

    const action = body.action

    if (action === 'send_otp') {
      const parsed = citizenMobileChangeSendOtpSchema.safeParse(body)
      if (!parsed.success) {
        return badRequest('Please provide a valid 10-digit Indian mobile number', parsed.error.format())
      }

      const { new_mobile } = parsed.data
      const ip = (await getRealIp()) || undefined
      await generateAndSendOTP(
        null,
        'citizen_profile',
        new_mobile,
        'CITIZEN_MOBILE_CHANGE',
        { ipAddress: ip }
      )

      return ok({
        success: true,
        message: `OTP sent successfully to +91 ${new_mobile.slice(0, 2)}••••••${new_mobile.slice(-2)}`,
      })
    }

    if (action === 'verify_otp') {
      const parsed = citizenMobileChangeVerifyOtpSchema.safeParse(body)
      if (!parsed.success) {
        return badRequest('Invalid mobile or OTP format', parsed.error.format())
      }

      const { new_mobile, otp } = parsed.data
      const ip = (await getRealIp()) || undefined

      const otpSession = await db.otp_session.findFirst({
        where: {
          contact_value: new_mobile,
          purpose: 'CITIZEN_MOBILE_CHANGE',
          expires_at: { gt: new Date() },
          is_used: false,
        },
        orderBy: { entry_ts: 'desc' },
      })

      if (!otpSession) {
        return badRequest('Invalid or expired OTP')
      }

      const otpResult = await verifyOTP(otpSession.id, otp, { ipAddress: ip })
      if (!otpResult.success) {
        return badRequest(otpResult.error || 'Invalid or expired OTP')
      }

      const mobile_number_enc = IdentityCryptoService.encrypt(new_mobile)
      if (!mobile_number_enc) {
        return serverError('Failed to encrypt mobile number')
      }
      const mobile_hash = IdentityCryptoService.hashMobile(new_mobile)
      if (!mobile_hash) {
        return serverError('Failed to hash mobile number')
      }

      if (Container.citizenRepository.isMobileHashRegisteredToOther) {
        const collision = await Container.citizenRepository.isMobileHashRegisteredToOther(
          mobile_hash,
          citizen.id
        )
        if (collision) {
          return badRequest('This mobile number is already registered to another citizen account')
        }
      }

      if (Container.citizenRepository.updateAccountMobile) {
        await Container.citizenRepository.updateAccountMobile({
          citizenId: citizen.id,
          mobileNumberEnc: mobile_number_enc,
          mobileHash: mobile_hash,
          updtBy: 'citizen-profile-self',
        })
      }

      try {
        await Container.auditService.logCustomAction({
          activity: 'Citizen updated registered mobile number',
          userId: citizen.id,
          ipAddress: ip,
        })
      } catch (auditErr) {
        console.warn('[POST /api/citizen/profile/mobile-change] Non-fatal audit logging failure:', auditErr)
      }

      return ok({
        success: true,
        message: 'Registered mobile number updated successfully',
      })
    }

    return badRequest('Invalid action specified (must be send_otp or verify_otp)')
  } catch (err: any) {
    console.error('[POST /api/citizen/profile/mobile-change] Error:', err)
    return serverError('Failed to process mobile update request', err.message)
  }
}
