import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, serverError, forbidden } from '@/app/api/_lib'
import { routingActionService } from '@/core/workflow/services/RoutingActionService'
import { ExecuteRoutingActionSchema } from '@/shared/schemas/routing-action.schema'

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi('workflow.view')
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

    const input = parsed.data

    const result = await routingActionService.executeAction({
      processInstanceId: input.processInstanceId,
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      toGroup: input.toGroup,
      toState: input.toState,
      targetPhase: input.targetPhase,
      mode: input.mode,
      justification: input.justification,
      recommendation: input.recommendation,
      user: auth.user,
      reviewerUserId: input.reviewerUserId,
      assignedUserIds: input.assignedUserIds,
      parentReturnId: input.parentReturnId,
      supersedesId: input.supersedesId,
      supportingFileId: input.supportingFileId,
    })

    if (!result.isSuccess) {
      const err = result.error!
      return NextResponse.json(
        { error: err.message, details: err.details },
        { status: err.statusCode || 500 }
      )
    }

    return ok(result.value)
  } catch (e: any) {
    console.error('[POST /api/workflow/routing-action] error:', e)
    return serverError(e.message ?? 'Failed to execute routing action')
  }
}
