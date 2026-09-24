import { NextRequest } from 'next/server'
import { ok, badRequest, serverError, readJson } from '../../_lib'
import { GenerateResetTokenUseCase } from '@/modules/admin/users/application/use-cases/GenerateResetTokenUseCase'
import { authRateLimiter, getClientIdentifier } from '@/infrastructure/security'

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
    const body = await readJson<{ email?: string }>(req)
    if (!body?.email) {
      return badRequest('Email is required')
    }

    const useCase = new GenerateResetTokenUseCase()
    const result = await useCase.execute({ email: body.email })

    if (!result.isSuccess) {
      return badRequest(result.error || 'Failed to process request')
    }

    return ok({ message: 'If the email is registered, a password reset link has been sent.' })
  } catch (error) {
    console.error('Forget Password Error:', error)
    return serverError('Failed to process request', error instanceof Error ? error.message : String(error))
  }
}
