import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';
import { CreateRnrPayrollUseCase } from '@/application/use-cases/rnr-payrolls/CreateRnrPayrollUseCase';
import { PrismaRnrPayrollRepository } from '@/infrastructure/persistence/repositories/PrismaRnrPayrollRepository';

const { mockFindProposal, mockExecuteRaw, mockPayrollCreate } = vi.hoisted(() => ({
  mockFindProposal: vi.fn(),
  mockExecuteRaw: vi.fn(),
  mockPayrollCreate: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: {
    acq_proposal: {
      findUnique: mockFindProposal,
    },
    $executeRaw: mockExecuteRaw,
    payroll: {
      create: mockPayrollCreate,
      count: vi.fn().mockResolvedValue(0),
    },
  },
}));

describe('M7 R&R Payroll Creation — BR-65 Acquisition Mode Consistency', () => {
  let repo: PrismaRnrPayrollRepository;
  let useCase: CreateRnrPayrollUseCase;
  const dpProposalId = 'd2202845-e43e-4df5-a874-76a03b61138f';

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecuteRaw.mockResolvedValue(1);
    repo = new PrismaRnrPayrollRepository();
    useCase = new CreateRnrPayrollUseCase(repo, {
      engine: { createProcess: vi.fn().mockResolvedValue(undefined) } as any,
    });
  });

  it('creates an R&R payroll on a Direct Purchase proposal (acq_mode_id=6) with matching mode', async () => {
    mockFindProposal.mockResolvedValue({
      proposal_id: dpProposalId,
      proj_cd: 'PROJ_DP',
      acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
      project: { projNm: 'Direct Purchase Project' },
    });

    const result = await useCase.execute({
      proposal_id: dpProposalId,
      acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
      is_rfctlarr_mode: false,
    });

    expect(result.isSuccess).toBe(true);
    expect(result.value!.acq_mode_id).toBe(ACQ_MODE_ID.DIRECT_PURCHASE);
    expect(result.value!.proposal_acq_mode_id).toBe(ACQ_MODE_ID.DIRECT_PURCHASE);
    expect(result.value!.is_rfctlarr_mode).toBe(false);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1);
  });

  it('derives Direct Purchase mode (acq_mode_id=6) when caller omits acq_mode_id', async () => {
    mockFindProposal.mockResolvedValue({
      proposal_id: dpProposalId,
      proj_cd: 'PROJ_DP',
      acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
      project: { projNm: 'Direct Purchase Project' },
    });

    const result = await useCase.execute({
      proposal_id: dpProposalId,
    });

    expect(result.isSuccess).toBe(true);
    expect(result.value!.acq_mode_id).toBe(ACQ_MODE_ID.DIRECT_PURCHASE);
    expect(result.value!.is_rfctlarr_mode).toBe(false);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1);
  });

  it('derives RFCTLARR mode and true is_rfctlarr_mode when caller omits both', async () => {
    mockFindProposal.mockResolvedValue({
      proposal_id: dpProposalId,
      proj_cd: 'PROJ_RF',
      acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
      project: { projNm: 'RFCTLARR Project' },
    });

    const result = await useCase.execute({
      proposal_id: dpProposalId,
    });

    expect(result.isSuccess).toBe(true);
    expect(result.value!.acq_mode_id).toBe(ACQ_MODE_ID.RFCTLARR);
    expect(result.value!.is_rfctlarr_mode).toBe(true);
  });

  it('rejects conflicting acq_mode_id (e.g. 3 vs proposal 6) with ACQ_MODE_CONFLICT and writes no row', async () => {
    mockFindProposal.mockResolvedValue({
      proposal_id: dpProposalId,
      proj_cd: 'PROJ_DP',
      acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
      project: { projNm: 'Direct Purchase Project' },
    });

    const result = await useCase.execute({
      proposal_id: dpProposalId,
      acq_mode_id: ACQ_MODE_ID.GOVT_TRANSFER,
      is_rfctlarr_mode: false,
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('ACQ_MODE_CONFLICT');
    expect(result.error).toContain(`acq_mode_id=${ACQ_MODE_ID.GOVT_TRANSFER}`);
    expect(result.error).toContain(`acq_mode_id=${ACQ_MODE_ID.DIRECT_PURCHASE}`);
    expect(mockExecuteRaw).not.toHaveBeenCalled();
    expect(mockPayrollCreate).not.toHaveBeenCalled();
  });

  it('rejects is_rfctlarr_mode=true on a Direct Purchase proposal (acq_mode_id=6) with ACQ_MODE_CONFLICT', async () => {
    mockFindProposal.mockResolvedValue({
      proposal_id: dpProposalId,
      proj_cd: 'PROJ_DP',
      acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
      project: { projNm: 'Direct Purchase Project' },
    });

    const result = await useCase.execute({
      proposal_id: dpProposalId,
      is_rfctlarr_mode: true,
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('ACQ_MODE_CONFLICT');
    expect(mockExecuteRaw).not.toHaveBeenCalled();
    expect(mockPayrollCreate).not.toHaveBeenCalled();
  });

  it('fails closed with ACQ_MODE_UNRESOLVED when proposal has null acq_mode_id', async () => {
    mockFindProposal.mockResolvedValue({
      proposal_id: dpProposalId,
      proj_cd: 'PROJ_NULL',
      acq_mode_id: null,
      project: { projNm: 'Null Mode Project' },
    });

    const result = await useCase.execute({
      proposal_id: dpProposalId,
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('ACQ_MODE_UNRESOLVED');
    expect(mockExecuteRaw).not.toHaveBeenCalled();
    expect(mockPayrollCreate).not.toHaveBeenCalled();
  });
});
