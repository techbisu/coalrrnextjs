// POST /api/disbursement/batches/[id]/settle — Settle batch with UTR details
import { ok, badRequest, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { settleDisbursementBatchUseCase, Container } from '@/infrastructure/di/Container'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

const SettleBatchSchema = z.object({
  batch_utr: z.string().optional(),
  utr_records: z.array(z.object({
    line_id: z.string(),
    utr_reference: z.string(),
    claim_id: z.string().optional(),
  })).optional(),
  remarks: z.string().optional(),
})

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.settle')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    // Body-safeParse
    const body = await req.json()
    const parsed = SettleBatchSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body')
    }

    return withRequestContext(req, async () => {
      const result = await settleDisbursementBatchUseCase.execute({
        batch_id: id,
        batch_utr: parsed.data?.batch_utr,
        utr_records: parsed.data?.utr_records,
        remarks: parsed.data?.remarks,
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
