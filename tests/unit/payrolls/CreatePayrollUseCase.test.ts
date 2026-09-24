import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CreatePayrollUseCase } from '@/application/use-cases/payrolls/CreatePayrollUseCase';
import { IPayrollsRepository, PayrollHeader } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('CreatePayrollUseCase Unit Tests', () => {
  let mockRepo: IPayrollsRepository;
  let useCase: CreatePayrollUseCase;

  const sampleLockedProject = {
    projCd: 'PROJ-LOCKED-01',
    projNm: 'Bankola CoalMine OCP Phase-I',
    lockedAt: new Date('2026-09-21T09:13:41.245Z'),
    status: 1,
    isActive: true,
  };

  const sampleUnlockedProject = {
    projCd: 'PROJ-DRAFT-02',
    projNm: 'Draft Unlocked Project',
    lockedAt: null,
    status: 0,
    isActive: true,
  };

  beforeEach(() => {
    mockRepo = {
      findAllPayrollsWithDetails: vi.fn(),
      findReviewTasksForType: vi.fn(),
      findProjectById: vi.fn(),
      createPayroll: vi.fn().mockImplementation((data: Partial<PayrollHeader>) =>
        Promise.resolve({
          id: data.id || 'pay-new-1',
          payroll_code: data.payroll_code || 'PAYROLL-PROJ-LOCKED-01-123456',
          project_id: data.project_id || 'PROJ-LOCKED-01',
          acq_mode_id: data.acq_mode_id || ACQ_MODE_ID.RFCTLARR,
          multiplication_factor: data.multiplication_factor || '1.0',
          is_s14_agreed: data.is_s14_agreed || false,
          state: 'Drafting',
          landowner_count: 0,
          total_award: '0.00',
        } as PayrollHeader)
      ),
      findPayrollByIdWithDetails: vi.fn(),
      findPayrollById: vi.fn(),
      updatePayrollFactor: vi.fn(),
      createPayrollLine: vi.fn(),
      findPayrollLines: vi.fn(),
      updatePayrollTotals: vi.fn(),
      updatePayrollState: vi.fn(),
      deletePayrollLine: vi.fn(),
      findEligibleShares: vi.fn(),
      checkDoubleAward: vi.fn(),
      allocateAwardNo: vi.fn(),
      findRateConfig: vi.fn(),
      createClaimWindowDeadline: vi.fn(),
      findPlotSchedule: vi.fn(),
    };

    useCase = new CreatePayrollUseCase(mockRepo);
  });

  it('should successfully create a compensation payroll batch for a locked project', async () => {
    vi.mocked(mockRepo.findProjectById).mockResolvedValue(sampleLockedProject);

    const result = await useCase.execute({
      project_id: 'PROJ-LOCKED-01',
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      multiplication_factor: 1.25,
      is_s14_agreed: false,
    });

    expect(result.isSuccess).toBe(true);
    expect(result.value?.project_id).toBe('PROJ-LOCKED-01');
    expect(result.value?.state).toBe('Drafting');
    expect(mockRepo.createPayroll).toHaveBeenCalledTimes(1);
  });

  it('should fail when project is not locked', async () => {
    vi.mocked(mockRepo.findProjectById).mockResolvedValue(sampleUnlockedProject);

    const result = await useCase.execute({
      project_id: 'PROJ-DRAFT-02',
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      multiplication_factor: 1.0,
      is_s14_agreed: false,
    });

    expect(result.isFailure).toBe(true);
    expect(String(result.error)).toContain('Project baseline is not locked');
    expect(mockRepo.createPayroll).not.toHaveBeenCalled();
  });

  it('should fail when project does not exist', async () => {
    vi.mocked(mockRepo.findProjectById).mockResolvedValue(null);

    const result = await useCase.execute({
      project_id: 'NON-EXISTENT',
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      multiplication_factor: 1.0,
      is_s14_agreed: false,
    });

    expect(result.isFailure).toBe(true);
    expect(String(result.error)).toContain('Project not found');
    expect(mockRepo.createPayroll).not.toHaveBeenCalled();
  });

  it('should fail when multiplication factor violates statutory bounds (e.g. 2.5)', async () => {
    vi.mocked(mockRepo.findProjectById).mockResolvedValue(sampleLockedProject);

    const result = await useCase.execute({
      project_id: 'PROJ-LOCKED-01',
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      multiplication_factor: 2.5,
      is_s14_agreed: false,
    });

    expect(result.isFailure).toBe(true);
    expect(String(result.error)).toContain('Validation failed');
  });
});
