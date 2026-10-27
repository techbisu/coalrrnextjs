// POST /api/disbursement/batches/[id]/settle — Settle batch with UTR details
import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { settleDisbursementBatchUseCase, Container } from '@/infrastructure/di/Container'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.settle')
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    const body = await readJson<{
      batch_utr?: string
      utr_records?: Array<{ line_id: string; utr_reference: string; claim_id?: string }>
      remarks?: string
    }>(req).catch(() => ({} as any))

    return withRequestContext(req, async () => {
      const result = await settleDisbursementBatchUseCase.execute({
        batch_id: id,
        batch_utr: body?.batch_utr,
        utr_records: body?.utr_records,
        remarks: body?.remarks,
        actor: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Settled disbursement batch ${id} with UTR ${result.value.batch_utr} (settled lines: ${result.value.settled_lines_count}, claims: ${result.value.claims_marked_paid})`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to settle disbursement batch', e instanceof Error ? e.message : String(e))
  }
}
