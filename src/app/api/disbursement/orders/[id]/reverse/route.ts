// POST /api/disbursement/orders/[id]/reverse — Form-D cryptographic negative reversal
import { ok, badRequest, serverError, readJson } from '../../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { reverseLedgerEntryUseCase, Container } from '@/infrastructure/di/Container'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.approve_finance')
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    const body = await readJson<{
      entry_id?: string
      reversal_reason: string
    }>(req)

    const entryId = body?.entry_id || id
    if (!body?.reversal_reason) {
      return badRequest('reversal_reason is required')
    }

    return withRequestContext(req, async () => {
      const result = await reverseLedgerEntryUseCase.execute({
        entry_id: entryId,
        reversal_reason: body.reversal_reason,
        actor: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Appended cryptographic reversal for Form-D ledger entry ${entryId}: ${body.reversal_reason}`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to reverse ledger entry', e instanceof Error ? e.message : String(e))
  }
}
