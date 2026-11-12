// POST /api/disbursement/orders/[id]/reconcile — bank reconciliation transition (EXECUTED -> RECONCILED)
import { ok, badRequest, serverError } from '../../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { reconcileDisbursementOrderUseCase, Container } from '@/infrastructure/di/Container'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

const ReconcileSchema = z.object({
  bank_scroll_ref: z.string(),
  reconciled_at: z.string().optional(),
})

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.reconcile')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    // Body-safeParse
    const body = await req.json()
    const parsed = ReconcileSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: expected { bank_scroll_ref: string, reconciled_at?: string }')
    }

    return withRequestContext(req, async () => {
      const result = await reconcileDisbursementOrderUseCase.execute({
        order_id: id,
        bank_scroll_ref: parsed.data.bank_scroll_ref,
        reconciled_at: parsed.data.reconciled_at,
        actor: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Reconciled disbursement order ${id} against bank scroll ${parsed.data.bank_scroll_ref}`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to reconcile disbursement order', e instanceof Error ? e.message : String(e))
  }
}
