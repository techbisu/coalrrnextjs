import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { isPrivileged } from '@/core/authorization/privilege';
import { hasRole } from '@/core/authorization/utils/auth-user-guards';

/**
 * POST /api/workflow/tasks/complete — complete a REVIEW-type workflow task
 * assigned to the current user (by user id, or by role for role-based tasks).
 *
 * REVIEW tasks (e.g. the GM parallel review in DP_HQ_REVIEW / RFCTLARR_HQ_REVIEW)
 * previously had no completion path anywhere, dead-ending every proposal at HQ
 * review. This endpoint gives the assignee a first-class completion action.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const taskId = body?.taskId;
    const remarks = typeof body?.remarks === 'string' ? body.remarks : undefined;

    if (!taskId) {
      return NextResponse.json({ error: 'taskId is required' }, { status: 400 });
    }

    const task = await db.workflow_task.findUnique({
      where: { workflow_task_id: taskId },
      select: {
        workflow_task_id: true,
        status: true,
        task_type: true,
        assigned_user_id: true,
        assigned_role: true,
      },
    });

    if (!task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }
    if (task.status !== 'PENDING') {
      return NextResponse.json({ error: `Task is ${task.status}, not PENDING` }, { status: 409 });
    }

    // Authorization: direct assignee, matching role-based assignee, or privileged.
    const isDirectAssignee = task.assigned_user_id != null && Number(task.assigned_user_id) === Number(user.id);
    const isRoleAssignee =
      task.assigned_user_id == null && !!task.assigned_role
        ? hasRole(user, task.assigned_role)
        : false;
    if (!isDirectAssignee && !isRoleAssignee && !isPrivileged({ permissions: user.permissions || [] })) {
      return NextResponse.json(
        { error: `Forbidden: task is assigned to ${task.assigned_role ?? `user #${task.assigned_user_id}`}` },
        { status: 403 }
      );
    }

    const { TaskWorkflowEngine } = await import('@/core/workflow/TaskWorkflowEngine');
    const engine = new TaskWorkflowEngine();
    const result = await engine.completeTask({
      taskId,
      completedBy: Number(user.id),
      justification: remarks || `${task.task_type ?? 'Task'} completed by ${user.name ?? user.email}`,
    });

    if (!result.isSuccess) {
      return NextResponse.json({ error: String(result.error) }, { status: 400 });
    }

    return NextResponse.json({ ok: true, taskId });
  } catch (error: any) {
    console.error('POST /api/workflow/tasks/complete error:', error);
    return NextResponse.json({ error: error?.message ?? 'Internal Server Error' }, { status: 500 });
  }
}
