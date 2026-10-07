import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/workflow/snapshot/[moduleCode]/[entityType]/[entityId]/route';
import { workflowSnapshotQueryService } from '@/core/workflow/services/WorkflowSnapshotQueryService';
import { db } from '@/lib/db';
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config';

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: {
    process_instance: {
      findFirst: vi.fn(),
    },
    timeline_event: {
      findMany: vi.fn(),
    },
    workflow_task: {
      findMany: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
    process_step_group: {
      findMany: vi.fn(),
      // FSM state resolution (resolveCurrentFsmStateForInstance) — null →
      // callers fall back to currentPhase.
      findFirst: vi.fn(async () => null),
    },
    workflow_states: {
      findFirst: vi.fn(async () => null),
    },
    user: {
      findMany: vi.fn(),
    },
    workflow_action_history: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock('@/core/config/cache/ConfigCacheService', () => ({
  ConfigCacheService: {
    getTerminalStates: vi.fn(async () => new Set(['FinalApproved', 'COMPLETED', 'AdministrativeApproved'])),
  },
}));

describe('Workflow Snapshot Route & Service Robustness', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: any acq_proposal lookup resolves a proposal carrying the
    // workflow_code seed invariant (BR-21/M34); tests override as needed.
    vi.mocked(db.acq_proposal.findUnique).mockImplementation(
      ((async ({ where }: any) => ({
        proposal_id: where?.proposal_id ?? 'unknown',
        workflow_code: 'LAND_SCHEDULE_DP',
        overall_status: 'IN_PROGRESS',
      })) as any)
    );
  });

  describe('1. API Route Parameter & Error Handling', () => {
    it('returns 400 when required parameters are missing', async () => {
      const req = new NextRequest('http://localhost:3000/api/workflow/snapshot///');
      const params = Promise.resolve({ moduleCode: '', entityType: '', entityId: '' });

      const res = await GET(req, { params });
      expect(res.status).toBe(400);

      const json = await res.json();
      expect(json.error).toContain('Missing required parameters');
    });

    it('returns 404 when workflow snapshot returns NOT_FOUND', async () => {
      vi.mocked(db.process_instance.findFirst).mockResolvedValue(null);
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue(null);
      vi.mocked(db.workflow_action_history.findMany).mockResolvedValue([]);

      const req = new NextRequest('http://localhost:3000/api/workflow/snapshot/LAND_SCHEDULE/acq_land_schedule/non-existent-id');
      const params = Promise.resolve({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'non-existent-id',
      });

      const res = await GET(req, { params });
      expect(res.status).toBe(404);

      const json = await res.json();
      expect(json.error).toContain('not found');
    });

    it('returns 200 with snapshot data for valid entity and instance', async () => {
      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-123',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-123',
        current_phase: 'DP_PREPARATION',
        status: 'ACTIVE',
      } as any);

      vi.mocked(db.timeline_event.findMany).mockResolvedValue([]);
      vi.mocked(db.workflow_task.findMany).mockResolvedValue([
        {
          workflow_task_id: 'task-1',
          process_instance_id: 'inst-123',
          phase_code: 'DP_PREPARATION',
          task_type: 'CHECKLIST',
          task_label: 'Preparation Checklist',
          status: 'PENDING',
          is_blocking: true,
          assigned_role: 'unit_office',
          entry_ts: new Date(),
          metadata_json: {},
        } as any,
      ]);
      vi.mocked(db.process_step_group.findMany).mockResolvedValue([
        {
          group_code: 'DP_PREPARATION',
          required_for_transition: 'DP_AREA_REVIEW',
          description: 'Preparation Group',
          process_step_definition: [{ required_role: 'unit_office' }],
        } as any,
      ]);

      const req = new NextRequest('http://localhost:3000/api/workflow/snapshot/LAND_SCHEDULE/acq_land_schedule/prop-123');
      const params = Promise.resolve({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-123',
      });

      const res = await GET(req, { params });
      expect(res.status).toBe(200);

      const json = await res.json();
      expect(json.currentState.stateCode).toBe('DP_PREPARATION');
      expect(json.currentState.label).toBe('Preparation');
      expect(json.pendingActions).toHaveLength(1);
    });
  });

  describe('2. WorkflowSnapshotQueryService Fallbacks', () => {
    it('resolves fallback domain snapshot for LAND_SCHEDULE when no active process_instance exists', async () => {
      vi.mocked(db.process_instance.findFirst).mockResolvedValue(null);
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
        proposal_id: 'prop-fallback-01',
        current_stage_cd: 'DP_AREA_REVIEW',
        overall_status: 'IN_PROGRESS',
        proposal_no: 'PROP/2026/001',
      } as any);
      vi.mocked(db.workflow_action_history.findMany).mockResolvedValue([]);

      const snapshot = await workflowSnapshotQueryService.getSnapshot(
        MODULE_CODES.LAND_SCHEDULE,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop-fallback-01',
        { role: 'area_office' }
      );

      expect(snapshot).toBeDefined();
      expect(snapshot.currentState.stateCode).toBe('DP_AREA_REVIEW');
      expect(snapshot.currentState.isTerminal).toBe(false);
    });

    it('returns NOT_FOUND stateCode when proposal does not exist in acq_proposal and has no instance', async () => {
      vi.mocked(db.process_instance.findFirst).mockResolvedValue(null);
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue(null);
      vi.mocked(db.workflow_action_history.findMany).mockResolvedValue([]);

      const snapshot = await workflowSnapshotQueryService.getSnapshot(
        MODULE_CODES.LAND_SCHEDULE,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'missing-prop-id',
        { role: 'unit_office' }
      );

      expect(snapshot.currentState.stateCode).toBe('NOT_FOUND');
      expect(snapshot.currentState.label).toBe('Entity Not Found');
    });
  });

  describe('3. Non-Current Phase Status: WAITING vs COMPLETED Semantics', () => {
    it('marks non-current phase with genuine pending tasks as WAITING', async () => {
      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-waiting',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-waiting',
        current_phase: 'DP_PREPARATION',
        status: 'ACTIVE',
      } as any);

      vi.mocked(db.timeline_event.findMany).mockResolvedValue([]);
      vi.mocked(db.workflow_task.findMany).mockResolvedValue([
        // Current phase tasks
        {
          workflow_task_id: 't-cur-1',
          process_instance_id: 'inst-waiting',
          phase_code: 'DP_PREPARATION',
          task_type: 'CHECKLIST',
          task_label: 'Preparation Checklist',
          status: 'PENDING',
          is_blocking: true,
          metadata_json: {},
        } as any,
        // Non-current phase tasks with genuine pending task
        {
          workflow_task_id: 't-area-1',
          process_instance_id: 'inst-waiting',
          phase_code: 'DP_AREA_REVIEW',
          task_type: 'REVIEW',
          task_label: 'Area Review Task',
          status: 'PENDING',
          is_blocking: true,
          metadata_json: { action_code: 'AREA_REVIEW' },
        } as any,
      ]);
      vi.mocked(db.process_step_group.findMany).mockResolvedValue([
        {
          group_code: 'DP_PREPARATION',
          required_for_transition: 'DP_AREA_REVIEW',
          process_step_definition: [],
        } as any,
        {
          group_code: 'DP_AREA_REVIEW',
          required_for_transition: 'DP_HQ_REVIEW',
          process_step_definition: [],
        } as any,
      ]);

      const snapshot = await workflowSnapshotQueryService.getSnapshot(
        MODULE_CODES.LAND_SCHEDULE,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop-waiting',
        { role: 'unit_office' }
      );

      const prepAssignment = snapshot.assignments.find(a => a.id === 'phase-DP_PREPARATION');
      const areaAssignment = snapshot.assignments.find(a => a.id === 'phase-DP_AREA_REVIEW');

      expect(prepAssignment?.status).toBe('CURRENT');
      expect(areaAssignment?.status).toBe('WAITING');
      expect(areaAssignment?.pendingActions).toHaveLength(1);
      expect(areaAssignment?.pendingActions?.[0].status).toBe('PENDING');
    });

    it('marks non-current phase as COMPLETED when pending tasks are stale duplicates of completed tasks', async () => {
      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-dups',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-dups',
        current_phase: 'DP_AREA_REVIEW',
        status: 'ACTIVE',
      } as any);

      vi.mocked(db.timeline_event.findMany).mockResolvedValue([]);
      vi.mocked(db.workflow_task.findMany).mockResolvedValue([
        // Historical phase with 1 completed task and 1 duplicate pending task of the same action
        {
          workflow_task_id: 't-prep-1',
          process_instance_id: 'inst-dups',
          phase_code: 'DP_PREPARATION',
          task_type: 'DOCUMENT_SIGNATURE',
          task_label: 'Sign Form XVI',
          status: 'COMPLETED',
          metadata_json: { template_code: 'FORM_XVI' },
        } as any,
        {
          workflow_task_id: 't-prep-2',
          process_instance_id: 'inst-dups',
          phase_code: 'DP_PREPARATION',
          task_type: 'DOCUMENT_SIGNATURE',
          task_label: 'Sign Form XVI',
          status: 'PENDING',
          metadata_json: { template_code: 'FORM_XVI' },
        } as any,
        // Current phase task
        {
          workflow_task_id: 't-area-1',
          process_instance_id: 'inst-dups',
          phase_code: 'DP_AREA_REVIEW',
          task_type: 'REVIEW',
          task_label: 'Area Review Task',
          status: 'PENDING',
          metadata_json: { action_code: 'AREA_REVIEW' },
        } as any,
      ]);
      vi.mocked(db.process_step_group.findMany).mockResolvedValue([]);

      const snapshot = await workflowSnapshotQueryService.getSnapshot(
        MODULE_CODES.LAND_SCHEDULE,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop-dups',
        { role: 'area_office' }
      );

      const prepAssignment = snapshot.assignments.find(a => a.id === 'phase-DP_PREPARATION');
      expect(prepAssignment?.status).toBe('COMPLETED');
      // Duplicate pending task is omitted from pendingActions
      expect(prepAssignment?.pendingActions).toHaveLength(1);
      expect(prepAssignment?.pendingActions?.[0].status).toBe('COMPLETED');
    });

    it('preserves partial completion as WAITING when a non-current phase has both completed and pending tasks', async () => {
      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-partial',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-partial',
        current_phase: 'DP_PREPARATION',
        status: 'ACTIVE',
      } as any);

      vi.mocked(db.timeline_event.findMany).mockResolvedValue([]);
      vi.mocked(db.workflow_task.findMany).mockResolvedValue([
        // Current phase
        {
          workflow_task_id: 't-cur',
          process_instance_id: 'inst-partial',
          phase_code: 'DP_PREPARATION',
          task_type: 'CHECKLIST',
          task_label: 'Checklist',
          status: 'PENDING',
          metadata_json: {},
        } as any,
        // Another phase with 1 completed and 1 different pending task
        {
          workflow_task_id: 't-other-1',
          process_instance_id: 'inst-partial',
          phase_code: 'DP_HQ_REVIEW',
          task_type: 'REVIEW',
          task_label: 'GM Review',
          status: 'COMPLETED',
          metadata_json: { action_code: 'GM_REVIEW' },
        } as any,
        {
          workflow_task_id: 't-other-2',
          process_instance_id: 'inst-partial',
          phase_code: 'DP_HQ_REVIEW',
          task_type: 'REVIEW',
          task_label: 'Legal Review',
          status: 'PENDING',
          metadata_json: { action_code: 'LEGAL_REVIEW' },
        } as any,
      ]);
      vi.mocked(db.process_step_group.findMany).mockResolvedValue([]);

      const snapshot = await workflowSnapshotQueryService.getSnapshot(
        MODULE_CODES.LAND_SCHEDULE,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop-partial',
        { role: 'unit_office' }
      );

      const hqAssignment = snapshot.assignments.find(a => a.id === 'phase-DP_HQ_REVIEW');
      expect(hqAssignment?.status).toBe('WAITING');
      expect(hqAssignment?.pendingActions).toHaveLength(2);
    });
  });
});

