import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '@/lib/db';

vi.mock('@/lib/db', () => ({
  db: {
    process: {
      findFirst: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock('@/core/workflow/spine/registry', () => ({
  resolveFlow: vi.fn(),
  getAllowedTransitions: vi.fn(),
}));

vi.mock('@/core/workflow/spine/guards', () => ({
  GUARDS: {},
}));

import { WorkflowSnapshotQueryService } from '@/core/workflow/services/WorkflowSnapshotQueryService';
import { resolveFlow, getAllowedTransitions } from '@/core/workflow/spine/registry';
import { GUARDS } from '@/core/workflow/spine/guards';

const mockProcess = {
  id: 'proc-1',
  flow_code: 'LAND_SCHEDULE_DP',
  state: 'CMD_SANCTION_PENDING',
  entity_type: 'acq_land_schedule',
  entity_id: 'prop-1',
  created_at: new Date(),
  claimed_by: null,
  pending_review: null,
  state_entered_at: new Date(),
};

const mockFlow = {
  flowCode: 'LAND_SCHEDULE_DP',
  transitions: [
    {
      action: 'SANCTION',
      from: 'CMD_SANCTION_PENDING',
      to: 'ADMINISTRATIVE_APPROVAL',
      requiredRoles: ['GMLre', 'Admin'],
      guards: ['dossierSealed', 'milestoneRecorded', 'documentsSigned'],
      requiredMilestone: 'CMD_SANCTION',
      requiredSignatures: [{ templateCode: 'FORM_XXI', stage: 'AREA_VETTING' }],
      metadata: { label: 'Sanction Proposal', variant: 'primary' },
    },
  ],
};

let mockGuardResults: Record<string, { passed: boolean; reason?: string }>;

function setupMocks(guardResults: Record<string, { passed: boolean; reason?: string }>) {
  (resolveFlow as any).mockReturnValue(mockFlow);
  (getAllowedTransitions as any).mockReturnValue(mockFlow.transitions);
  Object.entries(guardResults).forEach(([name, result]) => {
    (GUARDS as any)[name] = vi.fn().mockResolvedValue(result);
  });
}

const context = {
  userId: 106,
  userName: 'P. Sengupta',
  role: 'GMLre',
  user: {
    id: 'usr-gmlre-01',
    name: 'P. Sengupta',
    roles: ['GMLre'],
    permissions: ['project.view', 'proposal.view', 'proposal.approve', 'workflow.approve'],
  },
};

describe('WorkflowSnapshotQueryService — pending action assembler', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
      proposal_id: 'prop-1',
      acq_mode_id: BigInt(1),
      overall_status: 'IN_PROGRESS',
    } as any);
  });

  it('returns base snapshot when no process exists', async () => {
    vi.mocked(db.process.findFirst).mockResolvedValue(null);

    const service = new WorkflowSnapshotQueryService();
    const snap = await service.getSnapshot(
      'LAND_SCHEDULE_DP',
      'acq_land_schedule',
      'prop-1',
      context,
    );

    expect(snap.availableTransitions).toEqual([]);
    expect(snap.pendingActions).toEqual([]);
    expect(snap.currentUserCapabilities.canPerformTransition).toBe(false);
    expect(snap.currentUserCapabilities.canSignPendingDocument).toBe(false);
    expect(snap.currentUserCapabilities.canRecordMilestone).toBe(false);
  });

  it('returns base snapshot when flow resolution fails', async () => {
    vi.mocked(db.process.findFirst).mockResolvedValue(mockProcess);
    setupMocks({
      dossierSealed: { passed: false, reason: 'DOSSIER_NOT_SEALED' },
      milestoneRecorded: { passed: false, reason: 'MILESTONE_NOT_RECORDED' },
      documentsSigned: { passed: false, reason: 'FORM_XXI_NOT_SIGNED' },
    });
    (resolveFlow as any).mockImplementation(() => {
      throw new Error('Flow not found');
    });

    const service = new WorkflowSnapshotQueryService();
    const snap = await service.getSnapshot(
      'LAND_SCHEDULE_DP',
      'acq_land_schedule',
      'prop-1',
      context,
    );

    expect(snap.availableTransitions).toEqual([]);
    expect(snap.pendingActions).toEqual([]);
  });

  it('populates pending actions and blocking reasons when guards fail for authorized user', async () => {
    vi.mocked(db.process.findFirst).mockResolvedValue(mockProcess);
    setupMocks({
      dossierSealed: { passed: false, reason: 'DOSSIER_NOT_SEALED' },
      milestoneRecorded: { passed: false, reason: 'MILESTONE_NOT_RECORDED' },
      documentsSigned: { passed: false, reason: 'FORM_XXI_NOT_SIGNED' },
    });

    const service = new WorkflowSnapshotQueryService();
    const snap = await service.getSnapshot(
      'LAND_SCHEDULE_DP',
      'acq_land_schedule',
      'prop-1',
      context,
    );

    // Transition should exist but not be allowed (guards failed)
    const sanctionTrans = snap.availableTransitions.find(
      (t) => t.name === 'SANCTION',
    );
    expect(snap.availableTransitions.length).toBeGreaterThan(0);
    expect(snap.availableTransitions[0].name).toBe('SANCTION');
    expect(sanctionTrans?.isAllowed).toBe(false);
    expect(sanctionTrans?.disabledReason).toBe('Guards not satisfied');
    expect(sanctionTrans?.guards?.blockingReasons).toHaveLength(3);
    expect(sanctionTrans?.guards?.blockingReasons?.[0]?.code).toBe('dossierSealed');

    // Pending actions should be created for each failed guard
    expect(snap.pendingActions.length).toBe(3);
    const docSigAction = snap.pendingActions.find(
      (p) => p.type === 'DOCUMENT_SIGNATURE',
    );
    expect(docSigAction).toBeDefined();
    expect(docSigAction?.code).toBe('documentsSigned');
    expect(docSigAction?.classification).toBe('ACTIONABLE_BY_ME');
    expect(docSigAction?.isAuthorizedForCurrentUser).toBe(true);

    const milestoneAction = snap.pendingActions.find(
      (p) => p.type === 'MILESTONE',
    );
    expect(milestoneAction).toBeDefined();
    expect(milestoneAction?.code).toBe('milestoneRecorded');

    // Capabilities
    expect(snap.currentUserCapabilities.canPerformTransition).toBe(false);
    expect(snap.currentUserCapabilities.canSignPendingDocument).toBe(true);
    expect(snap.currentUserCapabilities.canRecordMilestone).toBe(true);

    // Summary
    expect(snap.pendingWorkSummary?.actionableByMeCount).toBe(3);
    expect(snap.pendingWorkSummary?.waitingOnOthersCount).toBe(0);
    expect(snap.pendingWorkSummary?.blockedCount).toBe(0);
  });

  it('marks transition as allowed when all guards pass', async () => {
    vi.mocked(db.process.findFirst).mockResolvedValue(mockProcess);
    setupMocks({
      dossierSealed: { passed: true },
      milestoneRecorded: { passed: true },
      documentsSigned: { passed: true },
    });

    const service = new WorkflowSnapshotQueryService();
    const snap = await service.getSnapshot(
      'LAND_SCHEDULE_DP',
      'acq_land_schedule',
      'prop-1',
      context,
    );

    const sanctionTrans = snap.availableTransitions.find(
      (t) => t.name === 'SANCTION',
    );
    expect(sanctionTrans?.isAllowed).toBe(true);
    expect(sanctionTrans?.disabledReason).toBeUndefined();
    expect(sanctionTrans?.guards?.canExecute).toBe(true);

    expect(snap.pendingActions.length).toBe(0);
    expect(snap.currentUserCapabilities.canPerformTransition).toBe(true);
    expect(snap.currentUserCapabilities.canSignPendingDocument).toBe(false);
    expect(snap.currentUserCapabilities.canRecordMilestone).toBe(false);
  });

  it('classifies as NOT_AUTHORIZED when user lacks required role', async () => {
    const unauthorizedContext = {
      ...context,
      role: 'Surveyor',
      user: {
        ...context.user,
        roles: ['Surveyor'],
        permissions: ['project.view', 'proposal.view'],
      },
    };

    vi.mocked(db.process.findFirst).mockResolvedValue(mockProcess);
    setupMocks({
      dossierSealed: { passed: false, reason: 'DOSSIER_NOT_SEALED' },
      milestoneRecorded: { passed: false, reason: 'MILESTONE_NOT_RECORDED' },
      documentsSigned: { passed: false, reason: 'FORM_XXI_NOT_SIGNED' },
    });

    const service = new WorkflowSnapshotQueryService();
    const snap = await service.getSnapshot(
      'LAND_SCHEDULE_DP',
      'acq_land_schedule',
      'prop-1',
      unauthorizedContext,
    );

    const sanctionTrans = snap.availableTransitions.find(
      (t) => t.name === 'SANCTION',
    );
    expect(sanctionTrans?.isAllowed).toBe(false);
    expect(sanctionTrans?.disabledReason).toBe(
      'Role not authorized for this transition',
    );

    const pending = snap.pendingActions.find(
      (p) => p.classification === 'NOT_AUTHORIZED',
    );
    expect(pending).toBeDefined();
    expect(pending?.isAuthorizedForCurrentUser).toBe(false);

    expect(snap.currentUserCapabilities.canPerformTransition).toBe(false);
    expect(snap.pendingWorkSummary?.blockedCount).toBe(3);
  });
});

