import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, serverError } from '@/app/api/_lib'
import { SpineInboxQuerySchema } from '@/shared/schemas/workflow-spine.schema'
import { getInboxUseCase } from '@/infrastructure/di/modules/workflow.di'

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['workflow.view', 'proposal.view', 'dashboard.view', 'employment.view', '*'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const rawQuery = {
      page: searchParams.get('page') ?? undefined,
      pageSize: searchParams.get('pageSize') ?? undefined,
      moduleCode: searchParams.get('moduleCode') ?? undefined,
      state: searchParams.get('state') ?? undefined,
      claimedOnly: searchParams.get('claimedOnly') ?? undefined,
    }

    const parsed = SpineInboxQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
      return badRequest('validation.invalid_input', parsed.error.format())
    }

    const userId = auth.user.id ? Number(auth.user.id) : undefined
    const userRoles = auth.user.roles ?? []
    const userPermissions = auth.user.permissions ?? []

    const result = await getInboxUseCase.execute({
      userId,
      userRoles,
      userPermissions,
      moduleCode: parsed.data.moduleCode,
      state: parsed.data.state,
      claimedOnly: parsed.data.claimedOnly,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
    })

    if (result.isFailure) {
      return serverError(result.error ?? 'Failed to query workflow inbox')
    }

    return ok({ ok: true, data: result.value })
  } catch (err: any) {
    console.error('[GET /api/workflow/spine/inbox] error:', err)
    return serverError(err.message ?? 'Internal Server Error')
  }
}
