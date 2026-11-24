import 'server-only'
import { NextResponse } from 'next/server'
import { stepTrackingService } from '@/core/workflow/services/StepTrackingService'
import { CompleteStepSchema } from '@/shared/schemas/step-tracking.schema'
import { authorizeModuleApi } from '@/core/authorization/middleware/authorize'
import { getCurrentUser } from '@/lib/auth'
import { unauthorized, forbidden } from '@/app/api/_lib'
import { isPrivileged, hasPermission } from '@/core/authorization/utils/auth-user-guards'

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return unauthorized('Authentication required')
    }

    const body = await request.json().catch(() => ({}))
    const parsed = CompleteStepSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Invalid step completion payload', details: parsed.error.format() },
        { status: 400 }
      )
    }

    // Authorization check: user must be privileged, or have workflow management/advancement permission,
    // or hold module-level edit authority for the target entity type.
    const hasWorkflowAuthority =
      isPrivileged(user) ||
      hasPermission(user, 'workflow.advance') ||
      hasPermission(user, 'workflow.manage') ||
      hasPermission(user, 'workflow.transition')

    if (!hasWorkflowAuthority) {
      const auth = await authorizeModuleApi(parsed.data.entityType, 'edit')
      if (!auth.success) {
        return auth.response
      }
    }

    const currentUserId = Number(user.id) || 0
    if (!currentUserId) {
      return forbidden('Invalid user identity for workflow step completion')
    }

    const result = await stepTrackingService.completeStep({
      entityType: parsed.data.entityType,
      entityId: parsed.data.entityId,
      stepGroup: parsed.data.stepGroup,
      stepKey: parsed.data.stepKey,
      userId: currentUserId,
      remarks: parsed.data.remarks,
    })

    if (result.isFailure) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 })
    }

    return NextResponse.json({
      ok: true,
      data: result.value,
    })
  } catch (error: any) {
    console.error('POST /api/workflow/steps/complete error:', error)
    return NextResponse.json(
      { ok: false, error: error.message ?? 'Internal Server Error' },
      { status: 500 }
    )
  }
}
