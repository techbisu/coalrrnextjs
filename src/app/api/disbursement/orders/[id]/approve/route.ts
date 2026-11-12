// POST /api/disbursement/orders/[id]/approve — finance approval gate
import { ok, badRequest, serverError, readJson } from '../../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { approveDisbursementOrderUseCase, Container } from '@/infrastructure/di/Container'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.approve')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    // Body-safeParse: optional remarks field for approval note
    const body = await req.json()
    const parsed = z.object({ remarks: z.string().optional() }).safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body')
    }

    return withRequestContext(req, async () => {
      const result = await approveDisbursementOrderUseCase.execute({
        order_id: id,
        remarks: parsed.data?.remarks,
        actor: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Finance approved disbursement order ${id}`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to approve disbursement order', e instanceof Error ? e.message : String(e))
  }
}
