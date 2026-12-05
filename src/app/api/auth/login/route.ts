// POST /api/auth/login — Login for ECL (email+password) and citizens (mobile+OTP)
import { createSession } from '@/lib/auth'
import { findCitizenByMobile, createCitizenSessionToken } from '@/lib/citizen-auth'
import { adminUserRepository, systemConfigRepository } from '@/infrastructure/di/Container'
import { authConfig } from '@/core/config/auth.config'
import { ok, badRequest, serverError } from '../../_lib'
import bcrypt from 'bcrypt'
import type { NextRequest } from 'next/server'
import { generateAndSendOTP } from '@/lib/otp'
import { z } from 'zod'
import { authRateLimiter, getClientIdentifier } from '@/infrastructure/security'
import { validateCaptchaUseCase } from '@/infrastructure/di/modules/captcha.di'

const EclLoginSchema = z.object({
  portal: z.literal('ecl'),
  email: z.string().min(3),
  password: z.string().min(1),
  captcha_id: z.string().min(1, 'CAPTCHA ID is required'),
  captcha_solution: z.string().min(1, 'CAPTCHA solution is required'),
})

const PublicLoginSchema = z.object({
  portal: z.literal('public'),
  mobile: z.string().regex(/^\d{10}$/),
  captcha_id: z.string().min(1, 'CAPTCHA ID is required'),
  captcha_solution: z.string().min(1, 'CAPTCHA solution is required'),
})

export async function POST(req: NextRequest) {
  // Rate limit: 10 req/min per IP, fail-closed (brute-force / OTP flood protection)
  const rl = authRateLimiter.check(getClientIdentifier(req))
  if (!rl.allowed) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rl.retryAfter ?? 60), 'X-RateLimit-Limit': '10', 'X-RateLimit-Remaining': '0' },
    })
  }
  try {
    const body = await req.json()

    // Validate portal type first
    const portalCheck = z.object({ portal: z.enum(['ecl', 'public']) }).safeParse(body)
    if (!portalCheck.success) {
      return badRequest('portal must be "ecl" or "public"')
    }

    if (portalCheck.data.portal === 'ecl') {
      const parsed = EclLoginSchema.safeParse(body)
      if (!parsed.success) {
        return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
      }
      const { email, password } = parsed.data
      const user = await adminUserRepository.findByEmail(email)
      if (!user || !user.passwordHash) return badRequest('Invalid email or password')

      const isPasswordValid = await bcrypt.compare(password, user.passwordHash)
      if (!isPasswordValid) return badRequest('Invalid email or password')

      // CAPTCHA validation before OTP issuance
      const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined
      const captchaRes = await validateCaptchaUseCase.execute(
        parsed.data.captcha_id,
        parsed.data.captcha_solution,
        ipAddress
      )
      if (!captchaRes.valid) {
        return badRequest(captchaRes.reason || 'Invalid or expired CAPTCHA')
      }

      if (!user.isActive || user.verifiedAt === null) {
        return badRequest('Your account registration is pending administrative review. You cannot log in until verified and assigned roles by an administrator.')
      }

      // Refresh password hash as requested
      const newHash = await bcrypt.hash(password, 12)
      await adminUserRepository.updatePasswordHash(user.id, newHash)

      // Check if OTP is globally enabled or enabled for this user
      const sysConfig = await systemConfigRepository.findByKey('global_otp_enabled')
      const isGlobalOtpEnabled = authConfig.isOtpGloballyEnabled(sysConfig?.value)

      // When OTP is globally enabled, check user preference (defaults to true).
      // When OTP is globally disabled, OTP is completely bypassed for everyone.
      if (isGlobalOtpEnabled && user.otpEnabled) {
        const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined;
        const userAgent = req.headers.get('user-agent') || undefined;
        const { sessionId, devOtp } = await generateAndSendOTP(user.id, 'auth', user.email || undefined, 'AUTH_LOGIN', { ipAddress, userAgent })
        return ok({ requireOtp: true, sessionId, devOtp, message: 'OTP sent to your registered contact.' })
      }

      const authUser = await createSession(user.id.toString())
      return ok({ requireOtp: false, user: { id: authUser.id, name: authUser.name, tenant_id: authUser.tenant_id, email: authUser.email, designation: authUser.designation }, message: `Welcome back, ${authUser.name}` })
    }
    if (portalCheck.data.portal === 'public') {
      const parsed = PublicLoginSchema.safeParse(body)
      if (!parsed.success) {
        return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
      }
      const { mobile } = parsed.data
      const digits = mobile.replace(/\D/g, '')

      // CAPTCHA validation before OTP issuance
      const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined
      const captchaRes = await validateCaptchaUseCase.execute(
        parsed.data.captcha_id,
        parsed.data.captcha_solution,
        ipAddress
      )
      if (!captchaRes.valid) {
        return badRequest(captchaRes.reason || 'Invalid or expired CAPTCHA')
      }

      const registered = await findCitizenByMobile(digits)
      if (!registered) {
        return badRequest('Mobile number is not registered. Please register your account first.')
      }

      const sysConfig = await systemConfigRepository.findByKey('global_otp_enabled')
      const isGlobalOtpEnabled = authConfig.isOtpGloballyEnabled(sysConfig?.value)

      if (!isGlobalOtpEnabled) {
        const sess = await createCitizenSessionToken(registered.id)
        const response = ok({
          requireOtp: false,
          success: true,
          message: `Welcome back, ${registered.full_name}`,
          user: {
            id: registered.id,
            name: registered.full_name,
            tenant_id: 'public',
            mobile: digits,
            roles: ['citizen'],
          }
        })
        response.cookies.set(sess.cookieName, sess.token, sess.cookieOpts)
        response.cookies.set(sess.timestampCookieName, Date.now().toString(), sess.cookieOpts)
        return response
      }

      const userAgent = req.headers.get('user-agent') || undefined
      const { sessionId, devOtp } = await generateAndSendOTP(
        null,
        'citizen-portal',
        digits,
        'CITIZEN_LOGIN',
        { ipAddress, userAgent }
      )
      return ok({ requireOtp: true, sessionId, devOtp, message: 'OTP sent to your mobile number.' })
    }
    return badRequest('portal must be "ecl" or "public"')
  } catch (e) {
    return serverError('Login failed', e instanceof Error ? e.message : String(e))
  }
}
