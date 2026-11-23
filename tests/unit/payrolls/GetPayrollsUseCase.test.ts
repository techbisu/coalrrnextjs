import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PayrollQueryService } from '@/application/services/PayrollQueryService';
import { IPayrollsRepository, PayrollHeader } from '@/modules/payrolls/interfaces/IPayrollsRepository';

describe('PayrollQueryService Query Tests', () => {
  let mockRepo: IPayrollsRepository;

  const samplePayroll: PayrollHeader = {
    id: 'pay-101',
    payroll_code: 'PR-2026-001',
    project_id: 'PROJ-TEST',
    acq_mode_id: 2,
    multiplication_factor: '1.25',
    is_s14_agreed: false,
    state: 'Drafting',
    landowner_count: 1,
    total_award: '100000.00',
  };

  beforeEach(() => {
    mockRepo = {
      findAllPayrollsWithDetails: vi.fn().mockResolvedValue([
        {
          ...samplePayroll,
          mst_project: { projNm: 'Test Project' },
          compensation_payroll_line: [],
        },
      ]),
      findPayrollByIdWithDetails: vi.fn().mockResolvedValue({
        ...samplePayroll,
        mst_project: { name: 'Test Project' },
        compensation_payroll_line: [],
      }),
      findProjectById: vi.fn(),
      createPayroll: vi.fn(),
      findPayrollById: vi.fn(),
      updatePayrollFactor: vi.fn(),
      createPayrollLine: vi.fn(),
      findPayrollLines: vi.fn(),
      updatePayrollTotals: vi.fn(),
      updatePayrollState: vi.fn(),
      deletePayrollLine: vi.fn(),
      findEligibleShares: vi.fn().mockResolvedValue([
        {
          share_reg_id: 'sr-1',
          owner_name: 'Test Landowner',
          own_share_acres: '2.5000',
          plot_no: '101',
          khatian_no: '12',
          mouza_lgd: 123456,
          pan_hash: 'hash1',
          pan_last4: '1234',
          owner_id: 'own-1',
          share_status: 'REGISTERED',
          is_awarded: false,
        },
      ]),
      checkDoubleAward: vi.fn(),
      allocateAwardNo: vi.fn(),
      findRateConfig: vi.fn(),
    } as unknown as IPayrollsRepository;
  });

  it('PayrollQueryService.getPayrolls returns formatted payroll headers with project name and lines', async () => {
    const service = new PayrollQueryService(mockRepo);
    const result = await service.getPayrolls();

    expect(result.isSuccess).toBe(true);

    const payrolls = result.value;
    expect(payrolls).toHaveLength(1);
    expect(payrolls[0].id).toBe('pay-101');
    expect(payrolls[0].payroll_code).toBe('PR-2026-001');
    expect(payrolls[0].projectName).toBe('Test Project');
    expect(payrolls[0].total_award).toBe('100000.00');
  });

  it('PayrollQueryService.getPayrollById correctly maps payroll details', async () => {
    const service = new PayrollQueryService(mockRepo);
    const result = await service.getPayrollById('pay-101');

    expect(result.isSuccess).toBe(true);

    const payroll = result.value;
    expect(payroll.id).toBe('pay-101');
    expect(payroll.payroll_code).toBe('PR-2026-001');
    expect(payroll.projectName).toBe('Test Project');
    expect(payroll.multiplication_factor).toBe('1.25');
  });

  it('PayrollQueryService.getEligibleShares returns eligible shares', async () => {
    const service = new PayrollQueryService(mockRepo);
    const result = await service.getEligibleShares('prop-1');

    expect(result.isSuccess).toBe(true);
    expect(result.value!).toHaveLength(1);
    expect(result.value![0].owner_name).toBe('Test Landowner');
  });
});
