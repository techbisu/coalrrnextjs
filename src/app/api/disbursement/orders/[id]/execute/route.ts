// POST /api/disbursement/orders/[id]/execute — seal payment execution with RTGS UTR
import { ok, badRequest, serverError, readJson } from '../../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { executeDisbursementPaymentUseCase, Container } from '@/infrastructure/di/Container'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.execute')
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    const body = await readJson<{
      rtgs_urn: string
      rtgs_ack_file_id?: string | null
    }>(req)

    if (!body?.rtgs_urn) {
      return badRequest('rtgs_urn is required')
    }

    return withRequestContext(req, async () => {
      const result = await executeDisbursementPaymentUseCase.execute({
        order_id: id,
        rtgs_urn: body.rtgs_urn,
        rtgs_ack_file_id: body.rtgs_ack_file_id,
        actor: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Executed payment for disbursement order ${id} with RTGS UTR ${body.rtgs_urn}`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to execute payment', e instanceof Error ? e.message : String(e))
  }
}
