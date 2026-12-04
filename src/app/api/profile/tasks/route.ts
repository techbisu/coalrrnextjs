import { ok, serverError, unauthorized } from '@/app/api/_lib'
import { getCurrentUser } from '@/lib/auth'
import { getInboxUseCase } from '@/infrastructure/di/modules/workflow.di'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return unauthorized('Unauthorized')

  try {
    const activeRoles = user.roles || []
    const activePermissions = user.permissions || []
    const userId = user.id ? parseInt(user.id, 10) : undefined

    const inboxResult = await getInboxUseCase.execute({
      userId,
      userRoles: activeRoles,
      userPermissions: activePermissions,
    })

    const items = inboxResult.isSuccess ? inboxResult.value.items : []

    const formatted = items.map((p) => ({
      id: p.id,
      workflow_task_id: p.id,
      review_task_id: p.id,
      entity_type: p.entityType,
      entity_id: p.entityId,
      reviewable_type: p.entityType,
      reviewable_id: p.entityId,
      task_label: `${p.flowCode} - ${p.state}`,
      task_type: 'REVIEW',
      phase_code: p.state,
      role: 'Reviewer',
      status: 'pending',
      decided_by: null,
      decided_at: null,
      comment: null,
      due_at: null,
      entry_ts: p.stateEnteredAt.toISOString(),
      updt_ts: p.stateEnteredAt.toISOString(),
    }))

    return ok(formatted)
  } catch (error) {
    console.error('Failed to fetch tasks:', error)
    return serverError('Failed to fetch tasks')
  }
}
