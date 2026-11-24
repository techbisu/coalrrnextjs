import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from '@/app/api/proposals/[id]/cost-sheet/route';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { acqProposalRepository, updateProposalCostSheetUseCase } from '@/infrastructure/di/Container';

const { mockOnCostCalcSubmitted, mockLandAcqWorkflowService } = vi.hoisted(() => {
  const fn = vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false });
  return {
    mockOnCostCalcSubmitted: fn,
    mockLandAcqWorkflowService: {
      onCostCalcSubmitted: fn,
      onPlotAdded: vi.fn().mockResolvedValue(undefined),
      onAdjacentMinesSelected: vi.fn().mockResolvedValue(undefined),
      onMilestoneRecorded: vi.fn().mockResolvedValue(undefined),
      onChecklistSatisfied: vi.fn().mockResolvedValue(undefined),
    },
  };
});

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}));

vi.mock('@/core/workflow/services/resolveCurrentState', () => ({
  resolveCurrentState: vi.fn().mockResolvedValue('Drafting'),
}));

vi.mock('@/core/workflow/services/WorkflowStateService', () => ({
  workflowStateService: {
    allowsEdit: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock('@/modules/land-acquisition/services/LandAcqWorkflowService', () => ({
  LandAcqWorkflowService: vi.fn().mockImplementation(() => mockLandAcqWorkflowService),
  landAcqWorkflowService: mockLandAcqWorkflowService,
}));

describe('PATCH /api/proposals/[id]/cost-sheet — Actor ID Attribution & Safe Skipping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setupProposalMock = () => {
    vi.spyOn(acqProposalRepository, 'getProposalById').mockResolvedValue({
      proposal_id: 'prop-cs-1',
      proposal_no: 'PROP-001',
      proposal_dt: new Date(),
      overall_status: 'Drafting',
      mine_cd: 'MINE-1',
      area_cd: 'AREA-1',
      proj_cd: 'PROJ-1',
      acq_mode_id: 1,
      purpose_justification: 'Test',
      is_within_pr_limit: true,
      requires_board_approval: false,
      entry_by: 'user-1',
    } as any);

    vi.spyOn(updateProposalCostSheetUseCase, 'execute').mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: {
        total_land_cost_est: 5000000,
        grand_total_cost_est: 5000000,
      },
      error: null,
    } as any);
  };

  it('calls onCostCalcSubmitted with valid numeric user ID when auth.user.id is numeric string', async () => {
    setupProposalMock();
    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: { id: '42', roles: ['admin'] } as any,
    } as any);

    const req = new NextRequest('http://localhost:3000/api/proposals/prop-cs-1/cost-sheet', {
      method: 'PATCH',
      body: JSON.stringify({ total_land_cost_est: 5000000 }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: 'prop-cs-1' }) });
    expect(res.status).toBe(200);

    expect(mockOnCostCalcSubmitted).toHaveBeenCalledWith(
      'prop-cs-1',
      42,
      expect.objectContaining({ isPrivileged: true })
    );
  });

  it('skips onCostCalcSubmitted and logs warning when auth.user.id is non-numeric', async () => {
    setupProposalMock();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: { id: 'non-numeric-uuid', roles: ['admin'] } as any,
    } as any);

    const req = new NextRequest('http://localhost:3000/api/proposals/prop-cs-1/cost-sheet', {
      method: 'PATCH',
      body: JSON.stringify({ total_land_cost_est: 5000000 }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: 'prop-cs-1' }) });
    expect(res.status).toBe(200);

    // Mutation skipped
    expect(mockOnCostCalcSubmitted).not.toHaveBeenCalled();
    // Warning logged
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Skipping workflow onCostCalcSubmitted: invalid or missing numeric user ID'),
      expect.objectContaining({ userId: 'non-numeric-uuid' })
    );
  });

  it('skips onCostCalcSubmitted and logs warning when auth.user.id is missing/undefined', async () => {
    setupProposalMock();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: { id: undefined, roles: ['admin'] } as any,
    } as any);

    const req = new NextRequest('http://localhost:3000/api/proposals/prop-cs-1/cost-sheet', {
      method: 'PATCH',
      body: JSON.stringify({ total_land_cost_est: 5000000 }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: 'prop-cs-1' }) });
    expect(res.status).toBe(200);

    // Mutation skipped
    expect(mockOnCostCalcSubmitted).not.toHaveBeenCalled();
    // Warning logged
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Skipping workflow onCostCalcSubmitted: invalid or missing numeric user ID'),
      expect.objectContaining({ userId: undefined })
    );
  });
});
