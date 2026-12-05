import { ok, badRequest, serverError } from '../../_lib'
import type { NextRequest } from 'next/server'
import { resendOTP } from '@/lib/otp'
import { authRateLimiter, getClientIdentifier } from '@/infrastructure/security'
import { validateCaptchaUseCase } from '@/infrastructure/di/modules/captcha.di'
import { z } from 'zod'

const ResendOTPSchema = z.object({
  sessionId: z.string(),
  captcha_id: z.string().min(1, 'CAPTCHA ID is required'),
  captcha_solution: z.string().min(1, 'CAPTCHA solution is required'),
})

export async function POST(req: NextRequest) {
  // Rate limit: 5 req/min per IP, fail-closed (OTP flood / SMS bombing protection)
  const rl = authRateLimiter.check(getClientIdentifier(req))
  if (!rl.allowed) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rl.retryAfter ?? 60), 'X-RateLimit-Limit': '5', 'X-RateLimit-Remaining': '0' },
    })
  }
  try {
    const body = await req.json()
    const parsed = ResendOTPSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
    }

    const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined
    const captchaRes = await validateCaptchaUseCase.execute(
      parsed.data.captcha_id,
      parsed.data.captcha_solution,
      ipAddress
    )
    if (!captchaRes.valid) {
      return badRequest(captchaRes.reason || 'Invalid or expired CAPTCHA')
    }

    const userAgent = req.headers.get('user-agent') || undefined;
    const result = await resendOTP(parsed.data.sessionId, { ipAddress, userAgent })

    if (!result.success) {
      return badRequest(result.error || 'Failed to resend OTP')
    }

    return ok({ message: result.message, devOtp: result.devOtp })
  } catch (e) {
      return serverError('OTP Resend failed', e instanceof Error ? e.message : String(e))
    }
  }
