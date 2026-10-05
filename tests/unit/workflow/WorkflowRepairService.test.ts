import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { workflowRepairService } from '@/core/workflow/services/WorkflowRepairService';
import { POST as repairRoutePost } from '@/app/api/workflow/repair/route';
import { POST as snapshotRepairRoutePost } from '@/app/api/workflow/snapshot/[moduleCode]/[entityType]/[entityId]/repair/route';
import { workflowRepairHandler } from '@/core/jobs/handlers/workflowRepair.job';
import { db } from '@/lib/db';
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config';
import { getCurrentUser } from '@/lib/auth';

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: {
    process_instance: {
      findFirst: vi.fn(),
    },
    workflow_task: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock('@/modules/land-acquisition/services/LandAcqWorkflowService', () => {
  return {
    LandAcqWorkflowService: vi.fn().mockImplementation(() => ({
      initProposalWorkflow: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: { instanceId: 'inst-new' } }),
      onAdjacentMinesSelected: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: undefined }),
      onCostCalcSubmitted: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: undefined }),
    })),
  };
});

vi.mock('@/modules/paf/services/PafWorkflowService', () => {
  return {
    PafWorkflowService: vi.fn().mockImplementation(() => ({
      initPafWorkflow: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: { instanceId: 'paf-inst-new' } }),
    })),
  };
});

