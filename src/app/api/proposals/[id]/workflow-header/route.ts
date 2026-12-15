import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError } from '@/app/api/_lib'
import { workflowHeaderService } from '@/core/workflow/services/WorkflowHeaderService'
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
    const summary = await workflowHeaderService.getHeaderSummary(
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      id,
      {
        roles: auth.user.roles,
        permissions: auth.user.permissions,
        scope: auth.user.scope ?? null,
      }
    )

    return ok({ data: summary })
  } catch (e: any) {
    console.error('[GET /api/proposals/[id]/workflow-header] error:', e)
    return serverError(e.message ?? 'Failed to retrieve workflow header summary')
  }
}
