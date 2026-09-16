import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GetPayrollsUseCase } from '@/application/use-cases/payrolls/GetPayrollsUseCase';
import { GetPayrollByIdUseCase } from '@/application/use-cases/payrolls/GetPayrollByIdUseCase';
import { IPayrollsRepository, PayrollHeader } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';

describe('GetPayrollsUseCase & GetPayrollByIdUseCase Review Tasks Tests', () => {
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
      findEligibleShares: vi.fn(),
      checkDoubleAward: vi.fn(),
      allocateAwardNo: vi.fn(),
      findRateConfig: vi.fn(),
    } as unknown as IPayrollsRepository;
  });

  it('GetPayrollsUseCase correctly groups review tasks by entity_id and assigns review_task_id to id', async () => {
    const useCase = new GetPayrollsUseCase(mockRepo);
    const result = await useCase.execute();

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

  it('GetPayrollByIdUseCase correctly maps review tasks with review_task_id as id', async () => {
    const useCase = new GetPayrollByIdUseCase(mockRepo);
    const result = await useCase.execute('pay-101');

    expect(result.isSuccess).toBe(true);
    expect(mockRepo.findReviewTasksForType).toHaveBeenCalledWith(CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL, 'pay-101');

    const payroll = result.value;
    expect(payroll.id).toBe('pay-101');
    expect(payroll.reviewTasks).toHaveLength(1);
    expect(payroll.reviewTasks[0].id).toBe('task-uuid-1');
    expect(payroll.reviewTasks[0].role).toBe('gm_planning');
  });
});
