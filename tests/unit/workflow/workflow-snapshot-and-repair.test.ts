import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';
import { workflowRepairService } from '@/core/workflow/services/WorkflowRepairService';
import {
  workflowFallbackSnapshotService,
  formatPhaseLabel,
} from '@/core/workflow/services/WorkflowFallbackSnapshotService';

vi.mock('@/lib/db', () => ({
  db: {
    process: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
    workflow_action: {
      findMany: vi.fn(),
    },
    record: {
      findFirst: vi.fn(),
    },
    payroll: {
      findFirst: vi.fn(),
    },
    compensation_payroll: {
      findFirst: vi.fn(),
    },
    application: {
      findFirst: vi.fn(),
    },
    project: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock('@/modules/land-acquisition/services/LandAcqWorkflowService', () => ({
  landAcqWorkflowService: {
    initProposalWorkflow: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: { instanceId: 'proc-123' } }),
  },
}));

vi.mock('@/core/workflow/guards/ChecklistFullySatisfiedGuard', () => ({
  checklistFullySatisfiedGuard: {
    checkPhaseChecklistRequirement: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: true }),
  },
}));

describe('Review Items 8.4 & 8.5: Workflow Snapshot & Self-Healing Architecture', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('formatPhaseLabel helper', () => {
    it('returns warning label for NO_WORKFLOW_INSTANCE', () => {
      expect(formatPhaseLabel('NO_WORKFLOW_INSTANCE')).toBe(
        'No active workflow process found — contact administrator'
      );
    });

    it('formats snake_case and SCREAMING_SNAKE_CASE to Title Case', () => {
      expect(formatPhaseLabel('CBA_PREPARATION')).toBe('Cba Preparation');
      expect(formatPhaseLabel('AWAITING_DISPATCH')).toBe('Awaiting Dispatch');
      expect(formatPhaseLabel('form_v_submitted')).toBe('Form V Submitted');
    });

    it('formats PascalCase into spaced words', () => {
      expect(formatPhaseLabel('AdministrativeApproval')).toBe('Administrative Approval');
      expect(formatPhaseLabel('GazetteS4Pending')).toBe('Gazette S4 Pending');
      expect(formatPhaseLabel('Drafting')).toBe('Drafting');
    });

    it('handles empty string gracefully', () => {
      expect(formatPhaseLabel('')).toBe('');
    });
  });

  describe('WorkflowRepairService (Review Item 8.4)', () => {
    it('fails loud when userId is missing or <= 0 (never uses sentinel userId = 1)', async () => {
      const resMissing = await workflowRepairService.repairWorkflow({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-1',
      });
      expect(resMissing.isFailure).toBe(true);
      expect(resMissing.error).toBe('Valid authenticated actor ID is required for workflow repair.');

      const resZero = await workflowRepairService.repairWorkflow({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-1',
        userId: 0,
      });
      expect(resZero.isFailure).toBe(true);
      expect(resZero.error).toBe('Valid authenticated actor ID is required for workflow repair.');

      const resNegative = await workflowRepairService.repairWorkflow({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-1',
        userId: -5,
      });
      expect(resNegative.isFailure).toBe(true);
      expect(resNegative.error).toBe('Valid authenticated actor ID is required for workflow repair.');
    });

    it('fails loud when proposal is missing in database', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValue(null as any);
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue(null as any);

      const res = await workflowRepairService.repairWorkflow({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'missing-prop',
        userId: 42,
      });

      expect(res.isFailure).toBe(true);
      expect(res.error).toBe(
        'No active workflow process found. Automatic initialization requires verified acquisition mode and authenticated actor.'
      );
    });

    it('fails loud when acq_mode_id is missing or invalid (never assumes mode 1 / CBA)', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValue(null as any);
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
        proposal_id: 'prop-no-mode',
        acq_mode_id: null as any,
      } as any);

      const res = await workflowRepairService.repairWorkflow({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-no-mode',
        userId: 42,
      });

      expect(res.isFailure).toBe(true);
      expect(res.error).toBe(
        'No active workflow process found. Automatic initialization requires verified acquisition mode and authenticated actor.'
      );
    });

    it('initializes proposal workflow using verified DB acquisition mode and authenticated actor ID', async () => {
      vi.mocked(db.process.findFirst)
        .mockResolvedValueOnce(null as any) // first call: no instance exists
        .mockResolvedValueOnce({ id: 'proc-spawned', entity_id: 'prop-rfctlarr' } as any); // after init
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
        proposal_id: 'prop-rfctlarr',
        acq_mode_id: 2, // RFCTLARR
      } as any);

      const { landAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');

      const res = await workflowRepairService.repairWorkflow({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-rfctlarr',
        userId: 105,
      });

      expect(res.isSuccess).toBe(true);
      expect(res.value?.repaired).toBe(true);
      expect(res.value?.actionsTaken).toContain('INITIALIZED_PROPOSAL_WORKFLOW');
      // Verified exact authentic acq_mode_id (2) and actor ID (105) passed
      expect(landAcqWorkflowService.initProposalWorkflow).toHaveBeenCalledWith('prop-rfctlarr', 2, 105);
    });
  });

  describe('WorkflowFallbackSnapshotService (Review Items 8.4 & 8.5)', () => {
    it('returns NO_WORKFLOW_INSTANCE warning snapshot when proposal does not exist', async () => {
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue(null as any);
      vi.mocked(db.process.findFirst).mockResolvedValue(null as any);
      vi.mocked(db.workflow_action.findMany).mockResolvedValue([] as any);

      const snapshot = await workflowFallbackSnapshotService.buildEntityFallbackSnapshot(
        MODULE_CODES.LAND_SCHEDULE,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'missing-prop',
        { userId: 42, userName: 'Officer Test', role: 'Surveyor' }
      );

      expect(snapshot.currentState.stateCode).toBe('NO_WORKFLOW_INSTANCE');
      expect(snapshot.currentState.label).toBe(
        'No active workflow process found — contact administrator'
      );
      expect(snapshot.currentState.color).toBe('amber');
      expect(snapshot.currentUserCapabilities.canPerformTransition).toBe(false);
      expect(snapshot.currentAssignment.assignedRole).toBe('Administrator');
      expect(snapshot.currentAssignment.isCurrentUserAssigned).toBe(false);
    });

    it('returns NO_WORKFLOW_INSTANCE warning snapshot when proposal exists but process is missing', async () => {
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
        proposal_id: 'prop-orphan',
        acq_mode_id: 1,
        overall_status: 'DRAFT',
      } as any);
      vi.mocked(db.process.findFirst).mockResolvedValue(null as any);
      vi.mocked(db.workflow_action.findMany).mockResolvedValue([] as any);

      const snapshot = await workflowFallbackSnapshotService.buildEntityFallbackSnapshot(
        MODULE_CODES.LAND_SCHEDULE,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop-orphan',
        { userId: 42, userName: 'Officer Test', role: 'Surveyor' }
      );

      expect(snapshot.currentState.stateCode).toBe('NO_WORKFLOW_INSTANCE');
      expect(snapshot.currentState.label).toBe(
        'No active workflow process found — contact administrator'
      );
      expect(snapshot.currentUserCapabilities.canPerformTransition).toBe(false);
    });

    it('dynamically resolves phase labels from FlowDefinition when process exists', async () => {
      vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
        proposal_id: 'prop-active',
        acq_mode_id: 1,
        overall_status: 'IN_PROGRESS',
      } as any);
      vi.mocked(db.process.findFirst).mockResolvedValue({
        id: 'proc-active',
        flow_code: 'LAND_SCHEDULE_CBA',
        state: 'CROSS_COLLIERY_VERIFICATION',
      } as any);
      vi.mocked(db.workflow_action.findMany).mockResolvedValue([] as any);

      const snapshot = await workflowFallbackSnapshotService.buildEntityFallbackSnapshot(
        MODULE_CODES.LAND_SCHEDULE,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop-active',
        { userId: 42, userName: 'Officer Test', role: 'UnitOffice' }
      );

      expect(snapshot.currentState.stateCode).toBe('CROSS_COLLIERY_VERIFICATION');
      // Sourced dynamically from landAcquisitionCbaFlow metadata, not hardcoded map!
      expect(snapshot.currentState.label).toBe('Cross-Colliery Verification');
      expect(snapshot.currentState.color).toBe('blue');
      expect(snapshot.currentUserCapabilities.canPerformTransition).toBe(true);
    });

    it('resolves Possession flow labels dynamically from FlowDefinition', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValue({
        id: 'proc-poss',
        flow_code: 'POSSESSION',
        state: 'GEOTAG_VERIFIED',
      } as any);
      vi.mocked(db.workflow_action.findMany).mockResolvedValue([] as any);

      const snapshot = await workflowFallbackSnapshotService.buildEntityFallbackSnapshot(
        MODULE_CODES.POSSESSION,
        CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
        'poss-1',
        { userId: 50, userName: 'Colliery Surveyor', role: 'Colliery Surveyor' }
      );

      expect(snapshot.currentState.stateCode).toBe('GEOTAG_VERIFIED');
      expect(snapshot.currentState.label).toBe('Geodesic Boundary Verified');
      expect(snapshot.currentState.isTerminal).toBe(false);
    });

    it('marks SIGNED_LOCKED as terminal for Possession flow snapshots', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValue({
        id: 'proc-poss-locked',
        flow_code: 'POSSESSION',
        state: 'SIGNED_LOCKED',
      } as any);
      vi.mocked(db.workflow_action.findMany).mockResolvedValue([] as any);

      const snapshot = await workflowFallbackSnapshotService.buildEntityFallbackSnapshot(
        MODULE_CODES.POSSESSION,
        CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
        'poss-2',
        { userId: 51, userName: 'Mine Manager', role: 'Mine Manager' }
      );

      expect(snapshot.currentState.stateCode).toBe('SIGNED_LOCKED');
      expect(snapshot.currentState.label).toBe('Possession Sealed & Locked');
      expect(snapshot.currentState.isTerminal).toBe(true);
    });

    it('defaults EMPLOYMENT_APP fallback state to POOLING and populates availableTransitions via buildTransitionOptions', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValue(null as any);
      vi.mocked((db as any).application.findFirst).mockResolvedValue(null as any);
      vi.mocked(db.workflow_action.findMany).mockResolvedValue([] as any);

      const snapshot = await workflowFallbackSnapshotService.buildEntityFallbackSnapshot(
        MODULE_CODES.EMPLOYMENT_APP,
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        'emp-app-new',
        { userId: 60, userName: 'Surveyor Test', role: 'Surveyor' }
      );

      expect(snapshot.currentState.stateCode).toBe('POOLING');
      expect(snapshot.currentState.label).toBe('Nominee Pooling');
      expect(snapshot.currentState.isTerminal).toBe(false);
      expect(snapshot.availableTransitions.length).toBeGreaterThan(0);
      expect(snapshot.availableTransitions.some((t) => t.toState === 'THRESHOLD_MET')).toBe(true);
      expect(snapshot.availableTransitions.some((t) => t.toState === 'REJECTED')).toBe(true);
    });

    it('resolves EMPLOYMENT_APP process state and populates availableTransitions via buildTransitionOptions', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValue({
        id: 'proc-emp-1',
        flow_code: 'EMPLOYMENT_APP',
        state: 'UNIT_VERIFICATION',
      } as any);
      vi.mocked(db.workflow_action.findMany).mockResolvedValue([] as any);

      const snapshot = await workflowFallbackSnapshotService.buildEntityFallbackSnapshot(
        MODULE_CODES.EMPLOYMENT_APP,
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        'emp-app-active',
        { userId: 61, userName: 'Colliery Manager', role: 'CollieryManager' }
      );

      expect(snapshot.currentState.stateCode).toBe('UNIT_VERIFICATION');
      expect(snapshot.currentState.label).toBe('Colliery/Unit Verification & Scrutiny');
      expect(snapshot.currentState.isTerminal).toBe(false);
      expect(snapshot.availableTransitions.some((t) => t.toState === 'AREA_VERIFICATION')).toBe(true);
      expect(snapshot.availableTransitions.some((t) => t.toState === 'FORM_V_SUBMITTED')).toBe(true);
    });
  });
});
