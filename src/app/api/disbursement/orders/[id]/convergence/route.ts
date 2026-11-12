// POST /api/disbursement/orders/[id]/convergence — run per-payee convergence guard
import { ok, badRequest, serverError } from '../../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { checkConvergenceUseCase, Container } from '@/infrastructure/di/Container'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

const ConvergenceCheckSchema = z.object({}).optional()

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.view')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    // Body-safeParse (empty body expected)
    const body = await req.json().catch(() => ({}))
    const parsed = ConvergenceCheckSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body')
    }

    const result = await checkConvergenceUseCase.execute({ order_id: id })

    if (result.isFailure) {
      const errMsg = String(result.error)
      if (errMsg.includes('not_found')) return badRequest(errMsg)
      return badRequest(errMsg)
    }

    await Container.auditService.logCustomAction({
      activity: `Ran convergence check for disbursement order ${id} (proceed: ${result.value.can_proceed}, passing: ${result.value.lines_passing}/${result.value.lines_total})`,
      userId: auth.user.id,
    })

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to check convergence', e instanceof Error ? e.message : String(e))
  }
}
