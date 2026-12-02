import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CalculateProposalCompensationUseCase } from '@/application/use-cases/payrolls/CalculateProposalCompensationUseCase';
import {
  IPayrollsRepository,
  EligibleShare,
  PayrollHeader,
  PayrollLine,
  CompRateConfigMap,
} from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { PrismaPayrollsRepository } from '@/infrastructure/persistence/repositories/PrismaPayrollsRepository';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';
import { db } from '@/lib/db';

vi.mock('@/lib/db', () => ({
  db: {
    share_register: {
      findFirst: vi.fn(),
    },
  },
}));

describe('CalculateProposalCompensationUseCase — M4 Payroll-Before-Claims Hardening (Gaps 2–5)', () => {
  const proposalId = '11111111-2222-4333-8444-555555555555';
  const payrollId = '22222222-3333-4444-8555-666666666666';

  const baseProposal = {
    proposal_id: proposalId,
    proposal_no: 'PROP/CBA/2026/010',
    proj_cd: 'PROJ-NK',
    acq_mode_id: ACQ_MODE_ID.CBA,
    circle_rate: '500000.00',
    gazette_s9_dt: null,
    plot_schedule: [
      {
        schedule_id: BigInt(101),
        plot_no: '101',
        khatian_no: '12',
        mouza_lgd: 123456,
        total_ror_area: 2.0,
        available_area: 2.0,
        circle_rate: '500000.00',
      },
    ],
  };

  const sampleRates: CompRateConfigMap = {
    solatium: {
      rate_id: 'rate-sol-1',
      rate_code: 'SOLATIUM_PCT',
      acq_mode_id: ACQ_MODE_ID.CBA,
      statute_ref: 'CBA Act Sec 13',
      rate_type: 'PERCENTAGE',
      rate_value: 30,
      applies_to: 'LAND_PLUS_ASSETS',
      effective_from: new Date('2014-01-01'),
    },
    escalation: {
      rate_id: 'rate-esc-1',
      rate_code: 'ESCALATION_PCT',
      acq_mode_id: ACQ_MODE_ID.CBA,
      statute_ref: 'CBA Act Sec 9',
      rate_type: 'PERCENTAGE',
      rate_value: 12,
      applies_to: 'LAND_BASE',
      effective_from: new Date('2014-01-01'),
    },
  };

  let createdLines: PayrollLine[];
  let createdPayrolls: PayrollHeader[];
  let mockRepo: IPayrollsRepository;
  let useCase: CalculateProposalCompensationUseCase;

  const makeShare = (overrides: Partial<EligibleShare> = {}): EligibleShare => ({
    share_reg_id: 'SRG-001',
    owner_id: 'OWNER-001',
    owner_name: 'Ramesh Kumar',
    pan_last4: '1234',
    owner_type: 'CITIZEN',
    payee_type: 'INDIVIDUAL',
    plot_no: '101',
    mouza_lgd: 123456,
    khatian_no: '12',
    share_acres: 1.0,
    share_status: 'UNCLAIMED',
    claim_id: undefined,
    monetary_in_lieu: false,
    already_in_payroll: false,
    escalation_from: null,
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    createdLines = [];
    createdPayrolls = [];

    mockRepo = {
      findAllPayrollsWithDetails: vi.fn(),
      findProjectById: vi.fn(),
      findProposalWithSchedules: vi.fn().mockResolvedValue(baseProposal),
      isShareRegisterLocked: vi.fn().mockResolvedValue(true),
      findPayrollByProposalId: vi.fn().mockResolvedValue(null),
      createPayroll: vi.fn().mockImplementation(async (data) => {
        const header: PayrollHeader = {
          id: data.id || payrollId,
          payroll_code: data.payroll_code || 'PAYROLL-PROJ-NK-001',
          proposal_id: data.proposal_id ?? proposalId,
          project_id: data.project_id ?? 'PROJ-NK',
          acq_mode_id: data.acq_mode_id ?? ACQ_MODE_ID.CBA,
          multiplication_factor: String(data.multiplication_factor ?? '1.0000'),
          is_s14_agreed: Boolean(data.is_s14_agreed),
          state: data.state ?? 'Drafting',
          landowner_count: 0,
          total_award: '0.00',
        };
        createdPayrolls.push(header);
        return header;
      }),
      findPayrollByIdWithDetails: vi.fn().mockImplementation(async (id) => {
        const p = createdPayrolls.find((x) => x.id === id) || createdPayrolls[0];
        return p ? { ...p, compensation_payroll_line: [...createdLines] } : null;
      }),
      findPayrollById: vi.fn(),
      updatePayrollFactor: vi.fn(),
      createPayrollLine: vi.fn().mockImplementation(async (data) => {
        const line = { ...data } as PayrollLine;
        createdLines.push(line);
        return line;
      }),
      findPayrollLines: vi.fn().mockImplementation(async () => [...createdLines]),
      updatePayrollTotals: vi.fn().mockImplementation(async (id, count, total) => {
        const p = createdPayrolls.find((x) => x.id === id);
        if (p) {
          p.landowner_count = count;
          p.total_award = total;
        }
        return p!;
      }),
      updatePayrollState: vi.fn(),
      deletePayrollLine: vi.fn(),
      findEligibleShares: vi.fn().mockResolvedValue([]),
      checkDoubleAward: vi.fn(),
      allocateAwardNo: vi.fn(),
      findRateConfig: vi.fn().mockResolvedValue(sampleRates),
      createClaimWindowDeadline: vi.fn(),
      findPlotSchedule: vi.fn(),
    };

    useCase = new CalculateProposalCompensationUseCase(mockRepo);
  });

  it('Scenario 3 (Gap 3b): fails with SHARE_REGISTER_NOT_LOCKED when share register is not locked', async () => {
    vi.mocked(mockRepo.isShareRegisterLocked!).mockResolvedValue(false);

    const result = await useCase.execute({
      proposal_id: proposalId,
      created_by: 'officer-1',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('SHARE_REGISTER_NOT_LOCKED');
    expect(mockRepo.createPayroll).not.toHaveBeenCalled();
    expect(mockRepo.findEligibleShares).not.toHaveBeenCalled();
    expect(mockRepo.createPayrollLine).not.toHaveBeenCalled();
  });

  it('Scenario 4 (Gap 5): fails with NO_ELIGIBLE_SHARES when share register is empty (no ownerless plot_schedule fallback)', async () => {
    vi.mocked(mockRepo.findEligibleShares).mockResolvedValue([]);

    const result = await useCase.execute({
      proposal_id: proposalId,
      created_by: 'officer-1',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('NO_ELIGIBLE_SHARES');
    expect(mockRepo.createPayroll).not.toHaveBeenCalled();
    expect(mockRepo.createPayrollLine).not.toHaveBeenCalled();
    expect(createdLines).toHaveLength(0);
  });

  it('Scenario 1 (Gap 2 BR-03 cross-batch & Gap 4 inactive filter): skips already_in_payroll and inactive shares, processes active UNCLAIMED & CLAIMED shares', async () => {
    vi.mocked(mockRepo.findEligibleShares).mockResolvedValue([
      makeShare({
        share_reg_id: 'SRG-ALREADY',
        owner_name: 'Already Paid Owner',
        already_in_payroll: true,
        share_status: 'CLAIMED',
      }),
      makeShare({
        share_reg_id: 'SRG-RELEASED',
        owner_name: 'Released Share Owner',
        already_in_payroll: false,
        share_status: 'RELEASED',
      }),
      makeShare({
        share_reg_id: 'SRG-ELIGIBLE-SYNTH',
        owner_name: 'Unregistered Plot Row',
        already_in_payroll: false,
        share_status: 'ELIGIBLE',
      }),
      makeShare({
        share_reg_id: 'SRG-ACTIVE-UNCLAIMED',
        owner_name: 'Payroll Before Claim Owner',
        already_in_payroll: false,
        share_status: 'UNCLAIMED',
        claim_id: undefined,
      }),
      makeShare({
        share_reg_id: 'SRG-ACTIVE-CLAIMED',
        owner_name: 'Claimed Owner',
        already_in_payroll: false,
        share_status: 'CLAIMED',
        claim_id: 'claim-123',
      }),
    ]);

    const result = await useCase.execute({
      proposal_id: proposalId,
      created_by: 'officer-1',
    });

    expect(result.isSuccess).toBe(true);
    expect(mockRepo.createPayrollLine).toHaveBeenCalledTimes(2);
    expect(createdLines.map((l) => l.share_reg_id)).toEqual([
      'SRG-ACTIVE-UNCLAIMED',
      'SRG-ACTIVE-CLAIMED',
    ]);
    // Payroll-before-claims line has null/undefined claim_id until Form-I is submitted
    expect(createdLines[0].claim_id).toBeUndefined();
    expect(createdLines[1].claim_id).toBe('claim-123');
    expect(mockRepo.updatePayrollTotals).toHaveBeenCalledWith(
      expect.any(String),
      2,
      expect.any(String)
    );
  });

  it('Edge case (Gaps 2+4+5): fails with NO_ELIGIBLE_SHARES when all returned shares are skipped and no existing lines exist', async () => {
    vi.mocked(mockRepo.findEligibleShares).mockResolvedValue([
      makeShare({ share_reg_id: 'SRG-1', already_in_payroll: true, share_status: 'CLAIMED' }),
      makeShare({ share_reg_id: 'SRG-2', already_in_payroll: false, share_status: 'CANCELLED' }),
    ]);

    const result = await useCase.execute({
      proposal_id: proposalId,
      created_by: 'officer-1',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('NO_ELIGIBLE_SHARES');
    expect(mockRepo.createPayroll).not.toHaveBeenCalled();
    expect(mockRepo.createPayrollLine).not.toHaveBeenCalled();
  });

  it('Idempotent re-run: succeeds and recomputes totals when payroll already has lines even if eligibleShares has no new additions', async () => {
    const existingPayroll: PayrollHeader = {
      id: payrollId,
      payroll_code: 'PAYROLL-PROJ-NK-001',
      proposal_id: proposalId,
      project_id: 'PROJ-NK',
      acq_mode_id: ACQ_MODE_ID.CBA,
      multiplication_factor: '1.0000',
      is_s14_agreed: false,
      state: 'Drafting',
      landowner_count: 1,
      total_award: '650000.00',
    };
    createdPayrolls.push(existingPayroll);
    createdLines.push({
      id: 'line-existing-1',
      payroll_id: payrollId,
      share_reg_id: 'SRG-EXISTING-1',
      land_value: '500000.00',
      asset_value: '0.00',
      solatium_amount: '150000.00',
      escalation_amount: '0.00',
      total_award: '650000.00',
      years_since_notification: 0,
      formula_snapshot: 'CBA',
    });

    vi.mocked(mockRepo.findPayrollByProposalId!).mockResolvedValue(existingPayroll);
    vi.mocked(mockRepo.findEligibleShares).mockResolvedValue([
      makeShare({ share_reg_id: 'SRG-EXISTING-1', already_in_payroll: true, share_status: 'CLAIMED' }),
    ]);

    const result = await useCase.execute({
      proposal_id: proposalId,
      created_by: 'officer-1',
    });

    expect(result.isSuccess).toBe(true);
    expect(mockRepo.createPayroll).not.toHaveBeenCalled();
    expect(mockRepo.createPayrollLine).not.toHaveBeenCalled();
    expect(mockRepo.updatePayrollTotals).toHaveBeenCalledWith(payrollId, 1, '650000.00');
  });

  it('Gap 3a: PrismaPayrollsRepository.isShareRegisterLocked queries claims.share_register for non-null register_locked_ts', async () => {
    const repo = new PrismaPayrollsRepository();

    (db.share_register.findFirst as any).mockResolvedValueOnce({ share_reg_id: 'SRG-LOCKED-1' });
    await expect(repo.isShareRegisterLocked(proposalId)).resolves.toBe(true);
    expect(db.share_register.findFirst).toHaveBeenCalledWith({
      where: {
        proposal_id: proposalId,
        register_locked_ts: { not: null },
      },
      select: { share_reg_id: true },
    });

    (db.share_register.findFirst as any).mockResolvedValueOnce(null);
    await expect(repo.isShareRegisterLocked(proposalId)).resolves.toBe(false);
  });
});
