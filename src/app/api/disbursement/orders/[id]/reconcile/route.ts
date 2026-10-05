// POST /api/disbursement/orders/[id]/reconcile — bank reconciliation transition (EXECUTED -> RECONCILED)
import { ok, badRequest, serverError, readJson } from '../../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { reconcileDisbursementOrderUseCase, Container } from '@/infrastructure/di/Container'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.reconcile')
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    const body = await readJson<{
      bank_scroll_ref: string
      reconciled_at?: string
    }>(req)

    if (!body?.bank_scroll_ref) {
      return badRequest('bank_scroll_ref is required')
    }

    return withRequestContext(req, async () => {
      const result = await reconcileDisbursementOrderUseCase.execute({
        order_id: id,
        bank_scroll_ref: body.bank_scroll_ref,
        reconciled_at: body.reconciled_at,
        actor: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Reconciled disbursement order ${id} against bank scroll ${body.bank_scroll_ref}`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to reconcile disbursement order', e instanceof Error ? e.message : String(e))
  }
}
