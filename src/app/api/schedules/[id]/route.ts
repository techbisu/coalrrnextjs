/**
 * Proposal Details API - Refactored to use Clean Architecture.
 * Uses proper use cases for retrieval and updating.
 */
import { NextResponse } from 'next/server'
import { authorizeApi } from '@/authorization/middleware/authorize'
import { ok, notFound, serverError } from '../../_lib'
import type { NextRequest } from 'next/server'
import { getProposalDetailsUseCase, updateProposalUseCase } from '@/infrastructure/di/Container'
import { validateBody } from '@/application/middleware/validation'
import { UpdateProposalSchema } from '@/application/validators/schemas'
import { enterpriseRateLimiter, getClientIdentifier } from '@/infrastructure/security'
import { NotFoundException, DomainException, ValidationException } from '@/core/errors'
import { runWithRequestContext } from '@/core/context/RequestContext'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi(['proposal.view', 'acquisition.view'])
    if (!auth.success) return auth.response

    const user = auth.user
    const tenantId = user?.tenant_id || 'DEFAULT_TENANT'
    const userId = String(user?.id || 'system')

    return runWithRequestContext(
      {
        tenantId,
        userId,
        accessMode: 'user',
      },
      async () => {
        const { id } = await ctx.params
        
        const result = await getProposalDetailsUseCase.execute({ proposalId: id })

        if (result.isFailure) {
          if ((result.error as any) instanceof NotFoundException || String(result.error).includes('not found')) {
            return notFound(String(result.error))
          }
          throw result.error
        }

        return ok(result.value)
      }
    )
  } catch (e: any) {
    console.error('GET /api/schedules/[id] error:', e)
    return serverError('Failed to load schedule', e.message)
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    // Rate limiting
    const clientId = getClientIdentifier(req)
    const rateLimit = enterpriseRateLimiter.check(clientId)
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests', retryAfter: rateLimit.retryAfter },
        { status: 429 }
      )
    }

    const auth = await authorizeApi('acquisition.edit')
    if (!auth.success) return auth.response

    const user = auth.user
    const tenantId = user?.tenant_id || 'DEFAULT_TENANT'
    const userId = String(user?.id || 'system')
    const tenantContext = {
      tenant_id: tenantId,
      user_id: userId,
      access_mode: 'user' as const,
    }

    return runWithRequestContext(
      {
        tenantId,
        userId,
        accessMode: 'user',
      },
      async () => {
        const { id } = await ctx.params
        
        // Validation
        const bodyResult = await validateBody(req, UpdateProposalSchema)
        if (!bodyResult.success) return bodyResult.error

        const result = await updateProposalUseCase.execute({
          proposalId: id,
          ...bodyResult.data,
          notification_date: bodyResult.data.notification_date ? new Date(bodyResult.data.notification_date) : undefined,
          user_id: userId,
          userId,
          tenantId,
          tenantContext,
        })

        if (result.isFailure) {
          if ((result.error as any) instanceof NotFoundException || String(result.error).includes('not found')) return notFound(String(result.error))
          if ((result.error as any) instanceof ValidationException) {
            return NextResponse.json({ error: String(result.error), details: (result.error as any) }, { status: 400 })
          }
          if ((result.error as any) instanceof DomainException) {
            return NextResponse.json({ error: String(result.error), code: String(result.error) }, { status: 400 })
          }
          throw result.error
        }

        return ok(result.value)
      }
    )
  } catch (e: any) {
    console.error('PATCH /api/schedules/[id] error:', e)
    return serverError('Failed to update schedule', e.message)
  }
}
