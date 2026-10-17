import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, serverError } from '@/app/api/_lib'
import { routingActionService } from '@/core/workflow/services/RoutingActionService'

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi('workflow.view')
    if (!auth.success) {
      return auth.response
    }

    const { searchParams } = new URL(req.url)
    const entityType = searchParams.get('entityType')
    const entityId = searchParams.get('entityId')

    if (!entityType || !entityId) {
      return badRequest('Query parameters entityType and entityId are required.')
    }

    const history = await routingActionService.getRoutingHistory(entityType, entityId)

    return ok({ data: history })
  } catch (e: any) {
    console.error('[GET /api/workflow/routing-history] error:', e)
    return serverError(e.message ?? 'Failed to retrieve routing history')
  }
}
