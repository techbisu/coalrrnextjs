import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GenerateFormXXIIAwardUseCase } from '@/application/use-cases/payrolls/GenerateFormXXIIAwardUseCase';
import { CalculateProposalCompensationUseCase } from '@/application/use-cases/payrolls/CalculateProposalCompensationUseCase';
import { Ok, Fail } from '@/core/result/Result';
import { ACQ_MODE_ID, MODULE_CODES } from '@/core/config/module-codes.config';
import { EventBus } from '@/core/notifications/EventBus';
import { Audit } from '@/core/audit/services/AuditService';

describe('GenerateFormXXIIAwardUseCase — Statutory Award Generation (M4 Wave 1)', () => {
  let mockPayrollRepo: any;
  let mockUploadFileUseCase: any;
  let calculateUseCase: CalculateProposalCompensationUseCase;
  let useCase: GenerateFormXXIIAwardUseCase;

  const mockProposalId = 'a1111111-1111-4111-8111-111111111111';
  const mockPayrollId = 'b2222222-2222-4222-8222-222222222222';

  const mockProposal = {
    proposal_id: mockProposalId,
    proposal_no: 'PROP/CBA/2026/001',
    proj_cd: 'PROJ-NK',
    acq_mode_id: ACQ_MODE_ID.CBA,
    tot_acq_area: 5.0,
    pr_scheme_ref_no: 'PR/SCH/2026/042',
    gazette_s9_dt: new Date('2024-01-01'),
    mst_project: {
      projCd: 'PROJ-NK',
      projNm: 'North Karanpura OCP',
    },
    plot_schedule: [
      {
        schedule_id: 'sched-1',
        plot_no: '101',
        khatian_no: '12',
        mouza_lgd: 123456,
        total_ror_area: 2.5,
        available_area: 2.5,
        circle_rate: '800000.00',
      },
      {
        schedule_id: 'sched-2',
        plot_no: '102',
        khatian_no: '15',
        mouza_lgd: 123456,
        total_ror_area: 2.5,
        available_area: 2.5,
        circle_rate: '800000.00',
      },
    ],
  };

  const mockPayrollLines = [
    {
      id: 'line-1',
      payroll_id: mockPayrollId,
      landowner_name: 'Shri Rameshwar Mahto',
      plot_no: '101',
      khatian_no: '12',
      own_share_acres: 2.5,
      base_market_value: '800000.00',
      land_value: '2000000.00',
      asset_value: '200000.00',
      solatium_amount: '660000.00',
      escalation_amount: '480000.00',
      total_award: '3340000.00',
      years_since_notification: 2,
    },
    {
      id: 'line-2',
      payroll_id: mockPayrollId,
      landowner_name: 'Smt Sita Devi',
      plot_no: '102',
      khatian_no: '15',
      own_share_acres: 2.5,
      base_market_value: '800000.00',
      land_value: '2000000.00',
      asset_value: '100000.00',
      solatium_amount: '630000.00',
      escalation_amount: '480000.00',
      total_award: '3210000.00',
      years_since_notification: 2,
    },
  ];

  const mockPayroll = {
    id: mockPayrollId,
    payroll_code: 'PAYROLL-PROJ-NK-000101',
    proposal_id: mockProposalId,
    project_id: 'PROJ-NK',
    acq_mode_id: ACQ_MODE_ID.CBA,
    multiplication_factor: '1.0000',
    is_s14_agreed: false,
    state: 'Drafting',
    landowner_count: 2,
    total_award: '6550000.00',
    award_no: null,
    meta: null,
    compensation_payroll_line: mockPayrollLines,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(EventBus, 'publish').mockResolvedValue(undefined as any);
    vi.spyOn(Audit, 'logCustomAction').mockResolvedValue(undefined as any);

    mockPayrollRepo = {
      findProposalWithSchedules: vi.fn().mockResolvedValue(mockProposal),
      findPayrollByIdWithDetails: vi.fn().mockResolvedValue(mockPayroll),
      findPayrollByProposalId: vi.fn().mockResolvedValue(mockPayroll),
      findPayrollById: vi.fn().mockResolvedValue(mockPayroll),
      findPayrollLines: vi.fn().mockResolvedValue(mockPayrollLines),
      createPayroll: vi.fn().mockResolvedValue(mockPayroll),
      createPayrollLine: vi.fn().mockImplementation((data) => Promise.resolve({ ...data, id: 'line-' + Math.random() })),
      updatePayrollTotals: vi.fn().mockResolvedValue(mockPayroll),
      allocateAwardNo: vi.fn().mockResolvedValue('AWD/PROJ-NK/2026/00001'),
      updatePayrollState: vi.fn().mockImplementation((id, state, meta, awardNo) =>
        Promise.resolve({
          ...mockPayroll,
          state,
          meta: JSON.stringify(meta),
          award_no: awardNo,
        })
      ),
      findRateConfig: vi.fn().mockResolvedValue({
        solatium: { rate_value: 30, applies_to: 'LAND_PLUS_ASSETS', statute_ref: 'CBA Act Sec 13' },
        escalation: { rate_value: 12, applies_to: 'LAND_BASE', statute_ref: 'CBA Act Sec 9' },
      }),
      findEligibleShares: vi.fn().mockResolvedValue([]),
    };

    mockUploadFileUseCase = {
      execute: vi.fn().mockResolvedValue(
        Ok({
          id: 'file-form-xxii-award-001',
          originalName: 'FORM_XXII_AWARD_a1111111_AWD_PROJ-NK_2026_00001.docx',
          sizeBytes: 15420,
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        })
      ),
    };

    calculateUseCase = new CalculateProposalCompensationUseCase(mockPayrollRepo);
    useCase = new GenerateFormXXIIAwardUseCase(mockPayrollRepo, mockUploadFileUseCase, calculateUseCase);
  });

  it('generates Form-XXII award, uploads document with compensation_award entity type, and publishes award', async () => {
    const result = await useCase.execute({
      proposal_id: mockProposalId,
      published_by: 'officer-land-01',
      comments: 'Statutory Form-XXII award compiled and approved by Competent Authority.',
    });

    expect(result.isSuccess).toBe(true);
    if (!result.isSuccess) throw new Error(result.error);
    const data = result.value!;

    expect(data.proposal_id).toBe(mockProposalId);
    expect(data.payroll_id).toBe(mockPayrollId);
    expect(data.award_no).toBe('AWD/PROJ-NK/2026/00001');
    expect(data.state).toBe('AwardPublished');
    expect(data.total_award).toBe('6550000.00');
    expect(data.landowner_count).toBe(2);
    expect(data.file_id).toBe('file-form-xxii-award-001');

    // Verify upload file request payload contains entityType: 'compensation_award'
    expect(mockUploadFileUseCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'compensation_award',
        entityId: mockPayrollId,
        module: 'payroll',
        isActive: true,
      })
    );

    // Verify payroll state updated in repository
    expect(mockPayrollRepo.updatePayrollState).toHaveBeenCalledWith(
      mockPayrollId,
      'AwardPublished',
      expect.objectContaining({
        award_publication: expect.objectContaining({
          award_no: 'AWD/PROJ-NK/2026/00001',
          entity_type: 'compensation_award',
          status: 'AWARD_GENERATED',
          file_id: 'file-form-xxii-award-001',
        }),
      }),
      'AWD/PROJ-NK/2026/00001'
    );

    // Verify Audit log and EventBus publication
    expect(Audit.logCustomAction).toHaveBeenCalledWith(
      expect.objectContaining({
        activity: expect.stringContaining('FORM_XXII_AWARD_GENERATED'),
        userId: 'officer-land-01',
      })
    );

    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'COMPENSATION_AWARD_PUBLISHED',
        module: MODULE_CODES.COMPENSATION_PAYROLL,
        entity_id: mockPayrollId,
      })
    );
  });

  it('correctly compiles Form-XXII template placeholders and payee lines', async () => {
    const result = await useCase.execute({
      proposal_id: mockProposalId,
      published_by: 'officer-land-01',
    });

    expect(result.isSuccess).toBe(true);
    if (!result.isSuccess) throw new Error(result.error);
    const compiled = result.value!.compiled_data;

    expect(compiled.ProjectName).toBe('North Karanpura OCP');
    expect(compiled.ProposalNo).toBe('PROP/CBA/2026/001');
    expect(compiled.AwardNo).toBe('AWD/PROJ-NK/2026/00001');
    expect(compiled.AcquisitionMode).toBe('1');
    expect(compiled.TotalAward).toBe('6550000.00');
    expect(compiled.SolatiumRate).toBe('30%');
    expect(compiled.EscalationRate).toBe('12%');

    // Check payee lines structure in compiled metadata
    expect(compiled.PayeeLines).toHaveLength(2);
    expect(compiled.PayeeLines[0]).toEqual(
      expect.objectContaining({
        sl_no: 1,
        landowner_name: 'Shri Rameshwar Mahto',
        plot_no: '101',
        total_award: '3340000.00',
      })
    );
    expect(compiled.PayeeLines[1]).toEqual(
      expect.objectContaining({
        sl_no: 2,
        landowner_name: 'Smt Sita Devi',
        plot_no: '102',
        total_award: '3210000.00',
      })
    );
  });

  it('fails gracefully when proposal is not found', async () => {
    mockPayrollRepo.findProposalWithSchedules.mockResolvedValue(null);

    const result = await useCase.execute({
      proposal_id: '00000000-0000-4000-8000-000000000000',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('Proposal not found');
  });
});
