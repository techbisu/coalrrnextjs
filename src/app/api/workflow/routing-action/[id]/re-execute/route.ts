import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasAnyRole } from '@/core/authorization/utils/auth-user-guards'
import { isPrivileged } from '@/core/authorization/privilege'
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

    // Reject apex executive roles: paper sanctions must be recorded by vetting/nodal officers
    if (hasAnyRole(auth.user, ['director', 'cmd', 'board'])) {
      return badRequest(
        'Apex executive roles (director, cmd, board) do not perform digital workflow transitions directly. External paper sanctions must be recorded by authorized vetting/nodal officers.'
      )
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

    const proc = await db.process.findUnique({
      where: { id: priorAction.process_id },
    })

    if (!proc) {
      return badRequest(`Associated process '${priorAction.process_id}' not found`)
    }

    const currentUserId = Number(auth.user.id)
    const actorRoles = auth.user.roles || ['Surveyor']
    const actorPerms = auth.user.permissions || []
    const privileged = isPrivileged({ permissions: actorPerms, roles: actorRoles })

    // 1. Assert user is the prior action's actor or privileged
    if (priorAction.actor_id !== currentUserId && !privileged) {
      return badRequest(
        `UNAUTHORIZED_RECALL: Only the officer who performed this dispatch (User #${priorAction.actor_id}) or a privileged user can recall or re-forward it.`
      )
    }

    // 2. Assert that no one in the receiving desk has claimed it yet!
    if (proc.claimed_by !== null) {
      return badRequest(
        `CANNOT_RECALL_CLAIMED: This workflow has already been claimed by Officer #${proc.claimed_by} in the receiving desk. Only the claimant can take action.`
      )
    }

    // 3. Assert that no subsequent action has been taken
    const newerAction = await db.workflow_action.findFirst({
      where: {
        process_id: proc.id,
        created_at: { gt: priorAction.created_at },
      },
    })
    if (newerAction) {
      return badRequest(
        `CANNOT_RECALL_SUPERSEDED: A subsequent workflow action has already been performed on this proposal.`
      )
    }

    const trimmedJustification = (input.justification || '').trim()
    const justification =
      trimmedJustification.length >= 20
        ? trimmedJustification
        : `Recall and re-execution of workflow dispatch ${id}`

    const isRecall = input.mode === 'RECALL' || input.toState === priorAction.from_state
    const targetState = isRecall
      ? priorAction.from_state
      : (input.toState || input.targetPhase || input.toGroup || priorAction.to_state)

    const actionType = isRecall ? 'RETURN' : 'FORWARD'

    const result = await workflowSpineEngine.route({
      processId: priorAction.process_id,
      toState: targetState,
      action: actionType,
      actorId: currentUserId,
      actorRoles,
      actorPermissions: actorPerms,
      justification,
      recommendation: input.recommendation,
      inReplyTo: id,
      meta: {
        mode: input.mode,
        isRecall,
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
