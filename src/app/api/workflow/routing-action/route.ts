import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasAnyRole } from '@/core/authorization/utils/auth-user-guards'
import { ok, badRequest, serverError } from '@/app/api/_lib'
import { db } from '@/lib/db'
import { workflowSpineEngine } from '@/infrastructure/di/modules/workflow.di'
import { ExecuteRoutingActionSchema } from '@/shared/schemas/routing-action.schema'

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi([
      'workflow.view',
      'workflow.transition',
      'proposal.edit',
      'proposal.approve',
      'proposal.return',
      'acquisition.edit',
      'project.edit',
      'payroll.edit',
      'claim.edit',
      '*',
    ])
    if (!auth.success) {
      return auth.response
    }

    const body = await req.json()
    const parsed = ExecuteRoutingActionSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `Invalid routing action parameters: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    // Reject apex executive roles: paper sanctions must be recorded by vetting/nodal officers
    if (hasAnyRole(auth.user, ['director', 'cmd', 'board'])) {
      return badRequest(
        'Apex executive roles (director, cmd, board) do not perform digital workflow transitions directly. External paper sanctions must be recorded by authorized vetting/nodal officers.'
      )
    }

    const input = parsed.data

    const proc = input.processInstanceId
      ? await db.process.findUnique({ where: { id: input.processInstanceId } })
      : await db.process.findFirst({
          where: {
            entity_type: input.entityType,
            entity_id: input.entityId,
          },
        })

    if (!proc) {
      return badRequest('No active workflow process found')
    }

    const trimmedJustification = (input.justification || '').trim()
    const justification =
      trimmedJustification.length >= 20
        ? trimmedJustification
        : `Routing action ${input.action} executed`

    const targetState = input.toState || input.targetPhase || input.toGroup || proc.state

    const result = await workflowSpineEngine.route({
      processId: proc.id,
      toState: targetState,
      action: input.action as any,
      actorId: Number(auth.user.id),
      actorRoles: auth.user.roles || ['Surveyor'],
      actorPermissions: auth.user.permissions || [],
      justification,
      recommendation: input.recommendation,
      inReplyTo: input.parentReturnId,
      meta: {
        mode: input.mode,
        reviewerUserId: input.reviewerUserId,
        assignedUserIds: input.assignedUserIds,
        supportingFileId: input.supportingFileId,
      },
    })

    if (!result.isSuccess) {
      const err = result.error
      return NextResponse.json(
        { error: typeof err === 'string' ? err : 'Routing action failed' },
        { status: 400 }
      )
    }

    return ok(result.value)
  } catch (e: any) {
    console.error('[POST /api/workflow/routing-action] error:', e)
    return serverError(e.message ?? 'Failed to execute routing action')
  }
}
