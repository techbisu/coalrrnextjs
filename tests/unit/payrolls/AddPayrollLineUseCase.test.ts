import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AddPayrollLineUseCase } from '@/application/use-cases/payrolls/AddPayrollLineUseCase';
import { IPayrollsRepository, PayrollHeader, CompRateConfigMap } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';

// Mock Audit and EventBus to prevent background Redis connections in unit tests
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

describe('AddPayrollLineUseCase Unit Tests', () => {
  let mockRepo: IPayrollsRepository;
  let useCase: AddPayrollLineUseCase;

  const samplePayroll: PayrollHeader = {
    id: 'pay-101',
    payroll_code: 'PAY-SAMPLE-001',
    project_id: 'PROJ-TEST',
    acq_mode_id: ACQ_MODE_ID.RFCTLARR,
    multiplication_factor: '1.25',
    is_s14_agreed: false,
    state: 'Drafting',
    landowner_count: 0,
    total_award: '0.00',
  };

  const sampleProject = {
    projCd: 'PROJ-TEST',
    budget_ceiling: 5000000, // 50 Lakhs
  };

  const sampleRates: CompRateConfigMap = {
    solatium: {
      rate_id: 'rate-sol-1',
      rate_code: 'SOLATIUM_PCT',
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      statute_ref: 'RFCTLARR Schedule I',
      rate_type: 'PERCENTAGE',
      rate_value: 100,
      applies_to: 'LAND_PLUS_ASSETS',
      effective_from: new Date('2014-01-01'),
    },
    escalation: {
      rate_id: 'rate-esc-1',
      rate_code: 'ESCALATION_PCT',
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      statute_ref: 'RFCTLARR s.30(2)',
      rate_type: 'PERCENTAGE',
      rate_value: 12,
      applies_to: 'LAND_BASE',
      effective_from: new Date('2014-01-01'),
    },
  };

  beforeEach(() => {
    mockRepo = {
      findAllPayrollsWithDetails: vi.fn(),
      findReviewTasksForType: vi.fn(),
      findProjectById: vi.fn().mockResolvedValue(sampleProject),
      createPayroll: vi.fn(),
      findPayrollByIdWithDetails: vi.fn(),
      findPayrollById: vi.fn().mockResolvedValue(samplePayroll),
      updatePayrollFactor: vi.fn(),
      createPayrollLine: vi.fn().mockImplementation((data) => Promise.resolve({ id: 'line-1', ...data })),
      findPayrollLines: vi.fn().mockResolvedValue([]),
      updatePayrollTotals: vi.fn().mockResolvedValue(samplePayroll),
      updatePayrollState: vi.fn(),
      deletePayrollLine: vi.fn(),
      findEligibleShares: vi.fn(),
      checkDoubleAward: vi.fn().mockResolvedValue({ is_duplicated: false }),
      allocateAwardNo: vi.fn().mockResolvedValue('AWD/TEST/00001'),
      findRateConfig: vi.fn().mockResolvedValue(sampleRates),
      createClaimWindowDeadline: vi.fn().mockResolvedValue(undefined),
      findPlotSchedule: vi.fn().mockResolvedValue(null),
    };
    useCase = new AddPayrollLineUseCase(mockRepo);
  });

  it('should reject with PAY-ALREADY-AWARDED when share is already awarded', async () => {
    vi.mocked(mockRepo.checkDoubleAward).mockResolvedValueOnce({
      is_duplicated: true,
      prior_payroll_id: 'pay-prior',
      prior_payroll_state: 'AwardPublished',
      prior_award_no: 'AWD/PREV/00042',
    });

    const result = await useCase.execute({
      payroll_id: 'pay-101',
      landowner_name: 'Bishnu Charan',
      plot_no: 'Plot 101',
      share_reg_id: 'share-reg-999',
      owner_id: 'OWNER-1',
      base_market_value: 1000000,
      asset_value: 100000,
      own_share_acres: 1.0,
      years_since_notification: 1,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('PAY-ALREADY-AWARDED');
    expect(result.error).toContain('AWD/PREV/00042');
  });

  it('should reject when line total exceeds project budget ceiling', async () => {
    // Project ceiling is 50L. Attempting to add an award line totaling ~60L
    const result = await useCase.execute({
      payroll_id: 'pay-101',
      landowner_name: 'High Value Landowner',
      plot_no: 'Plot 999',
      owner_id: 'OWNER-HIGH',
      base_market_value: 2500000, // 25L/ac * 1.25 MF = 31.25L. + assets + 100% solatium > 60L
      asset_value: 200000,
      own_share_acres: 1.0,
      years_since_notification: 2,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('Baseline breach');
    expect(result.error).toContain('would exceed project ceiling');
  });

  it('should successfully add line with correct Decimal math and DB rate config', async () => {
    const result = await useCase.execute({
      payroll_id: 'pay-101',
      landowner_name: 'Anil Kumar',
      plot_no: 'Plot 12',
      owner_id: 'OWNER-2',
      base_market_value: 1000000,
      asset_value: 100000,
      own_share_acres: 1.0,
      years_since_notification: 1,
    });

    expect(result.isSuccess).toBe(true);
    expect(mockRepo.createPayrollLine).toHaveBeenCalledTimes(1);
    expect(mockRepo.updatePayrollTotals).toHaveBeenCalledTimes(1);

    const createdLine = vi.mocked(mockRepo.createPayrollLine).mock.calls[0][0];
    // Land: 10L * 1.25 MF = 12.5L
    expect(createdLine.land_value).toBe('1250000.00');
    // Asset: 1.0L
    expect(createdLine.asset_value).toBe('100000.00');
    // Solatium: 100% of (12.5L + 1.0L) = 13.5L
    expect(createdLine.solatium_amount).toBe('1350000.00');
    // Escalation: 12% on 12.5L * 1 yr = 1.5L
    expect(createdLine.escalation_amount).toBe('150000.00');
    // Total award: 12.5L + 1.0L + 13.5L + 1.5L = 28.5L
    expect(createdLine.total_award).toBe('2850000.00');
  });

  it('should prove M4/M7 parallelism: land compensation math executes independently of M7 R&R state', async () => {
    // This test enforces that M4 (Land Compensation) does NOT look for or require
    // any R&R (M7) dependencies to add a payee line and calculate statutory math.
    // If future developers add a requirement for M7 entitlement verification here,
    // this test will fail, protecting the parallel processing architecture.
    
    // We pass only pure land/asset attributes, no rehabilitation or job claims.
    const result = await useCase.execute({
      payroll_id: 'pay-101',
      landowner_name: 'Independent Parallel Landowner',
      plot_no: 'Plot 404',
      owner_id: 'OWNER-PARALLEL',
      base_market_value: 1000000,
      asset_value: 0,
      own_share_acres: 2.0,
      years_since_notification: 0,
    });

    expect(result.isSuccess).toBe(true);
    
    // Ensure no unseen dependency mocked out has been implicitly required.
    expect(mockRepo.createPayrollLine).toHaveBeenCalled();
    const createdLine = vi.mocked(mockRepo.createPayrollLine).mock.calls.at(-1)?.[0];
    
    // Assert math is strictly M4 logic
    expect(createdLine?.land_value).toBe('2500000.00'); // 10L * 1.25 * 2 acres
    expect(createdLine?.total_award).toBe('5000000.00'); // 25L + 100% solatium (25L)
  });
});
