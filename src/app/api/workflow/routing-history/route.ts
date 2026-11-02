import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, serverError } from '@/app/api/_lib'
import { getWorkflowHistoryUseCase } from '@/infrastructure/di/modules/workflow.di'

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

    const historyRes = await getWorkflowHistoryUseCase.execute({ entityType, entityId })
    if (!historyRes.isSuccess) {
      return badRequest(historyRes.error as string)
    }

    return ok({ data: historyRes.value })
  } catch (e: any) {
    console.error('[GET /api/workflow/routing-history] error:', e)
    return serverError(e.message ?? 'Failed to retrieve routing history')
  }
}
