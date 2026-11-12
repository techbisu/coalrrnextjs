// POST /api/disbursement/orders/[id]/execute — canonical batch release and settlement flow
import { ok, badRequest, serverError } from '../../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import {
  disbursementRepository,
  releaseDisbursementBatchUseCase,
  settleDisbursementBatchUseCase,
  Container,
} from '@/infrastructure/di/Container'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

const ExecuteOrderSchema = z.object({
  rtgs_urn: z.string().optional(),
  rtgs_ack_file_id: z.string().nullable().optional(),
  utr_records: z.array(z.object({
    line_id: z.string(),
    utr_reference: z.string(),
    claim_id: z.string().optional(),
  })).optional(),
})

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.execute')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    // Body-safeParse
    const body = await req.json()
    const parsed = ExecuteOrderSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body')
    }

    return withRequestContext(req, async () => {
      const order = await disbursementRepository.findOrderById(id)
      if (!order) {
        return badRequest('validation.disbursement.order_not_found')
      }

      if (
        order.status === disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED ||
        order.status === disbursementConfig.orderStatuses.FINANCE_APPROVED
      ) {
        const releaseRes = await releaseDisbursementBatchUseCase.execute({
          batch_id: id,
          actor: String(auth.user.id),
        })
        if (releaseRes.isFailure) {
          return badRequest(String(releaseRes.error))
        }

        if (parsed.data?.rtgs_urn || (parsed.data?.utr_records && parsed.data.utr_records.length > 0)) {
          const settleRes = await settleDisbursementBatchUseCase.execute({
            batch_id: id,
            batch_utr: parsed.data.rtgs_urn,
            utr_records: parsed.data.utr_records,
            actor: String(auth.user.id),
          })
          if (settleRes.isFailure) {
            return badRequest(String(settleRes.error))
          }
          await Container.auditService.logCustomAction({
            activity: `Released and settled disbursement order/batch ${id} with RTGS UTR ${parsed.data.rtgs_urn || 'bulk return records'}`,
            userId: auth.user.id,
          })
          return ok(settleRes.value)
        }

        await Container.auditService.logCustomAction({
          activity: `Released disbursement order/batch ${id} with batch hash ${releaseRes.value.batch_hash}`,
          userId: auth.user.id,
        })
        return ok(releaseRes.value)
      }

      if (order.status === disbursementConfig.orderStatuses.RELEASED) {
        if (!parsed.data?.rtgs_urn && (!parsed.data?.utr_records || parsed.data.utr_records.length === 0)) {
          return badRequest('rtgs_urn or utr_records is required for settlement')
        }
        const settleRes = await settleDisbursementBatchUseCase.execute({
          batch_id: id,
          batch_utr: parsed.data.rtgs_urn,
          utr_records: parsed.data.utr_records,
          actor: String(auth.user.id),
        })
        if (settleRes.isFailure) {
          return badRequest(String(settleRes.error))
        }
        await Container.auditService.logCustomAction({
          activity: `Settled payment for disbursement order/batch ${id} with RTGS UTR ${body.rtgs_urn || 'bulk return records'}`,
          userId: auth.user.id,
        })
        return ok(settleRes.value)
      }

      if (
        order.status === disbursementConfig.orderStatuses.SETTLED ||
        order.status === disbursementConfig.orderStatuses.EXECUTED ||
        order.status === disbursementConfig.orderStatuses.RECONCILED
      ) {
        return badRequest('validation.disbursement.order_already_executed')
      }

      return badRequest('validation.disbursement.order_not_ready_for_execution')
    })
  } catch (e) {
    return serverError('Failed to execute payment', e instanceof Error ? e.message : String(e))
  }
}
