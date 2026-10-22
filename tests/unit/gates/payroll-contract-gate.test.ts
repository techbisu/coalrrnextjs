import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AddRnrPayrollLineUseCase } from '@/application/use-cases/rnr-payrolls/AddRnrPayrollLineUseCase';
import { AddPayrollLineUseCase } from '@/application/use-cases/payrolls/AddPayrollLineUseCase';
import { IRnrPayrollRepository } from '@/modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import { IPayrollsRepository } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { db } from '@/lib/db';

describe('Wave 2: M4 & M7 Payroll Gates Suite (R-4 & R-5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('R-4: PAF Census Locked & PAN Verified Gate (Contract C7 M6 -> M7)', () => {
    let mockRnrRepo: Partial<IRnrPayrollRepository>;
    let useCase: AddRnrPayrollLineUseCase;

    beforeEach(() => {
      mockRnrRepo = {
        findById: vi.fn().mockResolvedValue({
          id: 'rnr-pay-001',
          state: 'Drafting',
          project_id: 'PROJ-TEST',
        }),
        findLineByAssetId: vi.fn().mockResolvedValue(null),
        addLine: vi.fn().mockImplementation(async (d: any) => ({
          ...d,
          id: 'rnr-line-001',
        })),
        recomputeTotal: vi.fn().mockResolvedValue({ family_count: 1, total_award: '100000.00' }),
      };
      useCase = new AddRnrPayrollLineUseCase(mockRnrRepo as IRnrPayrollRepository);
    });

    it('rejects R&R payroll line if PAF family census is not in LOCKED state', async () => {
      (db as any).paf_family = {
        findUnique: vi.fn().mockResolvedValue({
          paf_id: 'PAF-001',
          census_state: 'VERIFICATION', // Not LOCKED
          pan_verified: true,
          superseded_by: null,
        }),
      };

      const result = await useCase.execute({
        payroll_id: 'rnr-pay-001',
        line_kind: 'SHIFTING',
        paf_id: 'PAF-001',
        beneficiary_name: 'Sita Devi',
        valuation_amount: '50000.00',
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain('RNR-PAF-CENSUS-NOT-LOCKED');
      expect(mockRnrRepo.addLine).not.toHaveBeenCalled();
    });

    it('rejects R&R payroll line if PAF family PAN is not verified', async () => {
      (db as any).paf_family = {
        findUnique: vi.fn().mockResolvedValue({
          paf_id: 'PAF-002',
          census_state: 'LOCKED',
          pan_verified: false, // Not verified
          superseded_by: null,
        }),
      };

      const result = await useCase.execute({
        payroll_id: 'rnr-pay-001',
        line_kind: 'SHIFTING',
        paf_id: 'PAF-002',
        beneficiary_name: 'Geeta Devi',
        valuation_amount: '50000.00',
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain('RNR-PAF-PAN-NOT-VERIFIED');
      expect(mockRnrRepo.addLine).not.toHaveBeenCalled();
    });

    it('allows R&R payroll line when PAF family census is LOCKED and PAN is verified', async () => {
      (db as any).paf_family = {
        findUnique: vi.fn().mockResolvedValue({
          paf_id: 'PAF-003',
          census_state: 'LOCKED',
          pan_verified: true,
          superseded_by: null,
        }),
      };

      const result = await useCase.execute({
        payroll_id: 'rnr-pay-001',
        line_kind: 'SHIFTING',
        paf_id: 'PAF-003',
        beneficiary_name: 'Sita Devi',
        valuation_amount: '50000.00',
      });

      expect(result.isSuccess).toBe(true);
      expect(mockRnrRepo.addLine).toHaveBeenCalledWith(
        expect.objectContaining({
          paf_id: 'PAF-003',
          valuation_amount: '50000.00',
        })
      );
    });

    it('verifies census lock and PAN verification via paf_asset_id for ASSET lines', async () => {
      (db as any).paf_asset = {
        findUnique: vi.fn().mockResolvedValue({
          asset_id: 'ASSET-101',
          paf_id: 'PAF-ASSET-FAM-1',
        }),
      };
      (db as any).paf_family = {
        findUnique: vi.fn().mockResolvedValue({
          paf_id: 'PAF-ASSET-FAM-1',
          census_state: 'LOCKED',
          pan_verified: true,
          superseded_by: null,
        }),
      };

      const result = await useCase.execute({
        payroll_id: 'rnr-pay-001',
        line_kind: 'ASSET',
        paf_asset_id: 'ASSET-101',
        beneficiary_name: 'Harish Das',
        valuation_amount: '75000.00',
      });

      expect(result.isSuccess).toBe(true);
      expect(mockRnrRepo.addLine).toHaveBeenCalledWith(
        expect.objectContaining({
          paf_id: 'PAF-ASSET-FAM-1',
          paf_asset_id: 'ASSET-101',
          valuation_amount: '75000.00',
        })
      );
    });
  });

  describe('R-5: Compensation Payroll Line Claim PaymentEligible Gate (Contract C4 M3 -> M4)', () => {
    let mockPayrollsRepo: Partial<IPayrollsRepository>;
    let useCase: AddPayrollLineUseCase;

    beforeEach(() => {
      mockPayrollsRepo = {
        findPayrollById: vi.fn().mockResolvedValue({
          id: 'pay-001',
          acq_mode_id: 1,
          proposal_id: 'prop-001',
          project_id: 'PROJ-TEST',
          multiplication_factor: '1.25',
          state: 'Drafting',
          landowner_count: 0,
          total_award: '0.00',
        }),
        findProjectById: vi.fn().mockResolvedValue({
          projCd: 'PROJ-TEST',
          budget_ceiling: 50000000,
        }),
        checkDoubleAward: vi.fn().mockResolvedValue({ is_duplicated: false }),
        findPlotSchedule: vi.fn().mockResolvedValue({
          annexure_state: 'A',
          acq_status: 'NOTIFIED',
          total_ror_area: 5.0,
          previously_purchased_area: 0,
          available_area: 5.0,
        }),
        findRateConfig: vi.fn().mockResolvedValue({
          solatium: { rate_value: 100, applies_to: 'LAND_PLUS_ASSETS' },
          escalation: { rate_value: 12, applies_to: 'LAND_BASE' },
        }),
        allocateAwardNo: vi.fn().mockResolvedValue('AWD/TEST/00001'),
        findPayrollLines: vi.fn().mockResolvedValue([]),
        createPayrollLine: vi.fn().mockImplementation(async (d: any) => ({
          ...d,
          id: 'line-001',
        })),
        updatePayrollTotals: vi.fn().mockResolvedValue({} as any),
      };
      useCase = new AddPayrollLineUseCase(mockPayrollsRepo as IPayrollsRepository);
    });

    it('rejects compensation payroll line when claim is in Drafting state', async () => {
      (db as any).form_i_claim = {
        findFirst: vi.fn().mockResolvedValue({
          id: 'claim-draft-1',
          status: 'Drafting',
        }),
      };

      const result = await useCase.execute({
        payroll_id: 'pay-001',
        claim_id: 'claim-draft-1',
        landowner_name: 'Ramesh Kumar',
        plot_no: 'PLOT-101',
        owner_id: 'OWNER-1',
        base_market_value: 1000000,
        asset_value: 50000,
        own_share_acres: 1.0,
        years_since_notification: 1,
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain('PAY-CLAIM-NOT-ELIGIBLE');
      expect(mockPayrollsRepo.createPayrollLine).not.toHaveBeenCalled();
    });

    it('rejects compensation payroll line when claim is in UnitSubmitted state', async () => {
      (db as any).form_i_claim = {
        findFirst: vi.fn().mockResolvedValue({
          id: 'claim-submitted-1',
          status: 'UnitSubmitted',
        }),
      };

      const result = await useCase.execute({
        payroll_id: 'pay-001',
        claim_id: 'claim-submitted-1',
        landowner_name: 'Ramesh Kumar',
        plot_no: 'PLOT-101',
        owner_id: 'OWNER-1',
        base_market_value: 1000000,
        asset_value: 50000,
        own_share_acres: 1.0,
        years_since_notification: 1,
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain('PAY-CLAIM-NOT-ELIGIBLE');
      expect(mockPayrollsRepo.createPayrollLine).not.toHaveBeenCalled();
    });

    it('allows compensation payroll line when claim is in PaymentEligible state', async () => {
      (db as any).form_i_claim = {
        findFirst: vi.fn().mockResolvedValue({
          id: 'claim-eligible-1',
          status: 'PaymentEligible',
        }),
      };

      const result = await useCase.execute({
        payroll_id: 'pay-001',
        claim_id: 'claim-eligible-1',
        landowner_name: 'Ramesh Kumar',
        plot_no: 'PLOT-101',
        owner_id: 'OWNER-1',
        base_market_value: 1000000,
        asset_value: 50000,
        own_share_acres: 1.0,
        years_since_notification: 1,
      });

      expect(result.isSuccess).toBe(true);
      expect(mockPayrollsRepo.createPayrollLine).toHaveBeenCalled();
    });
  });
});
