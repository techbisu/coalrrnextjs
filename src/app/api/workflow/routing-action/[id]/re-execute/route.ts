import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, serverError } from '@/app/api/_lib'
import { routingActionService } from '@/core/workflow/services/RoutingActionService'
import { ReExecuteRoutingActionSchema } from '@/shared/schemas/routing-action.schema'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authorizeApi('workflow.view')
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

    const result = await routingActionService.reExecuteAction(id, {
      justification: input.justification,
      recommendation: input.recommendation,
      toGroup: input.toGroup,
      toState: input.toState,
      targetPhase: input.targetPhase,
      mode: input.mode,
      user: auth.user,
      assignedUserIds: input.assignedUserIds,
      supportingFileId: input.supportingFileId,
    })

    if (!result.isSuccess) {
      const err = result.error!
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode || 500 }
      )
    }

    return ok(result.value)
  } catch (e: any) {
    console.error('[POST /api/workflow/routing-action/[id]/re-execute] error:', e)
    return serverError(e.message ?? 'Failed to re-execute routing action')
  }
}
