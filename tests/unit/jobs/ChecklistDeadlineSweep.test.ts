import { describe, it, expect, vi, beforeEach } from 'vitest';

// In-memory store for deadline trackers
let deadlines: any[] = [];
let updatedDeadlines: Record<string, any> = {};

vi.mock('@/lib/db', () => ({
  db: {
    deadline_tracker: {
      findMany: vi.fn(async () => deadlines),
      update: vi.fn(async ({ where, data }: any) => {
        updatedDeadlines[where.id] = data;
        const record = deadlines.find((d) => d.id === where.id);
        if (record) {
          Object.assign(record, data);
        }
        return record;
      }),
    },
    workflow_task: {
      findMany: vi.fn(async () => [
        { assigned_user_id: 201, task_type: 'CHECKLIST', status: 'PENDING' },
        { assigned_user_id: 202, task_type: 'CHECKLIST', status: 'PENDING' },
      ]),
    },
  },
}));

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn(async () => {}),
  },
}));

vi.mock('@/core/jobs/services/JobDispatcherService', () => ({
  jobDispatcher: {
    dispatch: vi.fn(async () => {}),
    dispatchTenant: vi.fn(async () => {}),
    dispatchSystem: vi.fn(async () => {}),
  },
}));

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn(async () => {}),
  },
}));

import { checklistDeadlineSweepJob } from '@/core/jobs/handlers/checklistDeadlineSweep.job';
import { EventBus } from '@/core/notifications/EventBus';
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService';
import { Audit } from '@/core/audit/services/AuditService';

