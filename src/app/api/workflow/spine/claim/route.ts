import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, forbidden, notFound, serverError, readJson } from '@/app/api/_lib'
import { ClaimProcessSchema } from '@/shared/schemas/workflow-spine.schema'
import { claimProcessUseCase } from '@/infrastructure/di/modules/workflow.di'

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi([
      'workflow.transition',
      'workflow.manage',
      'workflow.approve',
      'proposal.edit',
      'rnr.view',
      'rnr.create',
      'rnr.assemble',
      'rnr.area_vet',
      'rnr.hq_vet',
      'colony.create',
      'colony.allotment.initiate',
      'colony.allotment.sanction',
      'colony.plot.demarcate',
      'possession.edit',
      'employment.approve',
      'employment.apply',
      'employment.view',
      '*',
    ])
    if (!auth.success) return auth.response

    const body = await readJson(req)
    const parsed = ClaimProcessSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('validation.invalid_input', parsed.error.format())
    }

    const userId = auth.user.id ? Number(auth.user.id) : 0
    if (!userId) {
      return badRequest('User ID is required to claim a process')
    }

    const result = await claimProcessUseCase.execute({
      processId: parsed.data.processId,
      userId,
      action: parsed.data.action,
      actorRoles: auth.user.roles,
      actorPermissions: auth.user.permissions,
      actorScope: auth.user.scope ?? null,
    })

    if (result.isFailure) {
      if (result.error?.includes('NOT_FOUND')) {
        return notFound(result.error)
      }
      if (result.error?.includes('UNAUTHORIZED_')) {
        return forbidden(result.error)
      }
      return badRequest(result.error ?? 'Claim operation failed')
    }

    return ok({ ok: true, data: result.value })
  } catch (err: any) {
    console.error('[POST /api/workflow/spine/claim] error:', err)
    return serverError(err.message ?? 'Internal Server Error')
  }
}
