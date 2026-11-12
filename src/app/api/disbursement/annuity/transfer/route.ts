// POST /api/disbursement/annuity/transfer — transfer annuity schedule to successor
import { ok, badRequest, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { transferAnnuitySuccessorUseCase, Container } from '@/infrastructure/di/Container'
import { z } from 'zod'

const TransferAnnuitySchema = z.object({
  schedule_id: z.string(),
  successor_citizen_id: z.string(),
  successor_pan_hash: z.string().nullable().optional(),
  board_reference: z.string(),
  reason: z.string(),
})

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi('disbursement.annuity.manage')
    if (!auth.success) return auth.response

    // Body-safeParse: transfer annuity payload
    const body = await req.json()
    const parsed = TransferAnnuitySchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body')
    }

    return withRequestContext(req, async () => {
      const result = await transferAnnuitySuccessorUseCase.execute({
        ...parsed.data,
        actor: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Transferred annuity schedule ${parsed.data.schedule_id} to successor citizen ${parsed.data.successor_citizen_id}`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to transfer annuity', e instanceof Error ? e.message : String(e))
  }
}
