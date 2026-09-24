import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PublishAwardUseCase } from '@/application/use-cases/payrolls/PublishAwardUseCase';
import { IPayrollsRepository, PayrollHeader } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { MODULE_CODES } from '@/core/config/module-codes.config';

// Mock Audit and EventBus
vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('PublishAwardUseCase Unit Tests', () => {
  let mockRepo: IPayrollsRepository;
  let useCase: PublishAwardUseCase;

  const cmdSanctionPayroll: PayrollHeader = {
    id: 'pay-101',
    payroll_code: 'PAY-SAMPLE-001',
    project_id: 'PROJ-TEST',
    multiplication_factor: '1.0',
    is_s14_agreed: false,
    state: 'CmdSanction',
    landowner_count: 10,
    total_award: '2500000.00',
    meta: JSON.stringify({}),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockRepo = {
      findAllPayrollsWithDetails: vi.fn(),
      findReviewTasksForType: vi.fn(),
      findProjectById: vi.fn(),
      createPayroll: vi.fn(),
      findPayrollByIdWithDetails: vi.fn(),
      findPayrollById: vi.fn().mockResolvedValue(cmdSanctionPayroll),
      updatePayrollFactor: vi.fn(),
      createPayrollLine: vi.fn(),
      findPayrollLines: vi.fn(),
      updatePayrollTotals: vi.fn(),
      updatePayrollState: vi.fn().mockImplementation((id, state, meta, awardNo) =>
        Promise.resolve({ ...cmdSanctionPayroll, state, award_no: awardNo, meta: JSON.stringify(meta) })
      ),
      deletePayrollLine: vi.fn(),
      findEligibleShares: vi.fn(),
      checkDoubleAward: vi.fn(),
      allocateAwardNo: vi.fn().mockResolvedValue('AWD/TEST/00001'),
      findRateConfig: vi.fn(),
      createClaimWindowDeadline: vi.fn().mockResolvedValue(undefined),
      findPlotSchedule: vi.fn(),
    };
    useCase = new PublishAwardUseCase(mockRepo);
  });

  it('should reject publication if state is NOT CmdSanction', async () => {
    vi.mocked(mockRepo.findPayrollById).mockResolvedValueOnce({
      ...cmdSanctionPayroll,
      state: 'HqVetting',
    });

    const result = await useCase.execute({
      payroll_id: 'pay-101',
      published_by: 'cmd_officer',
      newspaper_references: [],
      village_pasting_confirmed: false,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('Cannot publish award from state HqVetting');
    expect(result.error).toContain('CMD sanction required before publication');
  });

  it('should reject publication if award is already published', async () => {
    vi.mocked(mockRepo.findPayrollById).mockResolvedValueOnce({
      ...cmdSanctionPayroll,
      state: 'AwardPublished',
    });

    const result = await useCase.execute({
      payroll_id: 'pay-101',
      published_by: 'cmd_officer',
      newspaper_references: [],
      village_pasting_confirmed: false,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('Award is already published');
  });

  it('should allocate permanent award number, record 60-day window, and emit event', async () => {
    const { EventBus } = await import('@/core/notifications/EventBus');

    const result = await useCase.execute({
      payroll_id: 'pay-101',
      published_by: 'cmd_officer',
      village_pasting_confirmed: true,
      newspaper_references: ['Times of India 2026-09-15', 'Dainik Jagran 2026-09-15'],
    });

    expect(result.isSuccess).toBe(true);
    expect(mockRepo.allocateAwardNo).toHaveBeenCalledWith('PROJ-TEST');
    expect(mockRepo.createClaimWindowDeadline).toHaveBeenCalledTimes(1);

    // Verify deadline tracker was called with 60 days in the future
    const callArgs = vi.mocked(mockRepo.createClaimWindowDeadline).mock.calls[0];
    expect(callArgs[0]).toBe('pay-101');
    const dueDate = callArgs[1] as Date;
    const diffDays = Math.round((dueDate.getTime() - Date.now()) / (86400 * 1000));
    expect(diffDays).toBe(60);
    expect(callArgs[2]).toBe('cmd_officer');

    // Verify EventBus.publish was called with canonical payload
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'COMPENSATION_AWARD_PUBLISHED',
        module: MODULE_CODES.COMPENSATION_PAYROLL,
        entity_id: 'pay-101',
        user_id: 'cmd_officer',
        data: expect.objectContaining({
          award_no: 'AWD/TEST/00001',
          project_id: 'PROJ-TEST',
        }),
      })
    );
  });
});
