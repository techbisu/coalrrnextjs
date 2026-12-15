import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CheckApplicationGatesUseCase } from '@/application/use-cases/employment/CheckApplicationGatesUseCase';
import { DispatchPossessionUseCase } from '@/application/use-cases/possession/DispatchPossessionUseCase';
import { AddPayrollLineUseCase } from '@/application/use-cases/payrolls/AddPayrollLineUseCase';
import { CheckNominationEligibilityUseCase } from '@/application/use-cases/employment/CheckNominationEligibilityUseCase';
import { IPossessionRepository } from '@/modules/possession/interfaces/IPossessionRepository';
import { IEncroachmentRepository } from '@/modules/possession/interfaces/IEncroachmentRepository';
import { ChecklistVerificationService } from '@/core/checklist/services/ChecklistVerificationService';
import { IPayrollsRepository } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository';
import { db } from '@/lib/db';

describe('Plot-Usability Gate Matrix Verification Suite', () => {
  describe('GATE 8 & M10: Patta Land Physical Possession Verification', () => {
    beforeEach(() => {
      (db as any).project = {
        findUnique: vi.fn().mockResolvedValue({
          projCd: 'PROJ-TEST',
          totalEmpSanctioned: 50,
        }),
      };
      (db as any).workflow_freeze = {
        findMany: vi.fn().mockResolvedValue([]),
      };
      (db as any).entitlement_ledger = {
        findFirst: vi.fn().mockResolvedValue(null),
        count: vi.fn().mockResolvedValue(0),
      };
      (db as any).manual_milestone = {
        findFirst: vi.fn().mockResolvedValue({ outcome: 'COMPLETED' }),
      };
      (db as any).employment_nominee_pool_contribution = {
        findMany: vi.fn().mockResolvedValue([{ id: 'contrib-gate8', status: 'ACTIVE' }]),
      };
      (db as any).file_attachment = {
        findMany: vi.fn().mockResolvedValue([{ entity_id: 'contrib-gate8', file_id: 'signed-form-a-gate8' }]),
      };
    });

    it('executes join on ps.schedule_id = sr.schedule_id and fails Gate 8 when plot possession is NOT TAKEN', async () => {
      const mockQueryRawUnsafe = vi.fn().mockResolvedValue([{ unpossessed: 1 }]);
      (db as any).$queryRawUnsafe = mockQueryRawUnsafe;

      (db as any).application = {
        findUnique: vi.fn().mockResolvedValue({
          application_id: 'app-001',
          application_code: 'APP-TEST-001',
          nominee_pool_id: 'pool-001',
          project_id: 'PROJ-TEST',
          nominee_gender: 'M',
          state: 'WEBSITE_PUBLICATION',
          nominee_pan_hash: 'pan-hash-1',
          nominee_aadhaar_hash: 'aadhaar-hash-1',
          nominee_dob: new Date('2000-01-01'),
          nominee_pool: {
            pool_id: 'pool-001',
            status: 'THRESHOLD_MET',
            pooled_acreage: 2.5,
            nominee_pool_contribution: [{ status: 'ACTIVE' }],
          },
        }),
      };

      const useCase = new CheckApplicationGatesUseCase();
      const result = await useCase.execute('app-001');

      expect(result.isSuccess).toBe(true);
      if (result.isSuccess) {
        const gate8 = result.value.gates.find((g: any) => g.code === 'GATE_8_PATTA_POSSESSION');
        expect(gate8).toBeDefined();
        expect(gate8?.status).toBe('FAILED');
        expect(result.value.can_appoint).toBe(false);

        // Verify the SQL executed contains the canonical FK join ps.schedule_id = sr.schedule_id
        expect(mockQueryRawUnsafe).toHaveBeenCalled();
        const sqlExecuted = mockQueryRawUnsafe.mock.calls[0][0];
        expect(sqlExecuted).toContain('ps.schedule_id   = sr.schedule_id');
        expect(sqlExecuted).not.toContain('ps.plot_no      = sr.plot_no');
      }
    });

    it('passes Gate 8 when all contributing plots have poss_status = TAKEN', async () => {
      const mockQueryRawUnsafe = vi.fn().mockResolvedValue([]);
      (db as any).$queryRawUnsafe = mockQueryRawUnsafe;

      (db as any).application = {
        findUnique: vi.fn().mockResolvedValue({
          application_id: 'app-002',
          application_code: 'APP-TEST-002',
          nominee_pool_id: 'pool-002',
          project_id: 'PROJ-TEST',
          nominee_gender: 'M',
          state: 'WEBSITE_PUBLICATION',
          nominee_pan_hash: 'pan-hash-2',
          nominee_aadhaar_hash: 'aadhaar-hash-2',
          nominee_dob: new Date('2000-01-01'),
          nominee_pool: {
            pool_id: 'pool-002',
            status: 'THRESHOLD_MET',
            pooled_acreage: 2.5,
            nominee_pool_contribution: [{ status: 'ACTIVE' }],
          },
        }),
      };

      const useCase = new CheckApplicationGatesUseCase();
      const result = await useCase.execute('app-002');

      expect(result.isSuccess).toBe(true);
      if (result.isSuccess) {
        const gate8 = result.value.gates.find((g: any) => g.code === 'GATE_8_PATTA_POSSESSION');
        expect(gate8).toBeDefined();
        expect(gate8?.status).toBe('PASSED');
      }
    });
  });

  describe('M5 Dispatch: Possession Status & Annexure-B Gating', () => {
    let mockRepo: Partial<IPossessionRepository>;
    let useCase: DispatchPossessionUseCase;

    beforeEach(() => {
      mockRepo = {
        checkUnlockGate: vi.fn().mockResolvedValue({
          can_dispatch: true,
          acq_mode_id: 1,
          blockers: [],
        }),
        findM3FormIiInstance: vi.fn().mockResolvedValue({
          id: 'DOC-II-1',
          status: 'SIGNED',
        }),
        findM3FormIiiPublication: vi.fn().mockResolvedValue({
          id: 'DOC-III-1',
          is_window_clear: true,
        }),
        findPlotSchedulesByIds: vi.fn(),
        createRecord: vi.fn().mockImplementation(async (d: any) => ({
          ...d,
          possession_id: 'POSS-TEST-001',
          status: 'DISPATCHED',
        })),
      };
      useCase = new DispatchPossessionUseCase(
        mockRepo as IPossessionRepository,
        {
          verifyMandatoryItems: vi.fn().mockResolvedValue({
            isSatisfied: true,
            unsatisfiedCount: 0,
            missingItems: [],
          }),
        } as unknown as ChecklistVerificationService,
        {
          findActiveByPlotIds: vi.fn().mockResolvedValue([]),
        } as unknown as IEncroachmentRepository
      );
    });

    it('blocks dispatch when a plot has possession status other than PENDING', async () => {
      (mockRepo.findPlotSchedulesByIds as any).mockResolvedValue([
        { schedule_id: BigInt(101), plot_no: '101', poss_status: 'TAKEN', acq_status: 'NOTIFIED' },
      ]);

      const result = await useCase.execute({
        proposal_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        schedule_ids: [BigInt(101)],
        dispatched_to: 'Surveyor-A',
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain("possession status 'TAKEN', expected 'PENDING'");
    });

    it('blocks dispatch when a plot is in DROPPED status or Annexure B', async () => {
      (mockRepo.findPlotSchedulesByIds as any).mockResolvedValue([
        { schedule_id: BigInt(102), plot_no: '102', poss_status: 'PENDING', acq_status: 'DROPPED', annexure_state: 'B' },
      ]);

      const result = await useCase.execute({
        proposal_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        schedule_ids: [BigInt(102)],
        dispatched_to: 'Surveyor-A',
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain('DROPPED/Annexure B');
    });

    it('allows dispatch when all plots are active and poss_status is PENDING', async () => {
      (mockRepo.findPlotSchedulesByIds as any).mockResolvedValue([
        { schedule_id: BigInt(103), plot_no: '103', poss_status: 'PENDING', acq_status: 'NOTIFIED', annexure_state: 'A' },
      ]);

      const result = await useCase.execute({
        proposal_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        schedule_ids: [BigInt(103)],
        dispatched_to: 'Surveyor-A',
      });

      expect(result.isSuccess).toBe(true);
    });
  });

  describe('M4 Line: Available Area Arithmetic & Partial Plot Annexure-C Gating', () => {
    let mockRepo: Partial<IPayrollsRepository>;
    let useCase: AddPayrollLineUseCase;

    beforeEach(() => {
      mockRepo = {
        findPayrollById: vi.fn().mockResolvedValue({
          id: 'pay-001',
          payroll_code: 'PAY-001',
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
          annexure_state: 'C',
          acq_status: 'NOTIFIED',
          total_ror_area: 5.0,
          previously_purchased_area: 3.0,
          available_area: 2.0,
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
        updatePayrollTotals: vi.fn().mockResolvedValue({}),
      };
      useCase = new AddPayrollLineUseCase(mockRepo as IPayrollsRepository);
    });

    it('refuses compensation line when share acres exceed plot available_area on partial plot (Annexure C)', async () => {
      const result = await useCase.execute({
        payroll_id: 'pay-001',
        landowner_name: 'Anil Kumar',
        plot_no: 'P-101',
        owner_id: 'OWNER-2',
        base_market_value: 1000000,
        asset_value: 100000,
        own_share_acres: 2.5, // Exceeds available_area = 2.0
        years_since_notification: 1,
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain('PAY-EXCEEDS-AVAILABLE-AREA');
    });

    it('allows compensation line within available_area on partial plot (Annexure C)', async () => {
      const result = await useCase.execute({
        payroll_id: 'pay-001',
        landowner_name: 'Anil Kumar',
        plot_no: 'P-101',
        owner_id: 'OWNER-2',
        base_market_value: 1000000,
        asset_value: 100000,
        own_share_acres: 1.5, // Within available_area = 2.0
        years_since_notification: 1,
      });

      expect(result.isSuccess).toBe(true);
    });
  });

  describe('M9 Contribution: Possession TAKEN & Share CONFIRMED/PAID Gating', () => {
    let mockPoolRepo: Partial<INomineePoolRepository>;
    let useCase: CheckNominationEligibilityUseCase;

    beforeEach(() => {
      mockPoolRepo = {
        findPoolById: vi.fn(),
        hasAppointedApplication: vi.fn().mockResolvedValue(false),
        hasJobConsumed: vi.fn().mockResolvedValue(false),
        isMonetaryExhausted: vi.fn().mockResolvedValue(false),
        hasMonetaryInLieuOpted: vi.fn().mockResolvedValue(false),
        getShareAndPlotStatus: vi.fn().mockImplementation(async (shareRegId: string) => {
          const sr = await (db as any).share_register.findUnique({ where: { share_reg_id: shareRegId } });
          if (!sr) return null;
          const ps = await (db as any).plot_schedule.findUnique({ where: { schedule_id: sr.schedule_id } });
          return {
            shareStatus: sr.share_status,
            possStatus: ps?.poss_status || null,
          };
        }),
      };
      useCase = new CheckNominationEligibilityUseCase(mockPoolRepo as INomineePoolRepository);
    });

    it('returns ineligible when share_register.share_status is not CONFIRMED or PAID', async () => {
      (db as any).application = { findFirst: vi.fn().mockResolvedValue(null) };
      (db as any).entitlement_ledger = { findFirst: vi.fn().mockResolvedValue(null) };
      (db as any).share_register = {
        findUnique: vi.fn().mockResolvedValue({
          share_reg_id: 'SRG-UNCLAIMED-1',
          share_status: 'UNCLAIMED',
          schedule_id: BigInt(101),
        }),
      };
      (db as any).plot_schedule = {
        findUnique: vi.fn().mockResolvedValue({
          schedule_id: BigInt(101),
          poss_status: 'TAKEN',
        }),
      };

      const result = await useCase.execute({
        nominee_pan_hash: 'pan-hash-9',
        share_reg_id: 'SRG-UNCLAIMED-1',
      });

      expect(result.isSuccess).toBe(true);
      expect(result.value!.eligible).toBe(false);
      expect(result.value!.reason).toBe('nomination.share_not_confirmed');
    });

    it('returns ineligible when contributing plot possession status is NOT TAKEN', async () => {
      (db as any).application = { findFirst: vi.fn().mockResolvedValue(null) };
      (db as any).entitlement_ledger = { findFirst: vi.fn().mockResolvedValue(null) };
      (db as any).share_register = {
        findUnique: vi.fn().mockResolvedValue({
          share_reg_id: 'SRG-CONFIRMED-1',
          share_status: 'CONFIRMED',
          schedule_id: BigInt(102),
        }),
      };
      (db as any).plot_schedule = {
        findUnique: vi.fn().mockResolvedValue({
          schedule_id: BigInt(102),
          poss_status: 'PENDING',
        }),
      };

      const result = await useCase.execute({
        nominee_pan_hash: 'pan-hash-9',
        share_reg_id: 'SRG-CONFIRMED-1',
      });

      expect(result.isSuccess).toBe(true);
      expect(result.value!.eligible).toBe(false);
      expect(result.value!.reason).toBe('nomination.possession_not_taken');
    });

    it('returns eligible when share is CONFIRMED and plot possession is TAKEN', async () => {
      (db as any).application = { findFirst: vi.fn().mockResolvedValue(null) };
      (db as any).entitlement_ledger = { findFirst: vi.fn().mockResolvedValue(null) };
      (db as any).share_register = {
        findUnique: vi.fn().mockResolvedValue({
          share_reg_id: 'SRG-CONFIRMED-2',
          share_status: 'CONFIRMED',
          schedule_id: BigInt(103),
        }),
      };
      (db as any).plot_schedule = {
        findUnique: vi.fn().mockResolvedValue({
          schedule_id: BigInt(103),
          poss_status: 'TAKEN',
        }),
      };

      const result = await useCase.execute({
        nominee_pan_hash: 'pan-hash-clean',
        share_reg_id: 'SRG-CONFIRMED-2',
      });

      expect(result.isSuccess).toBe(true);
      expect(result.value!.eligible).toBe(true);
    });
  });
});
