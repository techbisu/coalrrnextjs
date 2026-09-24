import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { workflowActionHistoryService } from '@/core/workflow/services/WorkflowActionHistoryService';
import { normalizeModuleCode } from '@/core/config/module-codes.config';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ moduleCode: string; entityId: string }> }
) {
  try {
    const authUser = await getCurrentUser();
    if (!authUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { moduleCode, entityId } = await params;
    if (!moduleCode || !entityId) {
      return NextResponse.json({ error: 'Missing moduleCode or entityId' }, { status: 400 });
    }

    const canonicalModule = normalizeModuleCode(moduleCode);

    // 1. Fetch history from workflow_action_history service
    let history = await workflowActionHistoryService.getHistoryForEntity(canonicalModule, entityId);

    // 2. If no history found in workflow_action_history, check process_instance timeline_events
    let parallelTasks: Array<{ review_task_id: string; role: string; status: string; entry_ts: string }> = [];

    const instance = await db.process_instance.findFirst({
      where: { entity_id: entityId },
      orderBy: { entry_ts: 'desc' }
    });

    if (instance) {
      const tasks = await db.workflow_task.findMany({
        where: {
          process_instance_id: instance.id,
          task_type: 'PARALLEL_REVIEW'
        },
        orderBy: { entry_ts: 'desc' }
      });

      if (tasks.length > 0) {
        parallelTasks = tasks.map((t) => ({
          review_task_id: t.workflow_task_id,
          role: t.assigned_role || '',
          status: t.status,
          entry_ts: t.entry_ts instanceof Date ? t.entry_ts.toISOString() : new Date(t.entry_ts).toISOString()
        }));
      }

      // If workflow_action_history had no rows, hydrate from timeline_event
      if (!history || history.length === 0) {
        const timelineEvents = await db.timeline_event.findMany({
          where: { process_instance_id: instance.id },
          orderBy: { created_at: 'desc' }
        });

        if (timelineEvents.length > 0) {
          const actorIds = timelineEvents.map((e) => e.actor_user_id).filter(Boolean).map(Number);
          const actors = actorIds.length > 0
            ? await db.user.findMany({
                where: { user_id: { in: actorIds } },
                select: { user_id: true, name: true, designation: true, mobile: true, email: true }
              })
            : [];
          const actorMap = new Map(actors.map((u) => [u.user_id, u]));

          history = timelineEvents.map((ev) => {
            const meta = (ev.metadata_json as any) || {};
            const actor = ev.actor_user_id ? actorMap.get(Number(ev.actor_user_id)) : undefined;

            return {
              wah_id: ev.id,
              action: ev.event_type,
              from_state: meta.from_phase || meta.from_state || '',
              to_state: meta.target_phase || meta.to_phase || meta.phase_code || '',
              user_id: ev.actor_user_id ? Number(ev.actor_user_id) : undefined,
              user_name_label: actor?.name || meta.actor_name,
              user_role_label: ev.actor_role || undefined,
              target_recipient_label: meta.target_role || undefined,
              comments: ev.message || undefined,
              recommendations_json: meta.recommendations || null,
              annexure_notes: meta.annexure_notes || undefined,
              entry_ts: ev.created_at.toISOString(),
              user: actor
                ? {
                    id: actor.user_id,
                    name: actor.name,
                    designation: actor.designation || undefined,
                    mobile: actor.mobile || undefined,
                    email: actor.email || undefined,
                  }
                : undefined,
              attachment: null
            } as any;
          });
        }
      }
    }

    return NextResponse.json({
      history: history || [],
      parallelTasks
    });
  } catch (err: any) {
    console.error('[WorkflowHistoryAPI] Error fetching history:', err);
    return NextResponse.json(
      { error: 'Failed to load workflow history' },
      { status: 500 }
    );
  }
}
