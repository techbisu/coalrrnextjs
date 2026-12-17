import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasAnyRole } from '@/core/authorization/utils/auth-user-guards'
import { ok, badRequest, forbidden, notFound, serverError, readJson } from '@/app/api/_lib'
import { GetAvailableRoutesQuerySchema, ExecuteRouteSchema } from '@/shared/schemas/workflow-spine.schema'
import { workflowSpineEngine, getAvailableRoutesUseCase } from '@/infrastructure/di/modules/workflow.di'

const RESERVED_INTERNAL_META_KEYS = [
  'autoProgressed',
  'bypassGuards',
  'skipGazetteValidation',
  'skipDossierSeal',
  'ignoreSealFailure',
  'deed_reg_no',
  'deedRegNo',
] as const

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

    const parsed = GetAvailableRoutesQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
      return badRequest('validation.invalid_input', parsed.error.format())
    }

    const actorId = auth.user.id ? Number(auth.user.id) : 0
    const actorRoles = auth.user.roles ?? []
    const actorPermissions = auth.user.permissions ?? []

    const result = await getAvailableRoutesUseCase.execute({
      processId: parsed.data.processId,
      entityType: parsed.data.entityType,
      entityId: parsed.data.entityId,
      flowCode: parsed.data.flowCode,
      actorId,
      actorRoles,
      actorPermissions,
    })

    if (result.isFailure) {
      if (result.error?.includes('NOT_FOUND')) {
        return notFound(result.error)
      }
      return badRequest(result.error ?? 'Failed to evaluate routes')
    }

    return ok({ ok: true, data: result.value })
  } catch (err: any) {
    console.error('[GET /api/workflow/spine/route] error:', err)
    return serverError(err.message ?? 'Internal Server Error')
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi([
      'workflow.transition',
      'proposal.edit',
      'workflow.manage',
      'workflow.approve',
      'employment.approve',
      'employment.apply',
      '*',
    ])
    if (!auth.success) return auth.response

    const body = await readJson(req)
    const parsed = ExecuteRouteSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('validation.invalid_input', parsed.error.format())
    }

    // Reject apex executive roles: paper sanctions must be recorded by vetting/nodal officers
    if (hasAnyRole(auth.user, ['director', 'cmd', 'board'])) {
      return badRequest(
        'Apex executive roles (director, cmd, board) do not perform digital workflow transitions directly. External paper sanctions must be recorded by authorized vetting/nodal officers.'
      )
    }

    const rawMeta = parsed.data.meta
    if (rawMeta && typeof rawMeta === 'object') {
      const spoofedKey = RESERVED_INTERNAL_META_KEYS.find(
        (key) => Object.prototype.hasOwnProperty.call(rawMeta, key) && (rawMeta as Record<string, unknown>)[key] !== undefined
      )
      if (spoofedKey) {
        return forbidden(
          `FORBIDDEN_INTERNAL_META_OVERRIDE: Client requests may not specify internal override key "${spoofedKey}"`
        )
      }
    }

    const sanitizedMeta: Record<string, unknown> = { ...(rawMeta ?? {}) }
    for (const key of RESERVED_INTERNAL_META_KEYS) {
      delete sanitizedMeta[key]
    }

    const actorId = auth.user.id ? Number(auth.user.id) : 0
    const actorRoles = auth.user.roles ?? []
    const actorPermissions = auth.user.permissions ?? []

    const result = await workflowSpineEngine.route({
      processId: parsed.data.processId,
      action: parsed.data.action,
      toState: parsed.data.toState,
      actorId,
      actorRoles,
      actorPermissions,
      justification: parsed.data.justification,
      recommendation: parsed.data.recommendation,
      inReplyTo: parsed.data.inReplyTo,
      meta: {
        ...sanitizedMeta,
        ...(parsed.data.attachmentFileIds?.length ? { attachmentFileIds: parsed.data.attachmentFileIds } : {}),
        ...(parsed.data.attachments?.length ? { attachments: parsed.data.attachments } : {}),
        ...(parsed.data.tasksCompleted?.length ? { tasks_completed: parsed.data.tasksCompleted } : {}),
      },
      attachmentFileIds: parsed.data.attachmentFileIds,
      attachments: parsed.data.attachments,
      tasksCompleted: parsed.data.tasksCompleted,
    })

    if (result.isFailure) {
      return badRequest(result.error ?? 'Failed to execute transition route')
    }

    return ok({ ok: true, data: result.value })
  } catch (err: any) {
    console.error('[POST /api/workflow/spine/route] error:', err)
    return serverError(err.message ?? 'Internal Server Error')
  }
}
