import { ok, serverError, unauthorized } from '@/app/api/_lib'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return unauthorized('Unauthorized')

  try {
    // Determine the user's active roles
    const activeRoles = user.roles || []

    const tasks = await db.workflow_review_task.findMany({
      where: {
        role: { in: activeRoles },
        status: 'pending',
      },
      orderBy: {
        entry_ts: 'desc'
      }
    })

    const formatted = tasks.map((t) => ({
      id: t.review_task_id,
      review_task_id: t.review_task_id,
      entity_type: t.entity_type,
      entity_id: t.entity_id,
      reviewable_type: t.entity_type,
      reviewable_id: t.entity_id,
      role: t.role,
      status: t.status,
      decided_by: t.decided_by,
      decided_at: t.decided_at ? t.decided_at.toISOString() : null,
      comment: t.comment,
      entry_ts: t.entry_ts ? t.entry_ts.toISOString() : new Date().toISOString(),
      updt_ts: t.updt_ts ? t.updt_ts.toISOString() : new Date().toISOString(),
    }))

    return ok(formatted)
  } catch (error) {
    console.error('Failed to fetch tasks:', error)
    return serverError('Failed to fetch tasks')
  }
}
