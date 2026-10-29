import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { TaskWorkflowEngine } from '@/core/workflow/TaskWorkflowEngine';
import { WorkflowSnapshotQueryService } from '@/core/workflow/services/WorkflowSnapshotQueryService';
import { ConfigCacheService } from '@/core/config/cache/ConfigCacheService';
import { SectionRegistry } from '@/core/workflow/sections/SectionRegistry';
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';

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

vi.mock('@/core/workflow/services/WorkflowTransitionAuthority', () => ({
  resolveActorPermissionNames: vi.fn(async () => new Set(['proposal.submit', 'acquisition.submit'])),
  resolveWorkflowCodeForInstance: vi.fn(async () => 'LAND_SCHEDULE_CBA'),
  resolveCurrentFsmStateForInstance: vi.fn(async () => 'Drafting'),
  resolveTargetFsmState: vi.fn(async () => 'UnitSubmitted'),
}));

vi.mock('@/core/workflow/guards/EdxOutcomeGuard', () => ({
  edxOutcomeGuard: {
    checkPhaseEdxRequirement: vi.fn(async () => ({ isSuccess: true })),
  },
}));

vi.mock('@/core/workflow/guards/ChecklistFullySatisfiedGuard', () => ({
  checklistFullySatisfiedGuard: {
    checkPhaseChecklistRequirement: vi.fn(async () => ({ isSuccess: true })),
  },
}));

