import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, serverError } from '@/app/api/_lib'
import { workflowHeaderService } from '@/core/workflow/services/WorkflowHeaderService'

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi([
      'workflow.view',
      'proposal.view',
      'acquisition.view',
      'project.view',
      'payroll.view',
      'claim.view',
      'paf.view',
      'possession.view',
      'dashboard.view',
      'employment.view',
      '*',
    ])
    if (!auth.success) {
      return auth.response
    }

    const { searchParams } = new URL(req.url)
    const entityType = searchParams.get('entityType')
    const entityId = searchParams.get('entityId')

    if (!entityType || !entityId) {
      return badRequest('Query parameters entityType and entityId are required.')
    }

    const summary = await workflowHeaderService.getHeaderSummary(entityType, entityId, {
      roles: auth.user.roles,
      permissions: auth.user.permissions,
      scope: auth.user.scope ?? null,
    })

    return ok({ data: summary })
  } catch (e: any) {
    console.error('[GET /api/workflow/header-summary] error:', e)
    return serverError(e.message ?? 'Failed to retrieve workflow header summary')
  }
}
