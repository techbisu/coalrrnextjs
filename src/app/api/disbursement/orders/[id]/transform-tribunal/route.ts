// POST /api/disbursement/orders/[id]/transform-tribunal — disputed claim → court deposit
import { ok, badRequest, serverError } from '../../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { transformToTribunalUseCase, Container } from '@/infrastructure/di/Container'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

const TransformTribunalSchema = z.object({
  court_id: z.string(),
  reason: z.string(),
})

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.tribunal.record')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    // Body-safeParse
    const body = await req.json()
    const parsed = TransformTribunalSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: expected { court_id: string, reason: string }')
    }

    if (!parsed.data?.court_id || !parsed.data?.reason) {
      return badRequest('court_id and reason are required')
    }

    return withRequestContext(req, async () => {
      const result = await transformToTribunalUseCase.execute({
        order_id: id,
        court_id: parsed.data.court_id,
        reason: parsed.data.reason,
        actor: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Transformed disbursement order ${id} to tribunal deposit (court: ${parsed.data.court_id}, reason: ${parsed.data.reason})`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to transform to tribunal', e instanceof Error ? e.message : String(e))
  }
}
