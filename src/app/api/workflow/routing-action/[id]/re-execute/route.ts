import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, serverError } from '@/app/api/_lib'
import { db } from '@/lib/db'
import { workflowSpineEngine } from '@/infrastructure/di/modules/workflow.di'
import { ReExecuteRoutingActionSchema } from '@/shared/schemas/routing-action.schema'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

    const { id } = await params
    const body = await req.json()
    const parsed = ReExecuteRoutingActionSchema.safeParse(body)

    if (!parsed.success) {
      return badRequest(
        `Invalid re-execute parameters: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const input = parsed.data

    const priorAction = await db.workflow_action.findUnique({
      where: { id },
    })

    if (!priorAction) {
      return badRequest(`Original workflow action '${id}' not found`)
    }

    const trimmedJustification = (input.justification || '').trim()
    const justification =
      trimmedJustification.length >= 20
        ? trimmedJustification
        : `Re-executing workflow action ${id}`

    const targetState = input.toState || input.targetPhase || input.toGroup || priorAction.to_state

    const result = await workflowSpineEngine.route({
      processId: priorAction.process_id,
      toState: targetState,
      action: 'FORWARD',
      actorId: Number(auth.user.id),
      actorRoles: auth.user.roles || ['Surveyor'],
      justification,
      recommendation: input.recommendation,
      inReplyTo: id,
      meta: {
        mode: input.mode,
        assignedUserIds: input.assignedUserIds,
        supportingFileId: input.supportingFileId,
      },
    })

    if (!result.isSuccess) {
      const err = result.error
      return NextResponse.json(
        { error: typeof err === 'string' ? err : 'Re-execution failed' },
        { status: 400 }
      )
    }

    return ok(result.value)
  } catch (e: any) {
    console.error('[POST /api/workflow/routing-action/[id]/re-execute] error:', e)
    return serverError(e.message ?? 'Failed to re-execute routing action')
  }
}
