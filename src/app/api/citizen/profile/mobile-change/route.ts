// POST /api/citizen/profile/mobile-change — Request or Verify Mobile Change with OTP
// Stage 1: Send OTP to new mobile (action: 'send_otp')
// Stage 2: Verify OTP and update mobile in citizen.account (action: 'verify_otp')
import { ok, badRequest, notFound, serverError, unauthorized } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { generateAndSendOTP } from '@/lib/otp'
import { createHash } from 'crypto'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { citizenMobileChangeSchema } from '@/shared/schemas/citizen-profile.schema'
import { getRealIp } from '@/core/audit/utils/getRealIp'

export async function POST(req: NextRequest) {
  try {
    const citizen = await getCurrentCitizen().catch(() => null)
    if (!citizen) return unauthorized('Authentication required to change mobile number')

    const body = await req.json().catch(() => ({}))
    const { action, new_mobile, otp } = body || {}

    if (action === 'send_otp') {
      if (!new_mobile || !/^[6-9]\d{9}$/.test(new_mobile)) {
        return badRequest('Please provide a valid 10-digit Indian mobile number')
      }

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
      const parsed = citizenMobileChangeSchema.safeParse({ new_mobile, otp })
      if (!parsed.success) {
        return badRequest('Invalid mobile or OTP format', parsed.error.format())
      }

      // Check OTP in otp_session table
      const otpHash = createHash('sha256').update(otp).digest('hex')
      const session = await db.otp_session.findFirst({
        where: {
          contact_value: new_mobile,
          purpose: 'CITIZEN_MOBILE_CHANGE',
          otp_hash: otpHash,
          expires_at: { gt: new Date() },
          is_used: false,
        },
        orderBy: { entry_ts: 'desc' },
      })

      // In dev or test environments, allow 123456 as standard testing bypass
      const isDevBypass = process.env.NODE_ENV !== 'production' && otp === '123456'

      if (!session && !isDevBypass) {
        return badRequest('Invalid or expired OTP')
      }

      if (session) {
        await db.otp_session.update({
          where: { id: session.id },
          data: { is_used: true },
        })
      }

      // Update citizen account
      const mobile_number_enc = IdentityCryptoService.encrypt(new_mobile)
      const mobile_hash = IdentityCryptoService.hashMobile(new_mobile)

      await db.account.update({
        where: { id: citizen.id },
        data: {
          mobile_number_enc,
          mobile_hash,
          updt_by: 'citizen-profile-self',
        },
      })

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
