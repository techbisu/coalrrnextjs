import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError } from '@/app/api/_lib'
import { routingActionService } from '@/core/workflow/services/RoutingActionService'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authorizeApi('proposal.view')
    if (!auth.success) {
      return auth.response
    }

    const { id } = await params
    const history = await routingActionService.getRoutingHistory(
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      id
    )

    return ok({ data: history })
  } catch (e: any) {
    console.error('[GET /api/proposals/[id]/routing-history] error:', e)
    return serverError(e.message ?? 'Failed to retrieve routing history')
  }
}
