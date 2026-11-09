// POST /api/disbursement/orders/[id]/execute — canonical batch release and settlement flow
import { ok, badRequest, serverError, readJson } from '../../../../_lib'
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

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.execute')
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    const body = await readJson<{
      rtgs_urn?: string
      rtgs_ack_file_id?: string | null
      utr_records?: Array<{ line_id: string; utr_reference: string; claim_id?: string }>
    }>(req).catch(() => ({} as any))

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

        if (body?.rtgs_urn || (body?.utr_records && body.utr_records.length > 0)) {
          const settleRes = await settleDisbursementBatchUseCase.execute({
            batch_id: id,
            batch_utr: body.rtgs_urn,
            utr_records: body.utr_records,
            actor: String(auth.user.id),
          })
          if (settleRes.isFailure) {
            return badRequest(String(settleRes.error))
          }
          await Container.auditService.logCustomAction({
            activity: `Released and settled disbursement order/batch ${id} with RTGS UTR ${body.rtgs_urn || 'bulk return records'}`,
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
        if (!body?.rtgs_urn && (!body?.utr_records || body.utr_records.length === 0)) {
          return badRequest('rtgs_urn or utr_records is required for settlement')
        }
        const settleRes = await settleDisbursementBatchUseCase.execute({
          batch_id: id,
          batch_utr: body.rtgs_urn,
          utr_records: body.utr_records,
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