describe('Simplification Phase 3: Engine Wiring & Unified Section/Action Resolution', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    ConfigCacheService.clearAll();
  });

  describe('Forward Gate Validation with Section States by Name', () => {
    it('lists incomplete sections by name when blocking forward gate fails', async () => {
      const engine = new TaskWorkflowEngine();

      const mockInstance = {
        id: 'pi-gate-1',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-gate-1',
        current_phase: 'Drafting',
        status: 'ACTIVE',
        process_definition: { module_code: MODULE_CODES.LAND_SCHEDULE },
      };

      vi.spyOn(db.process_instance, 'findUnique').mockResolvedValue(mockInstance as any);
      vi.spyOn(db.workflow_transitions, 'findFirst').mockResolvedValue({
        transition_name: 'submit_to_unit',
        to_state: 'UnitSubmitted',
        required_role: 'proposal.submit',
      } as any);

      vi.spyOn(db.workflow_task, 'count').mockResolvedValue(2);
      // 2 blocking tasks: 1 completed plot section, 1 uncompleted calculation sheet
      vi.spyOn(db.workflow_task, 'findMany').mockResolvedValue([
        {
          workflow_task_id: 'task-sec-1',
          task_type: 'SECTION',
          task_label: 'PLOT_SCHEDULE',
          metadata_json: { section_key: 'PLOT_SCHEDULE' },
          is_blocking: true,
          status: 'PENDING',
        },
        {
          workflow_task_id: 'task-sec-2',
          task_type: 'SECTION',
          task_label: 'CALCULATION_SHEET',
          metadata_json: { section_key: 'CALCULATION_SHEET' },
          is_blocking: true,
          status: 'PENDING',
        },
      ] as any);

      // Proposal has plots (PLOT_SCHEDULE complete), but cost sheet not submitted
      vi.spyOn(db.acq_proposal, 'findUnique').mockResolvedValue({
        proposal_id: 'prop-gate-1',
        plot_schedule: [{ plot_id: 'p1', area_to_be_acquired: 5.0 }],
        cost_sheet_submitted: false,
      } as any);

      const result = await engine.transitionPhase({
        instanceId: 'pi-gate-1',
        targetPhase: 'UnitSubmitted',
        actorUserId: 1,
        actorRole: 'Surveyor',
      });

      expect(result.isSuccess).toBe(false);
      expect(result.error).toContain('Blocked: CALCULATION_SHEET not submitted; PLOT_SCHEDULE ✓ (1 plots, 5.00 acres)');
    });

    it('allows transition when all blocking SECTION tasks are dynamically complete', async () => {
      const engine = new TaskWorkflowEngine();

      const mockInstance = {
        id: 'pi-gate-2',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-gate-2',
        current_phase: 'Drafting',
        status: 'ACTIVE',
        process_definition: { module_code: MODULE_CODES.LAND_SCHEDULE },
      };

      vi.spyOn(db.process_instance, 'findUnique').mockResolvedValue(mockInstance as any);
      vi.spyOn(db.workflow_transitions, 'findFirst').mockResolvedValue({
        transition_name: 'submit_to_unit',
        to_state: 'UnitSubmitted',
        required_role: 'proposal.submit',
      } as any);

      vi.spyOn(db.workflow_task, 'count').mockResolvedValue(1);
      vi.spyOn(db.workflow_task, 'findMany').mockResolvedValue([
        {
          workflow_task_id: 'task-sec-1',
          task_type: 'SECTION',
          task_label: 'PLOT_SCHEDULE',
          metadata_json: { section_key: 'PLOT_SCHEDULE' },
          is_blocking: true,
          status: 'PENDING',
        },
      ] as any);

      vi.spyOn(db.acq_proposal, 'findUnique').mockResolvedValue({
        proposal_id: 'prop-gate-2',
        plot_schedule: [{ plot_id: 'p1', area_to_be_acquired: 3.5 }],
      } as any);

      vi.spyOn(db.process_step_group, 'findFirst').mockResolvedValue(null);
      vi.spyOn(db.process_instance, 'update').mockResolvedValue({
        ...mockInstance,
        current_phase: 'UnitSubmitted',
      } as any);
      vi.spyOn(db.acq_proposal, 'update').mockResolvedValue({
        proposal_id: 'prop-gate-2',
        overall_status: 'UnitSubmitted',
      } as any);

      const result = await engine.transitionPhase({
        instanceId: 'pi-gate-2',
        targetPhase: 'UnitSubmitted',
        actorUserId: 1,
        actorRole: 'Surveyor',
      });

      expect(result.isSuccess).toBe(true);
      expect(result.value!.newPhase).toBe('UnitSubmitted');
    });
  });

  describe('Event Tasks Completion via Domain Event Hooks', () => {
    it('completeEventTask marks matching pending event tasks as COMPLETED', async () => {
      const engine = new TaskWorkflowEngine();

      vi.spyOn(db.workflow_task, 'findMany').mockResolvedValue([
        {
          workflow_task_id: 't-ev-1',
          task_type: 'EVENT',
          metadata_json: { event_name: 'COST_CALC_SUBMITTED' },
          status: 'PENDING',
        },
        {
          workflow_task_id: 't-ev-2',
          task_type: 'DATA_ENTRY',
          metadata_json: { action_code: 'COST_CALC_SUBMITTED' },
          status: 'PENDING',
        },
      ] as any);

      const completeSpy = vi.spyOn(engine, 'completeTask').mockResolvedValue({
        isSuccess: true,
        value: undefined,
      } as any);

      const res = await engine.completeEventTask(
        'pi-1',
        'COST_CALC_SUBMITTED',
        99,
        { calculation_total: 5000000 }
      );

      expect(res.isSuccess).toBe(true);
      expect(res.value!.completedCount).toBe(2);
      expect(completeSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('Dynamic SECTION Task Status Resolution on Read in WorkflowSnapshotQueryService', () => {
    it('derives completion from SectionRegistry on read and does not report satisfied section as pending', async () => {
      const service = new WorkflowSnapshotQueryService();

      const mockInstance = {
        id: 'pi-snap-1',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-snap-1',
        current_phase: 'Drafting',
        status: 'ACTIVE',
      };

      vi.spyOn(db.process_instance, 'findFirst').mockResolvedValue(mockInstance as any);
      vi.spyOn(db.timeline_event, 'findMany').mockResolvedValue([]);

      vi.spyOn(db.workflow_task, 'findMany').mockResolvedValue([
        {
          workflow_task_id: 't-plot',
          task_type: 'SECTION',
          task_label: 'PLOT_SCHEDULE',
          phase_code: 'Drafting',
          status: 'PENDING',
          is_blocking: true,
          metadata_json: { section_key: 'PLOT_SCHEDULE' },
        },
        {
          workflow_task_id: 't-cost',
          task_type: 'SECTION',
          task_label: 'CALCULATION_SHEET',
          phase_code: 'Drafting',
          status: 'PENDING',
          is_blocking: true,
          metadata_json: { section_key: 'CALCULATION_SHEET' },
        },
      ] as any);

      // Proposal has plots, so PLOT_SCHEDULE is complete, but cost sheet is not
      vi.spyOn(db.acq_proposal, 'findUnique').mockResolvedValue({
        proposal_id: 'prop-snap-1',
        plot_schedule: [{ plot_id: 'p1', area_to_be_acquired: 2.0 }],
        cost_sheet_submitted: false,
      } as any);

      vi.spyOn(db.process_step_group, 'findMany').mockResolvedValue([
        { group_code: 'Drafting', description: 'Initiation' },
      ] as any);
      vi.spyOn(db.workflow_states, 'findMany').mockResolvedValue([] as any);

      const snapshot = await service.getSnapshot(
        MODULE_CODES.LAND_SCHEDULE,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop-snap-1',
        { userId: 1, role: 'Surveyor' }
      );

      // Only the incomplete CALCULATION_SHEET should be in pendingActions
      const pendingLabels = snapshot.pendingActions.map(p => p.label);
      expect(pendingLabels).toContain('CALCULATION_SHEET');
      expect(pendingLabels).not.toContain('PLOT_SCHEDULE');
    });
  });
});
