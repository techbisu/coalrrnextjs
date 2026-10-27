// GET /api/disbursement/batches/[id]/ledger — Inspect Form-D ledger entries for the batch
import { ok, badRequest, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { formDLedgerService, disbursementRepository } from '@/infrastructure/di/Container'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.view')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    return withRequestContext(req, async () => {
      const batch = await disbursementRepository.findOrderById(id)
      if (!batch) {
        return badRequest('Batch not found')
      }

      const entries = await formDLedgerService.getTransactionsByBatch(id)

      return ok({
        batch_id: id,
        order_no: batch.order_no,
        status: batch.status,
        count: entries.length,
        entries,
      })
    })
  } catch (e) {
    return serverError('Failed to fetch Form-D ledger entries', e instanceof Error ? e.message : String(e))
  }
}
