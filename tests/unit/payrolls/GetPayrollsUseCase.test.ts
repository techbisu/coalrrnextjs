import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PayrollQueryService } from '@/application/services/PayrollQueryService';
import { IPayrollsRepository, PayrollHeader } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';

describe('PayrollQueryService Review Tasks & Query Tests', () => {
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

  const sampleReviewTasks = [
    {
      review_task_id: 'task-uuid-1',
      entity_type: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
      entity_id: 'pay-101',
      role: 'gm_planning',
      status: 'approved',
      decided_by: 'GM-User',
      decided_at: new Date('2026-09-01T10:00:00Z'),
      comment: 'All good',
      entry_ts: new Date('2026-09-01T09:00:00Z'),
      updt_ts: new Date('2026-09-01T10:00:00Z'),
    },
  ];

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
      findReviewTasksForType: vi.fn().mockResolvedValue(sampleReviewTasks),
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

  it('PayrollQueryService.getPayrolls correctly groups review tasks by entity_id and assigns review_task_id to id', async () => {
    const service = new PayrollQueryService(mockRepo);
    const result = await service.getPayrolls();

    expect(result.isSuccess).toBe(true);
    expect(mockRepo.findReviewTasksForType).toHaveBeenCalledWith(CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL);

    const payrolls = result.value;
    expect(payrolls).toHaveLength(1);
    expect(payrolls[0].id).toBe('pay-101');
    expect(payrolls[0].reviewTasks).toHaveLength(1);
    expect(payrolls[0].reviewTasks[0].id).toBe('task-uuid-1');
    expect(payrolls[0].reviewTasks[0].role).toBe('gm_planning');
    expect(payrolls[0].reviewTasks[0].status).toBe('approved');
  });

  it('PayrollQueryService.getPayrollById correctly maps review tasks with review_task_id as id', async () => {
    const service = new PayrollQueryService(mockRepo);
    const result = await service.getPayrollById('pay-101');

    expect(result.isSuccess).toBe(true);
    expect(mockRepo.findReviewTasksForType).toHaveBeenCalledWith(CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL, 'pay-101');

    const payroll = result.value;
    expect(payroll.id).toBe('pay-101');
    expect(payroll.reviewTasks).toHaveLength(1);
    expect(payroll.reviewTasks[0].id).toBe('task-uuid-1');
    expect(payroll.reviewTasks[0].role).toBe('gm_planning');
  });

  it('PayrollQueryService.getEligibleShares returns eligible shares', async () => {
    const service = new PayrollQueryService(mockRepo);
    const result = await service.getEligibleShares('prop-1');

    expect(result.isSuccess).toBe(true);
    expect(result.value!).toHaveLength(1);
    expect(result.value![0].owner_name).toBe('Test Landowner');
  });
});
