import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AddPayrollLineUseCase } from '@/application/use-cases/payrolls/AddPayrollLineUseCase';
import { IPayrollsRepository, PayrollHeader, CompRateConfigMap } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';
import { CLAIM_MATCH_STATUS, CLAIM_STATES } from '@/core/config/claims.config';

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

  it('should reject an UNVERIFIED claim even when its workflow state is PaymentEligible', async () => {
    mockRepo.findClaimStateForCompensation = vi.fn().mockResolvedValue({
      id: 'claim-unverified',
      claim_code: 'FORM1-2026-00001',
      state: 'PaymentEligible',
      match_status: CLAIM_MATCH_STATUS.UNVERIFIED,
      share_reg_id: null,
      opted_monetary_in_lieu_of_employment: false,
    });

    const result = await useCase.execute({
      payroll_id: 'pay-101',
      claim_id: 'claim-unverified',
      landowner_name: 'Bishnu Charan',
      plot_no: 'Plot 101',
      owner_id: 'OWNER-1',
      base_market_value: 1000000,
      asset_value: 100000,
      own_share_acres: 1.0,
      years_since_notification: 1,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('claims.adjudication_required');
    expect(mockRepo.createPayrollLine).not.toHaveBeenCalled();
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

  it('should reject with PAY-CLAIM-NOT-ELIGIBLE when claim state is not PaymentEligible', async () => {
    mockRepo.findClaimStateForCompensation = vi.fn().mockResolvedValue({
      id: 'claim-123',
      claim_code: 'CLM-2026-001',
      state: 'TitleCleared', // Not PaymentEligible yet (e.g. pending Form-III 21-day notice)
    });

    const result = await useCase.execute({
      payroll_id: 'pay-101',
      claim_id: 'claim-123',
      landowner_name: 'Bishnu Charan',
      plot_no: 'Plot 101',
      owner_id: 'OWNER-1',
      base_market_value: 1000000,
      asset_value: 100000,
      own_share_acres: 1.0,
      years_since_notification: 1,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('PAY-CLAIM-NOT-ELIGIBLE');
    expect(result.error).toContain("claim state is 'TitleCleared', expected CLAIM_STATES.PAYMENT_ELIGIBLE");
  });

  it('should reject with PAY-EXCEEDS-AVAILABLE-AREA when share acres exceed schedule available area (Contract C4 capacity guard)', async () => {
    mockRepo.findPlotSchedule = vi.fn().mockResolvedValue({
      annexure_state: 'C',
      acq_status: 'ACTIVE',
      previously_purchased_area: 0.5,
      total_ror_area: 2.0,
      available_area: 1.5, // Only 1.5 acres available
    });

    const result = await useCase.execute({
      payroll_id: 'pay-101',
      landowner_name: 'Overclaiming Owner',
      plot_no: 'Plot 202',
      owner_id: 'OWNER-OVER',
      base_market_value: 1000000,
      asset_value: 0,
      own_share_acres: 1.8, // 1.8 > 1.5 available
      years_since_notification: 1,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('PAY-EXCEEDS-AVAILABLE-AREA');
    expect(result.error).toContain('available unpurchased area is 1.5 acres');
  });

  it('should reject with PAY-ALREADY-AWARDED when share is already in current batch', async () => {
    mockRepo.findPayrollLines = vi.fn().mockResolvedValue([
      {
        id: 'existing-line-1',
        payroll_id: 'pay-101',
        share_reg_id: 'share-reg-dup',
        land_value: '100000',
        asset_value: '0',
        solatium_amount: '100000',
        escalation_amount: '0',
        total_award: '200000',
        years_since_notification: 0,
        formula_snapshot: '{}',
      },
    ]);

    const result = await useCase.execute({
      payroll_id: 'pay-101',
      share_reg_id: 'share-reg-dup',
      landowner_name: 'Duplicate Owner',
      plot_no: 'Plot 303',
      owner_id: 'OWNER-DUP',
      base_market_value: 1000000,
      asset_value: 0,
      own_share_acres: 0.5,
      years_since_notification: 1,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('PAY-ALREADY-AWARDED');
    expect(result.error).toContain('already awarded in this payroll batch');
  });

  it('should preserve Field 15 monetary_in_lieu declaration from claim onto payroll line', async () => {
    mockRepo.findClaimStateForCompensation = vi.fn().mockResolvedValue({
      id: 'claim-field15',
      claim_code: 'CLM-F15-001',
      state: CLAIM_STATES.PAYMENT_ELIGIBLE,
      opted_monetary_in_lieu_of_employment: true,
    });

    const result = await useCase.execute({
      payroll_id: 'pay-101',
      claim_id: 'claim-field15',
      landowner_name: 'Cash Opted Owner',
      plot_no: 'Plot 404',
      owner_id: 'OWNER-F15',
      base_market_value: 1000000,
      asset_value: 0,
      own_share_acres: 1.0,
      years_since_notification: 1,
    });

    expect(result.isSuccess).toBe(true);
    const createdLine = vi.mocked(mockRepo.createPayrollLine).mock.calls.at(-1)?.[0];
    expect(createdLine?.monetary_in_lieu).toBe(true);
  });
});