describe('WorkflowRepairService & Controlled Repair Endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. WorkflowRepairService', () => {
    it('initializes proposal workflow when instance is missing and proposal exists', async () => {
      vi.mocked(db.process_instance.findFirst)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'inst-spawned',
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: 'prop-1',
          current_phase: 'DP_PREPARATION',
          status: 'ACTIVE',
        } as any);

      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
        proposal_id: 'prop-1',
        acq_mode_id: 2,
      } as any);

      vi.mocked(db.workflow_task.findMany).mockResolvedValue([
        {
          workflow_task_id: 't-1',
          phase_code: 'DP_PREPARATION',
          status: 'PENDING',
        } as any,
      ]);

      const result = await workflowRepairService.repairWorkflow({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-1',
        userId: 1,
      });

      expect(result.isSuccess).toBe(true);
      if (result.isSuccess) {
        expect(result.value.repaired).toBe(true);
        expect(result.value.actionsTaken).toContain('INITIALIZED_PROPOSAL_WORKFLOW');
      }
    });

    it('initializes PAF workflow when entity is paf_family and instance is missing', async () => {
      vi.mocked(db.process_instance.findFirst)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'paf-inst-1',
          entity_type: 'paf_family',
          entity_id: 'paf-10',
          current_phase: 'INITIATION',
          status: 'ACTIVE',
        } as any);

      vi.mocked(db.workflow_task.findMany).mockResolvedValue([]);

      const result = await workflowRepairService.repairWorkflow({
        moduleCode: 'PAF_CENSUS',
        entityType: 'paf_family',
        entityId: 'paf-10',
        userId: 1,
      });

      expect(result.isSuccess).toBe(true);
      if (result.isSuccess) {
        expect(result.value.repaired).toBe(true);
        expect(result.value.actionsTaken).toContain('INITIALIZED_PAF_WORKFLOW');
      }
    });

    it('replenishes tasks when active instance has 0 tasks during initial phase', async () => {
      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-empty-phase',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-2',
        current_phase: 'INITIATION',
        status: 'ACTIVE',
      } as any);

      // Initially 0 tasks in current phase
      vi.mocked(db.workflow_task.findMany)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          { workflow_task_id: 't-spawned', phase_code: 'INITIATION', status: 'PENDING' } as any,
        ]);

      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
        proposal_id: 'prop-2',
        acq_mode_id: 1,
      } as any);

      const result = await workflowRepairService.repairWorkflow({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-2',
        userId: 1,
      });

      expect(result.isSuccess).toBe(true);
      if (result.isSuccess) {
        expect(result.value.repaired).toBe(true);
        expect(result.value.actionsTaken).toContain('SPAWNED_INITIAL_TASKS');
      }
    });
  });

  describe('2. POST /api/workflow/repair', () => {
    it('returns 401 when unauthenticated', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue(null);
      const req = new NextRequest('http://localhost:3000/api/workflow/repair', {
        method: 'POST',
        body: JSON.stringify({
          moduleCode: 'LAND_SCHEDULE',
          entityType: 'acq_land_schedule',
          entityId: 'prop-1',
        }),
      });

      const res = await repairRoutePost(req);
      expect(res.status).toBe(401);
    });

    it('returns 400 when payload is invalid', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({ id: '1', roles: ['admin'] } as any);
      const req = new NextRequest('http://localhost:3000/api/workflow/repair', {
        method: 'POST',
        body: JSON.stringify({ moduleCode: '' }),
      });

      const res = await repairRoutePost(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain('Invalid repair request');
    });

    it('returns 200 with repair results on valid request', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({ id: '1', roles: ['admin'] } as any);
      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-ok',
        entity_type: 'acq_land_schedule',
        entity_id: 'prop-1',
        current_phase: 'DP_PREPARATION',
        status: 'ACTIVE',
      } as any);
      vi.mocked(db.workflow_task.findMany).mockResolvedValue([
        { workflow_task_id: 't-1', phase_code: 'DP_PREPARATION', status: 'PENDING' } as any,
      ]);
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
        proposal_id: 'prop-1',
      } as any);

      const req = new NextRequest('http://localhost:3000/api/workflow/repair', {
        method: 'POST',
        body: JSON.stringify({
          moduleCode: 'LAND_SCHEDULE',
          entityType: 'acq_land_schedule',
          entityId: 'prop-1',
        }),
      });

      const res = await repairRoutePost(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.ok).toBe(true);
      expect(data.processInstanceId).toBe('inst-ok');
    });
  });

  describe('3. POST /api/workflow/snapshot/[moduleCode]/[entityType]/[entityId]/repair', () => {
    it('returns 401 when unauthenticated', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue(null);
      const req = new NextRequest('http://localhost:3000/api/workflow/snapshot/LAND_SCHEDULE/acq_land_schedule/prop-1/repair', {
        method: 'POST',
      });
      const params = Promise.resolve({
        moduleCode: 'LAND_SCHEDULE',
        entityType: 'acq_land_schedule',
        entityId: 'prop-1',
      });

      const res = await snapshotRepairRoutePost(req, { params });
      expect(res.status).toBe(401);
    });

    it('returns 200 with repair results when authenticated', async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({ id: '1', roles: ['admin'] } as any);
      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-param',
        entity_type: 'acq_land_schedule',
        entity_id: 'prop-1',
        current_phase: 'DP_PREPARATION',
        status: 'ACTIVE',
      } as any);
      vi.mocked(db.workflow_task.findMany).mockResolvedValue([
        { workflow_task_id: 't-1', phase_code: 'DP_PREPARATION', status: 'PENDING' } as any,
      ]);
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
        proposal_id: 'prop-1',
      } as any);

      const req = new NextRequest('http://localhost:3000/api/workflow/snapshot/LAND_SCHEDULE/acq_land_schedule/prop-1/repair', {
        method: 'POST',
      });
      const params = Promise.resolve({
        moduleCode: 'LAND_SCHEDULE',
        entityType: 'acq_land_schedule',
        entityId: 'prop-1',
      });

      const res = await snapshotRepairRoutePost(req, { params });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.ok).toBe(true);
      expect(data.processInstanceId).toBe('inst-param');
    });
  });

  describe('4. Background Job: workflowRepairHandler', () => {
    it('executes repair job without throwing for valid payload', async () => {
      vi.mocked(db.process_instance.findFirst).mockResolvedValue({
        id: 'inst-job',
        entity_type: 'acq_land_schedule',
        entity_id: 'prop-job',
        current_phase: 'DP_PREPARATION',
        status: 'ACTIVE',
      } as any);
      vi.mocked(db.workflow_task.findMany).mockResolvedValue([
        { workflow_task_id: 't-job', phase_code: 'DP_PREPARATION', status: 'PENDING' } as any,
      ]);
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
        proposal_id: 'prop-job',
      } as any);

      await expect(
        workflowRepairHandler({
          moduleCode: 'LAND_SCHEDULE',
          entityType: 'acq_land_schedule',
          entityId: 'prop-job',
          userId: 1,
        })
      ).resolves.not.toThrow();
    });
  });
});
