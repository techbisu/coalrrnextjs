import { NextRequest } from 'next/server'
import { ok, badRequest, serverError } from '../../_lib'
import { GenerateResetTokenUseCase } from '@/modules/admin/users/application/use-cases/GenerateResetTokenUseCase'
import { authRateLimiter, getClientIdentifier } from '@/infrastructure/security'
import { z } from 'zod'

const ForgetPasswordSchema = z.object({
  email: z.string().email(),
})

export async function POST(req: NextRequest) {
  // Rate limit: 5 req/min per IP, fail-closed (brute-force + user-enumeration protection)
  const rl = authRateLimiter.check(getClientIdentifier(req))
  if (!rl.allowed) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rl.retryAfter ?? 60), 'X-RateLimit-Limit': '5', 'X-RateLimit-Remaining': '0' },
    })
  }

  try {
    const body = await req.json()
    const parsed = ForgetPasswordSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
    }

    const useCase = new GenerateResetTokenUseCase()
    const result = await useCase.execute({ email: parsed.data.email })

    if (!result.isSuccess) {
      return badRequest(result.error || 'Failed to process request')
    }

    return ok({ message: 'If the email is registered, a password reset link has been sent.' })
  } catch (error) {
    console.error('Forget Password Error:', error)
    return serverError('Failed to process request', error instanceof Error ? error.message : String(error))
  }
}
