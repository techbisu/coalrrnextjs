import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SignAntiDuplicationCertUseCase } from '@/application/use-cases/payrolls/SignAntiDuplicationCertUseCase';
import { IPayrollsRepository, PayrollHeader } from '@/modules/payrolls/interfaces/IPayrollsRepository';

// Mock Audit service
vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('SignAntiDuplicationCertUseCase Unit Tests', () => {
  let mockRepo: IPayrollsRepository;
  let useCase: SignAntiDuplicationCertUseCase;

  const draftingPayroll: PayrollHeader = {
    id: 'pay-101',
    payroll_code: 'PAY-SAMPLE-001',
    project_id: 'PROJ-TEST',
    multiplication_factor: '1.0',
    is_s14_agreed: false,
    state: 'Drafting',
    landowner_count: 5,
    total_award: '1000000.00',
    meta: JSON.stringify({}),
  };

  beforeEach(() => {
    mockRepo = {
      findAllPayrollsWithDetails: vi.fn(),
      findReviewTasksForType: vi.fn(),
      findProjectById: vi.fn(),
      createPayroll: vi.fn(),
      findPayrollByIdWithDetails: vi.fn(),
      findPayrollById: vi.fn().mockResolvedValue(draftingPayroll),
      updatePayrollFactor: vi.fn(),
      createPayrollLine: vi.fn(),
      findPayrollLines: vi.fn(),
      updatePayrollTotals: vi.fn(),
      updatePayrollState: vi.fn().mockImplementation((id, state, meta) =>
        Promise.resolve({ ...draftingPayroll, state, meta: JSON.stringify(meta) })
      ),
      deletePayrollLine: vi.fn(),
      findEligibleShares: vi.fn(),
      checkDoubleAward: vi.fn(),
      allocateAwardNo: vi.fn(),
      findRateConfig: vi.fn(),
      createClaimWindowDeadline: vi.fn(),
      findPlotSchedule: vi.fn(),
    };
    useCase = new SignAntiDuplicationCertUseCase(mockRepo);
  });

  it('should reject signing if payroll is NOT in Drafting state', async () => {
    vi.mocked(mockRepo.findPayrollById).mockResolvedValueOnce({
      ...draftingPayroll,
      state: 'UnitSubmitted',
    });

    const result = await useCase.execute({
      payroll_id: 'pay-101',
      role: 'SURVEYOR',
      signature_date: new Date().toISOString(),
      signed_by: 'surveyor_user',
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('Cannot sign anti-duplication certificate in state UnitSubmitted');
  });

  it('should reject out-of-order signing (LAND_OFFICER before SURVEYOR)', async () => {
    const result = await useCase.execute({
      payroll_id: 'pay-101',
      role: 'LAND_OFFICER',
      signature_date: new Date().toISOString(),
      signed_by: 'land_officer_user',
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('Sequential signature required');
    expect(result.error).toContain('SURVEYOR must sign before LAND_OFFICER');
  });

  it('should accept valid sequential signing (SURVEYOR first)', async () => {
    const result = await useCase.execute({
      payroll_id: 'pay-101',
      role: 'SURVEYOR',
      signature_date: new Date().toISOString(),
      signed_by: 'surveyor_user',
    });

    expect(result.isSuccess).toBe(true);
    expect(mockRepo.updatePayrollState).toHaveBeenCalledTimes(1);
    const updatedMetaArg = vi.mocked(mockRepo.updatePayrollState).mock.calls[0][2];
    expect(updatedMetaArg.anti_duplication_signatures).toHaveLength(1);
    expect(updatedMetaArg.anti_duplication_signatures[0].role).toBe('SURVEYOR');
  });

  it('should reject duplicate signature for same role', async () => {
    vi.mocked(mockRepo.findPayrollById).mockResolvedValueOnce({
      ...draftingPayroll,
      meta: JSON.stringify({
        anti_duplication_signatures: [
          {
            role: 'SURVEYOR',
            signed_by: 'surveyor_user',
            signed_at: new Date().toISOString(),
          },
        ],
      }),
    });

    const result = await useCase.execute({
      payroll_id: 'pay-101',
      role: 'SURVEYOR',
      signature_date: new Date().toISOString(),
      signed_by: 'another_user',
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('Role SURVEYOR has already signed');
  });
});
