import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, notFound, serverError } from '@/app/api/_lib'
import { CheckReadinessQuerySchema } from '@/shared/schemas/workflow-spine.schema'
import { CheckReadinessUseCase } from '@/application/use-cases/workflow/spine/CheckReadinessUseCase'

const checkReadinessUseCase = new CheckReadinessUseCase()

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['workflow.view', 'proposal.view', 'dashboard.view', 'employment.view', '*'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const rawQuery = {
      processId: searchParams.get('processId') ?? undefined,
      entityType: searchParams.get('entityType') ?? undefined,
      entityId: searchParams.get('entityId') ?? undefined,
      flowCode: searchParams.get('flowCode') ?? undefined,
    }

    const parsed = CheckReadinessQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
      return badRequest('validation.invalid_input', parsed.error.format())
    }

    const actorId = auth.user.id ? Number(auth.user.id) : 0
    const actorRoles = auth.user.roles ?? []

    const result = await checkReadinessUseCase.execute({
      processId: parsed.data.processId,
      entityType: parsed.data.entityType,
      entityId: parsed.data.entityId,
      flowCode: parsed.data.flowCode,
      actorId,
      actorRoles,
    })

    if (result.isFailure) {
      if (result.error?.includes('NOT_FOUND')) {
        return notFound(result.error)
      }
      return badRequest(result.error ?? 'Failed to check readiness')
    }

    return ok({ ok: true, data: result.value })
  } catch (err: any) {
    console.error('[GET /api/workflow/spine/readiness] error:', err)
    return serverError(err.message ?? 'Internal Server Error')
  }
}
