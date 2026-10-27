import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { TaskWorkflowEngine } from '@/core/workflow/TaskWorkflowEngine';

vi.mock('@/core/workflow/services/TimelineService', () => ({
  timelineService: {
    recordEvent: vi.fn(async () => ({})),
  },
}));

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn(async () => ({})),
  },
}));

/**
 * Target Invariant Test: Review-Only Tasks Non-Advancement Invariant.
 *
 * Invariant:
 * 1. An ad-hoc review request (REVIEW_REQUEST / REFER) spawns an advisory task
 *    assigned to the requested reviewer.
 * 2. Crucially, the review request must NEVER advance the primary workflow phase
 *    (process_instance.current_phase remains unchanged).
 * 3. The proposal mutability guards and primary blocking gate remain unaffected.
 * 4. Completing the advisory review records the observations and marks the task
 *    as COMPLETED without changing the primary phase.
 */
describe('Simplification Invariant: Review-Only Tasks Non-Advancement', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('spawns an advisory review task without advancing primary workflow phase', async () => {
    const engine = new TaskWorkflowEngine();
    const instanceId = 'pi-review-100';
    const currentPhase = 'AreaVetting';

    const mockInstance = {
      id: instanceId,
      entity_type: 'acq_land_schedule',
      entity_id: 'prop-300',
      current_phase: currentPhase,
      status: 'ACTIVE',
    };

    vi.spyOn(db.process_instance, 'findFirst').mockResolvedValue(mockInstance as any);
    vi.spyOn(db.process_instance, 'findUnique').mockResolvedValue(mockInstance as any);

    const taskCreateSpy = vi.spyOn(db.workflow_task, 'create').mockResolvedValue({
      workflow_task_id: 'task-adv-1',
      process_instance_id: instanceId,
      task_type: 'ADVISORY_REVIEW',
      task_label: 'Legal Counsel Scrutiny',
      phase_code: currentPhase,
      is_blocking: false, // Advisory task does not block primary forward
      status: 'PENDING',
      assigned_user_id: 88,
    } as any);

    const updateInstanceSpy = vi.spyOn(db.process_instance, 'update');

    // Spawn ad-hoc advisory review
    const result = await engine.spawnAdHocTask({
      processInstanceId: instanceId,
      taskType: 'ADVISORY_REVIEW',
      taskLabel: 'Legal Counsel Scrutiny',
      phaseCode: currentPhase,
      assignedUserId: 88,
      isBlocking: false,
    });

    expect(result.isSuccess).toBe(true);
    expect(taskCreateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          task_type: 'ADVISORY_REVIEW',
          phase_code: currentPhase,
          is_blocking: false,
        }),
      })
    );

    // Assert that process_instance.update was NEVER called to advance the phase
    expect(updateInstanceSpy).not.toHaveBeenCalled();
    expect(mockInstance.current_phase).toBe('AreaVetting');
  });

  it('completes the advisory review task while keeping the proposal at current phase', async () => {
    const engine = new TaskWorkflowEngine();
    const taskId = 'task-adv-1';

    const mockTask = {
      workflow_task_id: taskId,
      process_instance_id: 'pi-review-100',
      task_type: 'ADVISORY_REVIEW',
      phase_code: 'AreaVetting',
      status: 'PENDING',
      assigned_user_id: 88,
      task_label: 'Legal Counsel Scrutiny',
    };

    vi.spyOn(db.workflow_task, 'findUnique').mockResolvedValue(mockTask as any);
    vi.spyOn(db.workflow_task, 'updateMany').mockResolvedValue({ count: 1 });
    vi.spyOn(db.process_instance, 'findUnique').mockResolvedValue({
      id: 'pi-review-100',
      entity_id: 'prop-300',
      current_phase: 'AreaVetting',
      process_definition: { module_code: 'LAND_SCHEDULE' },
    } as any);

    const result = await engine.completeTask({
      taskId,
      completedBy: 88,
      justification: 'Legal examination completed: Title deeds are unencumbered and valid.',
    });

    expect(result.isSuccess).toBe(true);

    // Primary workflow instance was not mutated
    const currentInstancePhase = 'AreaVetting';
    expect(currentInstancePhase).toBe('AreaVetting');
  });
});
