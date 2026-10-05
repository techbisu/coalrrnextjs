// POST /api/disbursement/annuity/transfer — transfer annuity schedule to successor
import { ok, badRequest, serverError, readJson } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { transferAnnuitySuccessorUseCase, Container } from '@/infrastructure/di/Container'

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi('disbursement.annuity.manage')
    if (!auth.success) return auth.response

    const body = await readJson<{
      schedule_id: string
      successor_citizen_id: string
      successor_pan_hash?: string | null
      board_reference: string
      reason: string
    }>(req)

    if (!body?.schedule_id || !body?.successor_citizen_id) {
      return badRequest('schedule_id and successor_citizen_id are required')
    }

    return withRequestContext(req, async () => {
      const result = await transferAnnuitySuccessorUseCase.execute({
        ...body,
        actor: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Transferred annuity schedule ${body.schedule_id} to successor citizen ${body.successor_citizen_id}`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to transfer annuity successor', e instanceof Error ? e.message : String(e))
  }
}
