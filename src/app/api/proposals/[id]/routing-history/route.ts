import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, serverError } from '@/app/api/_lib'
import { getWorkflowHistoryUseCase } from '@/infrastructure/di/modules/workflow.di'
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
    const historyRes = await getWorkflowHistoryUseCase.execute({
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: id,
    })

    if (!historyRes.isSuccess) {
      return badRequest(historyRes.error as string)
    }

    return ok({ data: historyRes.value })
  } catch (e: any) {
    console.error('[GET /api/proposals/[id]/routing-history] error:', e)
    return serverError(e.message ?? 'Failed to retrieve routing history')
  }
}
