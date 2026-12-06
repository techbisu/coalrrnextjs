import { NextRequest } from 'next/server'
import { ok, badRequest, serverError } from '../../_lib'
import { ResetPasswordUseCase } from '@/modules/admin/users/application/use-cases/ResetPasswordUseCase'
import { z } from 'zod'
import { authRateLimiter, getClientIdentifier } from '@/infrastructure/security'

const ResetPasswordSchema = z.object({
  token: z.string(),
  newPassword: z.string().min(8),
})

export async function POST(req: NextRequest) {
  // Rate limit: 5 req/min per IP, fail-closed (password reset brute-force protection)
  const rl = authRateLimiter.check(getClientIdentifier(req))
  if (!rl.allowed) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rl.retryAfter ?? 60), 'X-RateLimit-Limit': '5', 'X-RateLimit-Remaining': '0' },
    })
  }
  try {
    const body = await req.json()
    const parsed = ResetPasswordSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
    }

    const useCase = new ResetPasswordUseCase()
    const result = await useCase.execute({ token: parsed.data.token, newPassword: parsed.data.newPassword })

    if (!result.isSuccess) {
      return badRequest(result.error || 'Failed to reset password')
    }

    return ok({ message: 'Password has been successfully reset. You can now login.' })
  } catch (error) {
    console.error('Reset Password Error:', error)
    return serverError('Failed to reset password', error instanceof Error ? error.message : String(error))
  }
}