describe('ChecklistDeadlineSweep (N5, DEC-5)', () => {
  const baseDate = new Date('2026-10-15T00:00:00.000Z');

  beforeEach(() => {
    vi.clearAllMocks();
    deadlines = [];
    updatedDeadlines = {};
  });

  it('detects and dispatches 15-day, 7-day, and 2-day statutory deadlines', async () => {
    // 15 days ahead: 2026-10-30
    // 7 days ahead: 2026-10-22
    // 2 days ahead: 2026-10-17
    deadlines = [
      {
        id: 'dl-15',
        entity_type: 'ACQ_LAND_SCHEDULE',
        entity_id: 'prop-15',
        deadline_type: 'CHECKLIST_STAGE_DEADLINE',
        due_date: new Date('2026-10-30T00:00:00.000Z'),
        reminder_sent: false,
        closed_at: null,
      },
      {
        id: 'dl-7',
        entity_type: 'ACQ_LAND_SCHEDULE',
        entity_id: 'prop-7',
        deadline_type: 'CHECKLIST_STAGE_DEADLINE',
        due_date: new Date('2026-10-22T00:00:00.000Z'),
        reminder_sent: false,
        closed_at: null,
      },
      {
        id: 'dl-2',
        entity_type: 'ACQ_LAND_SCHEDULE',
        entity_id: 'prop-2',
        deadline_type: 'STATUTORY_STAGE_DEADLINE',
        due_date: new Date('2026-10-17T00:00:00.000Z'),
        reminder_sent: false,
        closed_at: null,
      },
    ];

    const result = await checklistDeadlineSweepJob({ currentDate: baseDate });

    expect(result.swept_count).toBe(3);
    expect(result.dispatched_count).toBe(3);
    expect(result.dispatched_deadlines).toEqual(['dl-15', 'dl-7', 'dl-2']);

    // Verify EventBus domain event publish calls
    expect(EventBus.publish).toHaveBeenCalledTimes(3);
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'CHECKLIST_DEADLINE_APPROACHING',
        entity_id: 'prop-15',
        data: expect.objectContaining({
          deadline_id: 'dl-15',
          days_remaining: 15,
          milestone_tier: '15_DAY_WARNING',
        }),
      })
    );
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'CHECKLIST_DEADLINE_APPROACHING',
        entity_id: 'prop-7',
        data: expect.objectContaining({
          deadline_id: 'dl-7',
          days_remaining: 7,
          milestone_tier: '7_DAY_URGENT',
        }),
      })
    );
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'CHECKLIST_DEADLINE_APPROACHING',
        entity_id: 'prop-2',
        data: expect.objectContaining({
          deadline_id: 'dl-2',
          days_remaining: 2,
          milestone_tier: '2_DAY_CRITICAL',
        }),
      })
    );

    // Verify JobDispatcher calls
    expect(jobDispatcher.dispatch).toHaveBeenCalledTimes(3);
    expect(jobDispatcher.dispatch).toHaveBeenCalledWith('dispatchNotification', {
      templateCode: 'CHECKLIST_ACTION_REQUIRED',
      entityId: 'prop-15',
      daysRemaining: 15,
      milestoneTier: '15_DAY_WARNING',
      recipientUserIds: [201, 202],
    });

    // Verify Audit log calls
    expect(Audit.logCustomAction).toHaveBeenCalledTimes(3);
    expect(Audit.logCustomAction).toHaveBeenCalledWith({
      activity: 'STATUTORY_DEADLINE_SWEEP: dispatched 15_DAY_WARNING alert (15d remaining)',
      userId: 'SYSTEM',
    });

    // Verify updated status
    expect(updatedDeadlines['dl-15'].reminder_sent).toBe(true);
    expect(updatedDeadlines['dl-15'].updt_by).toContain('REMINDER_15');
  });

  it('skips non-threshold dates (e.g. 10 days, 4 days remaining)', async () => {
    // 10 days ahead: 2026-10-25
    // 4 days ahead: 2026-10-19
    deadlines = [
      {
        id: 'dl-10',
        entity_type: 'ACQ_LAND_SCHEDULE',
        entity_id: 'prop-10',
        deadline_type: 'CHECKLIST_STAGE_DEADLINE',
        due_date: new Date('2026-10-25T00:00:00.000Z'),
        reminder_sent: false,
        closed_at: null,
      },
      {
        id: 'dl-4',
        entity_type: 'ACQ_LAND_SCHEDULE',
        entity_id: 'prop-4',
        deadline_type: 'CHECKLIST_STAGE_DEADLINE',
        due_date: new Date('2026-10-19T00:00:00.000Z'),
        reminder_sent: false,
        closed_at: null,
      },
    ];

    const result = await checklistDeadlineSweepJob({ currentDate: baseDate });

    expect(result.swept_count).toBe(2);
    expect(result.dispatched_count).toBe(0);
    expect(result.dispatched_deadlines).toEqual([]);
    expect(EventBus.publish).not.toHaveBeenCalled();
    expect(jobDispatcher.dispatch).not.toHaveBeenCalled();
  });

  it('skips closed deadlines (closed_at != null)', async () => {
    // 15 days ahead but closed
    deadlines = [
      {
        id: 'dl-closed',
        entity_type: 'ACQ_LAND_SCHEDULE',
        entity_id: 'prop-closed',
        deadline_type: 'CHECKLIST_STAGE_DEADLINE',
        due_date: new Date('2026-10-30T00:00:00.000Z'),
        reminder_sent: false,
        closed_at: new Date('2026-10-14T00:00:00.000Z'),
      },
    ];

    const result = await checklistDeadlineSweepJob({ currentDate: baseDate });

    expect(result.dispatched_count).toBe(0);
    expect(EventBus.publish).not.toHaveBeenCalled();
    expect(jobDispatcher.dispatch).not.toHaveBeenCalled();
  });

  it('enforces reminder idempotency: does not re-alert for already dispatched milestone thresholds', async () => {
    deadlines = [
      {
        id: 'dl-already-15',
        entity_type: 'ACQ_LAND_SCHEDULE',
        entity_id: 'prop-15-dup',
        deadline_type: 'CHECKLIST_STAGE_DEADLINE',
        due_date: new Date('2026-10-30T00:00:00.000Z'), // 15 days remaining
        reminder_sent: true,
        closed_at: null,
        updt_by: 'SYSTEM:checklistDeadlineSweep:REMINDER_15',
      },
      {
        id: 'dl-meta-dup',
        entity_type: 'ACQ_LAND_SCHEDULE',
        entity_id: 'prop-7-dup',
        deadline_type: 'CHECKLIST_STAGE_DEADLINE',
        due_date: new Date('2026-10-22T00:00:00.000Z'), // 7 days remaining
        reminder_sent: true,
        closed_at: null,
        meta: JSON.stringify({ reminders_sent: [7] }),
      },
    ];

    const result = await checklistDeadlineSweepJob({ currentDate: baseDate });

    expect(result.dispatched_count).toBe(0);
    expect(EventBus.publish).not.toHaveBeenCalled();
    expect(jobDispatcher.dispatch).not.toHaveBeenCalled();
  });

  it('allows later milestones (7-day or 2-day) if only 15-day was previously dispatched', async () => {
    // 7 days remaining, but previously only 15-day was recorded in updt_by
    deadlines = [
      {
        id: 'dl-progressive',
        entity_type: 'ACQ_LAND_SCHEDULE',
        entity_id: 'prop-prog',
        deadline_type: 'CHECKLIST_STAGE_DEADLINE',
        due_date: new Date('2026-10-22T00:00:00.000Z'), // 7 days remaining
        reminder_sent: true,
        closed_at: null,
        updt_by: 'SYSTEM:checklistDeadlineSweep:REMINDER_15',
      },
    ];

    const result = await checklistDeadlineSweepJob({ currentDate: baseDate });

    expect(result.dispatched_count).toBe(1);
    expect(result.dispatched_deadlines).toEqual(['dl-progressive']);
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          days_remaining: 7,
          milestone_tier: '7_DAY_URGENT',
        }),
      })
    );
  });
});

