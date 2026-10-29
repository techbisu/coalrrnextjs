import { db } from '@/lib/db';
import { MODULE_CODES } from '@/core/config/module-codes.config';
import { EventBus } from '@/core/notifications/EventBus';
import { Audit } from '@/core/audit/services/AuditService';

export interface ChecklistDeadlineSweepPayload {
  currentDate?: Date | string;
}

export interface ChecklistDeadlineSweepResult {
  swept_count: number;
  dispatched_count: number;
  dispatched_deadlines: string[];
}

export type MilestoneTier = '15_DAY_WARNING' | '7_DAY_URGENT' | '2_DAY_CRITICAL';

/**
 * Checklist Deadline Sweep Background Job (N5, DEC-5)
 *
 * Runs periodically to sweep open checklist stage deadlines in public.deadline_tracker:
 * 1. Identifies deadlines 15, 7, and 2 days before stage deadlines.
 * 2. Enforces milestone idempotency guards (preventing duplicate alerts).
 * 3. Publishes CHECKLIST_DEADLINE_APPROACHING domain event.
 * 4. Enqueues dispatchNotification via JobDispatcherService.
 * 5. Records statutory audit log entries.
 */
export async function checklistDeadlineSweepJob(
  payload?: ChecklistDeadlineSweepPayload
): Promise<ChecklistDeadlineSweepResult> {
  const now = payload?.currentDate ? new Date(payload.currentDate) : new Date();
  const deadlineTypes = ['CHECKLIST_STAGE_DEADLINE', 'STATUTORY_STAGE_DEADLINE'];

  const activeDeadlines = await db.deadline_tracker.findMany({
    where: {
      closed_at: null,
      deadline_type: { in: deadlineTypes },
    },
  });

  let dispatchedCount = 0;
  const dispatchedDeadlineIds: string[] = [];

  const nowDate = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));

  for (const row of activeDeadlines) {
    if (row.closed_at != null) {
      continue;
    }

    const rowDueDate = new Date(row.due_date);
    const dueDate = new Date(Date.UTC(rowDueDate.getFullYear(), rowDueDate.getMonth(), rowDueDate.getDate()));
    const diffMs = dueDate.getTime() - nowDate.getTime();
    const daysRemaining = Math.round(diffMs / (1000 * 60 * 60 * 24));

    let milestoneTier: MilestoneTier | null = null;
    if (daysRemaining === 15) {
      milestoneTier = '15_DAY_WARNING';
    } else if (daysRemaining === 7) {
      milestoneTier = '7_DAY_URGENT';
    } else if (daysRemaining === 2) {
      milestoneTier = '2_DAY_CRITICAL';
    }

    if (!milestoneTier) {
      continue;
    }

    // Idempotency guard: inspect tracker metadata, updt_by, and reminder_sent
    let meta: Record<string, any> = {};
    if ((row as any).meta) {
      try {
        meta = typeof (row as any).meta === 'string' ? JSON.parse((row as any).meta) : (row as any).meta;
      } catch {
        meta = {};
      }
    }

    const metaReminders: number[] = Array.isArray(meta?.reminders_sent) ? meta.reminders_sent : [];
    const updtByStr = row.updt_by || '';

    const alreadyDispatched =
      metaReminders.includes(daysRemaining) ||
      updtByStr.includes(`REMINDER_${daysRemaining}`) ||
      updtByStr.includes(milestoneTier) ||
      ((row as any).reminders_sent?.includes?.(daysRemaining));

    if (alreadyDispatched || (row.reminder_sent && metaReminders.length === 0 && !updtByStr.includes('REMINDER_'))) {
      continue;
    }

    // Resolve open workflow task holders / assignees
    let recipientUserIds: number[] = [];
    try {
      if (db.workflow_task?.findMany) {
        const openTasks = await db.workflow_task.findMany({
          where: {
            task_type: 'CHECKLIST',
            status: 'PENDING',
          },
          select: {
            assigned_user_id: true,
          },
        });
        recipientUserIds = [
          ...new Set(
            openTasks
              .map((t: any) => Number(t.assigned_user_id))
              .filter((id: number) => !isNaN(id) && id > 0)
          ),
        ];
      }
    } catch {
      // Non-fatal if workflow_task query is unavailable
    }

    // Publish domain event CHECKLIST_DEADLINE_APPROACHING
    const moduleCode =
      row.entity_type === 'ACQ_LAND_SCHEDULE'
        ? MODULE_CODES.LAND_SCHEDULE
        : row.entity_type || MODULE_CODES.LAND_SCHEDULE;

    await EventBus.publish({
      event_name: 'CHECKLIST_DEADLINE_APPROACHING',
      module: moduleCode,
      entity_id: row.entity_id,
      user_id: 'SYSTEM',
      data: {
        deadline_id: row.id,
        days_remaining: daysRemaining,
        stage_code: (row as any).stage_code || 'SECTION_4',
        due_date: row.due_date,
        milestone_tier: milestoneTier,
        recipient_user_ids: recipientUserIds,
      },
    });

    // Enqueue notification dispatch via JobDispatcherService (DEC-5)
    const { jobDispatcher } = await import('@/core/jobs/services/JobDispatcherService');
    await jobDispatcher.dispatch('dispatchNotification', {
      templateCode: 'CHECKLIST_ACTION_REQUIRED',
      entityId: row.entity_id,
      daysRemaining,
      milestoneTier,
      recipientUserIds,
    });

    // Custom audit entry (security.md)
    await Audit.logCustomAction({
      activity: `STATUTORY_DEADLINE_SWEEP: dispatched ${milestoneTier} alert (${daysRemaining}d remaining)`,
      userId: 'SYSTEM',
    });

    // Update deadline_tracker
    const newUpdtBy = updtByStr
      ? `${updtByStr},REMINDER_${daysRemaining}`
      : `SYSTEM:checklistDeadlineSweep:REMINDER_${daysRemaining}`;

    const updateData: any = {
      reminder_sent: true,
      updt_ts: new Date(),
      updt_by: newUpdtBy,
    };

    if ((row as any).meta !== undefined) {
      updateData.meta = JSON.stringify({
        ...meta,
        reminders_sent: [...metaReminders, daysRemaining],
      });
    }

    await db.deadline_tracker.update({
      where: { id: row.id },
      data: updateData,
    });

    dispatchedCount++;
    dispatchedDeadlineIds.push(row.id);
  }

  return {
    swept_count: activeDeadlines.length,
    dispatched_count: dispatchedCount,
    dispatched_deadlines: dispatchedDeadlineIds,
  };
}

