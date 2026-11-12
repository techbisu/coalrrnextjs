// POST /api/disbursement/orders/[id]/reverse — Form-D cryptographic negative reversal
import { ok, badRequest, serverError } from '../../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { reverseLedgerEntryUseCase, Container } from '@/infrastructure/di/Container'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

const ReverseSchema = z.object({
  entry_id: z.string().optional(),
  reversal_reason: z.string(),
})

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.approve_finance')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    // Body-safeParse
    const body = await req.json()
    const parsed = ReverseSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: expected { entry_id?: string, reversal_reason: string }')
    }

    const entryId = parsed.data?.entry_id || id
    if (!parsed.data?.reversal_reason) {
      return badRequest('reversal_reason is required')
    }

    return withRequestContext(req, async () => {
      const result = await reverseLedgerEntryUseCase.execute({
        entry_id: entryId,
        reversal_reason: parsed.data.reversal_reason,
        actor: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Appended cryptographic reversal for Form-D ledger entry ${entryId}: ${parsed.data.reversal_reason}`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to reverse ledger entry', e instanceof Error ? e.message : String(e))
  }
}
