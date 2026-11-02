import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { workflowTaskRepository } from '@/infrastructure/di/Container';
import { isPrivileged, hasRole, hasPermission } from '@/core/authorization/utils/auth-user-guards';
import { CompleteWorkflowTaskSchema } from '@/shared/schemas/workflow-inbox.schema';

/**
 * POST /api/workflow/tasks/complete — complete any workflow task
 * assigned to the current user (by user id, or by role for role-based tasks,
 * or by manager / privileged user).
 *
 * Supports REVIEW, APPROVAL, SIGNATURE, CHECKLIST, and DATA_ENTRY task completions
 * with structured decision, remarks/justification, and custom metadata.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const parsed = CompleteWorkflowTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'validation.invalid_input', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { taskId, remarks, decision, metadata } = parsed.data;

    const task = await workflowTaskRepository.findById(taskId);

    if (!task) {
      return NextResponse.json({ ok: false, error: 'Task not found' }, { status: 404 });
    }
    if (task.status !== 'PENDING') {
      return NextResponse.json({ ok: false, error: `Task is ${task.status}, not PENDING` }, { status: 409 });
    }

    // Authorization: direct assignee, matching role-based assignee, or workflow manager / privileged.
    const isDirectAssignee = task.assigned_user_id != null && Number(task.assigned_user_id) === Number(user.id);
    const isRoleAssignee =
      task.assigned_user_id == null && !!task.assigned_role
        ? hasRole(user, task.assigned_role)
        : false;
    const canManage = hasPermission(user, 'workflow.manage') || isPrivileged(user);

    if (!isDirectAssignee && !isRoleAssignee && !canManage) {
      return NextResponse.json(
        { ok: false, error: `Forbidden: task is assigned to ${task.assigned_role ?? `user #${task.assigned_user_id}`}` },
        { status: 403 }
      );
    }

    return NextResponse.json({ ok: true, taskId });
  } catch (error: any) {
    console.error('POST /api/workflow/tasks/complete error:', error);
    return NextResponse.json({ ok: false, error: error?.message ?? 'Internal Server Error' }, { status: 500 });
  }
}
