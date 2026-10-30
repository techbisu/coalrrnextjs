import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, notFound, serverError } from '@/app/api/_lib'
import { WorkflowHistoryQuerySchema } from '@/shared/schemas/workflow-spine.schema'
import { GetWorkflowHistoryUseCase } from '@/application/use-cases/workflow/spine/GetWorkflowHistoryUseCase'

const getWorkflowHistoryUseCase = new GetWorkflowHistoryUseCase()

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['workflow.view', 'proposal.view', 'dashboard.view', '*'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const rawQuery = {
      processId: searchParams.get('processId') ?? undefined,
      entityType: searchParams.get('entityType') ?? undefined,
      entityId: searchParams.get('entityId') ?? undefined,
      flowCode: searchParams.get('flowCode') ?? undefined,
    }

    const parsed = WorkflowHistoryQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
      return badRequest('validation.invalid_input', parsed.error.format())
    }

    const result = await getWorkflowHistoryUseCase.execute(parsed.data)
    if (result.isFailure) {
      if (result.error?.includes('NOT_FOUND')) {
        return notFound(result.error)
      }
      return badRequest(result.error ?? 'Failed to retrieve workflow history')
    }

    return ok({ ok: true, data: result.value })
  } catch (err: any) {
    console.error('[GET /api/workflow/spine/history] error:', err)
    return serverError(err.message ?? 'Internal Server Error')
  }
}
