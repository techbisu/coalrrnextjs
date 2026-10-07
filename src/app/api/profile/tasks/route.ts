import { ok, serverError, unauthorized } from '@/app/api/_lib'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return unauthorized('Unauthorized')

  try {
    const activeRoles = user.roles || []
    const userId = user.id ? parseInt(user.id, 10) : undefined

    const userOrConditions = [
      ...(userId && !isNaN(userId) ? [{ assigned_user_id: userId }] : []),
      ...(activeRoles.length > 0 ? [{ assigned_role: { in: activeRoles } }] : []),
    ]

    const tasks = await db.workflow_task.findMany({
      where: {
        status: 'PENDING',
        ...(userOrConditions.length > 0 ? { OR: userOrConditions } : {}),
      },
      orderBy: {
        entry_ts: 'desc',
      },
      take: 50,
    })

    // Hydrate process instance context
    const instanceIds = Array.from(new Set(tasks.map((t) => t.process_instance_id)))
    const instances = instanceIds.length > 0
      ? await db.process_instance.findMany({
          where: { id: { in: instanceIds } },
          select: { id: true, entity_type: true, entity_id: true },
        })
      : []
    const instanceMap = new Map(instances.map((i) => [i.id, i]))

    const formatted = tasks.map((t) => {
      const inst = instanceMap.get(t.process_instance_id)
      return {
        id: t.workflow_task_id,
        workflow_task_id: t.workflow_task_id,
        review_task_id: t.workflow_task_id,
        entity_type: inst?.entity_type ?? 'workflow_task',
        entity_id: inst?.entity_id ?? t.process_instance_id,
        reviewable_type: inst?.entity_type ?? 'workflow_task',
        reviewable_id: inst?.entity_id ?? t.process_instance_id,
        task_label: t.task_label,
        task_type: t.task_type,
        phase_code: t.phase_code,
        role: t.assigned_role ?? 'Unassigned',
        status: t.status.toLowerCase(),
        decided_by: t.completed_by ? String(t.completed_by) : null,
        decided_at: t.completed_at ? t.completed_at.toISOString() : null,
        comment: t.justification,
        due_at: t.due_at ? t.due_at.toISOString() : null,
        entry_ts: t.entry_ts ? t.entry_ts.toISOString() : new Date().toISOString(),
        updt_ts: t.updt_ts ? t.updt_ts.toISOString() : new Date().toISOString(),
      }
    })

    return ok(formatted)
  } catch (error) {
    console.error('Failed to fetch tasks:', error)
    return serverError('Failed to fetch tasks')
  }
}
