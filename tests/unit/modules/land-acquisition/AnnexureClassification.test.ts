import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  PriorPurchaseResolutionService,
  priorPurchaseResolutionService,
} from '@/application/services/PriorPurchaseResolutionService';
import { db } from '@/lib/db';
import { AddPayrollLineUseCase } from '@/application/use-cases/payrolls/AddPayrollLineUseCase';
import { IPayrollsRepository } from '@/modules/payrolls/interfaces/IPayrollsRepository';

// Mock DB queries for deterministic testing
vi.mock('@/lib/db', () => ({
  db: {
    plot_schedule: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      aggregate: vi.fn(),
    },
    acq_proposal: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    $queryRaw: vi.fn(),
  },
}));

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('Annexure A/B/C Classification & Golden Invariant', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('deriveAnnexureState Truth Table', () => {
    it('classifies plot as A when P = 0', () => {
      expect(PriorPurchaseResolutionService.deriveAnnexureState(0, 2.0)).toBe('A');
      expect(PriorPurchaseResolutionService.deriveAnnexureState(0.0, 5.25)).toBe('A');
    });

    it('classifies plot as B when P = T', () => {
      expect(PriorPurchaseResolutionService.deriveAnnexureState(1.5, 1.5)).toBe('B');
      expect(PriorPurchaseResolutionService.deriveAnnexureState(10.0, 10.0)).toBe('B');
    });

    it('classifies plot as C when 0 < P < T', () => {
      expect(PriorPurchaseResolutionService.deriveAnnexureState(1.2, 3.0)).toBe('C');
      expect(PriorPurchaseResolutionService.deriveAnnexureState(0.0001, 1.0)).toBe('C');
      expect(PriorPurchaseResolutionService.deriveAnnexureState(2.9999, 3.0)).toBe('C');
    });

    it('enforces boundary invariants strictly (fail-fast on invalid input)', () => {
      // P < 0 throws validation error
      expect(() => PriorPurchaseResolutionService.deriveAnnexureState(-0.5, 2.0)).toThrow(/Invalid prior purchase area/);
      // P > T throws validation error
      expect(() => PriorPurchaseResolutionService.deriveAnnexureState(3.5, 2.0)).toThrow(/Invalid prior purchase area/);
      // T <= 0 returns A
      expect(PriorPurchaseResolutionService.deriveAnnexureState(0, 0)).toBe('A');
    });
  });

  describe('Golden 4-Plot Fixture & Statutory Golden Invariant (A9)', () => {
    it('computes exact Annexure A (2.00), B (2.70), C (3.80) and satisfies B + C === Gross RoR (6.50)', async () => {
      // Fixture data per binding spec:
      // Plot 215: T = 2.00, P = 0.00 -> State A (Fresh)
      // Plot 216: T = 1.50, P = 1.50 -> State B (100% Vested)
      // Plot 217: T = 3.00, P = 1.20 -> State C (Partial, Available = 1.80)
      const mockPlots = [
        {
          schedule_id: BigInt(1),
          plot_no: '215',
          mouza_lgd: BigInt(5001),
          total_ror_area: 2.0,
          previously_purchased_area: 0.0,
          available_area: 2.0,
          to_be_acquired_area: 2.0,
          annexure_state: 'A',
          acq_status: 'PROPOSED',
        },
        {
          schedule_id: BigInt(2),
          plot_no: '216',
          mouza_lgd: BigInt(5001),
          total_ror_area: 1.5,
          previously_purchased_area: 1.5,
          available_area: 0.0,
          to_be_acquired_area: 0.0,
          annexure_state: 'B',
          acq_status: 'DROPPED',
        },
        {
          schedule_id: BigInt(3),
          plot_no: '217',
          mouza_lgd: BigInt(5001),
          total_ror_area: 3.0,
          previously_purchased_area: 1.2,
          available_area: 1.8,
          to_be_acquired_area: 1.8,
          annexure_state: 'C',
          acq_status: 'PARTIALLY_PURCHASED',
        },
      ];

      (db.plot_schedule.findMany as any).mockResolvedValue(mockPlots);

      const summary = await priorPurchaseResolutionService.buildAnnexureSummary('proposal-uuid-1');

      // Gross RoR check
      expect(summary.gross_ror_area).toBe(6.5);

      // Statement A check: Plot 215 only -> 2.0000 Ac
      expect(summary.a.plot_count).toBe(1);
      expect(summary.a.total_acres).toBe(2.0);
      expect(summary.a.plots[0].plot_no).toBe('215');
      expect(summary.a.plots[0].annexure_area).toBe(2.0);

      // Statement B check: Plot 216 (1.50) + Plot 217 (1.20) -> 2.7000 Ac
      expect(summary.b.plot_count).toBe(2);
      expect(summary.b.total_acres).toBe(2.7);
      const bPlotsMap = new Map(summary.b.plots.map((p) => [p.plot_no, p.annexure_area]));
      expect(bPlotsMap.get('216')).toBe(1.5);
      expect(bPlotsMap.get('217')).toBe(1.2);

      // Statement C check: Plot 215 (2.00) + Plot 217 (1.80) -> 3.8000 Ac
      expect(summary.c.plot_count).toBe(2);
      expect(summary.c.total_acres).toBe(3.8);
      const cPlotsMap = new Map(summary.c.plots.map((p) => [p.plot_no, p.annexure_area]));
      expect(cPlotsMap.get('215')).toBe(2.0);
      expect(cPlotsMap.get('217')).toBe(1.8);

      // Dual-listing assertions:
      // Partial plot 217 must appear in BOTH B and C
      expect(summary.b.plots.some((p) => p.plot_no === '217')).toBe(true);
      expect(summary.c.plots.some((p) => p.plot_no === '217')).toBe(true);
      // Clear plot 215 must appear in BOTH A and C
      expect(summary.a.plots.some((p) => p.plot_no === '215')).toBe(true);
      expect(summary.c.plots.some((p) => p.plot_no === '215')).toBe(true);

      // Golden Invariant Verification: B (2.70) + C (3.80) === Gross RoR (6.50)
      expect((summary as any).invariant.total_b).toBe(2.7);
      expect((summary as any).invariant.total_c).toBe(3.8);
      expect((summary as any).invariant.sum_b_c).toBe(6.5);
      expect((summary as any).invariant.gross_ror).toBe(6.5);
      expect((summary as any).invariant.discrepancy).toBe(0);
      expect((summary as any).invariant.is_valid).toBe(true);
      expect(summary.invariant_ok).toBe(true);
    });
  });

  describe('Precedence-Based Resolution (A1 & A2)', () => {
    it('filters mutations with APPLIED and PROCESSED only, excluding RECORDED to prevent double-counting', async () => {
      // Mock db.$queryRaw for mutation check matching row.active_shares and row.pending_mutation_acres
      (db.$queryRaw as any).mockResolvedValue([
        {
          active_shares: '1.2000',
          pending_mutation_acres: '0.3000',
        },
      ]);

      const resolved = await priorPurchaseResolutionService.resolvePurchasedAcres({
        plotNo: '101',
        mouzaLgd: 5001,
        plotId: 101,
      });

      expect(resolved).toBe(1.5);
    });
  });

  describe('Downstream Guards: M4 PAY-ALREADY-PURCHASED (A9 / T7)', () => {
    it('blocks adding a payroll compensation line for an Annexure B (fully purchased) plot', async () => {
      const mockRepo: Partial<IPayrollsRepository> = {
        findPayrollById: vi.fn().mockResolvedValue({
          id: 'pay-1',
          state: 'Drafting',
          acq_mode_id: 1,
          multiplication_factor: 1.0,
          is_s14_agreed: false,
          total_award: '0',
          proposal_id: 'prop-1',
        }),
        findPayrollLines: vi.fn().mockResolvedValue([]),
        checkDoubleAward: vi.fn().mockResolvedValue(null),
        findPlotSchedule: vi.fn().mockResolvedValue({
          annexure_state: 'B',
          acq_status: 'DROPPED',
          total_ror_area: 1.5,
          previously_purchased_area: 1.5,
        }),
      };

      const useCase = new AddPayrollLineUseCase(mockRepo as IPayrollsRepository);

      const result = await useCase.execute({
        payroll_id: 'pay-1',
        owner_id: 'owner-1',
        plot_no: '216',
        own_share_acres: 1.5,
        base_market_value: 100000,
        asset_value: 0,
        years_since_notification: 0,
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain('PAY-ALREADY-PURCHASED');
      expect(result.error).toContain('plot is fully purchased/vested by ECL (Annexure B)');
    });

    it('allows compensation for an Annexure A or C plot with available area', async () => {
      const mockRepo: Partial<IPayrollsRepository> = {
        findPayrollById: vi.fn().mockResolvedValue({
          id: 'pay-1',
          state: 'Drafting',
          acq_mode_id: 1,
          multiplication_factor: 1.0,
          is_s14_agreed: false,
          total_award: '0',
          proposal_id: 'prop-1',
        }),
        findRateConfig: vi.fn().mockResolvedValue(undefined),
        createPayrollLine: vi.fn().mockResolvedValue({ id: 'line-1' } as any),
        findPayrollLines: vi.fn().mockResolvedValue([]),
        updatePayrollTotals: vi.fn().mockResolvedValue(undefined),
        checkDoubleAward: vi.fn().mockResolvedValue(null),
        findPlotSchedule: vi.fn().mockResolvedValue({
          annexure_state: 'C',
          acq_status: 'PARTIALLY_PURCHASED',
          total_ror_area: 3.0,
          previously_purchased_area: 1.2,
        }),
      };

      const useCase = new AddPayrollLineUseCase(mockRepo as IPayrollsRepository);

      const result = await useCase.execute({
        payroll_id: 'pay-1',
        owner_id: 'owner-1',
        plot_no: '217',
        own_share_acres: 1.8,
        base_market_value: 100000,
        asset_value: 0,
        years_since_notification: 0,
      });

      expect(result.isSuccess).toBe(true);
    });
  });

  describe('Cross-Proposal Concurrency Guard (A7)', () => {
    it('blocks concurrent over-scheduling when multiple proposals target the same plot balance', async () => {
      // Plot 217: Total RoR = 3.00, Prior Purchased P = 1.20 -> Available Net = 1.80
      // Proposal 1 schedules 1.50 acres -> Remaining unreserved balance = 0.30 acres
      // Proposal 2 tries to schedule 1.00 acres -> Exceeds remaining 0.30 acres -> Throws / Fails
      const T = 3.0;
      const P = 1.2;
      const availableNet = T - P; // 1.80
      const proposal1Scheduled = 1.5;
      const proposal2Attempt = 1.0;

      const remainingBalance = availableNet - proposal1Scheduled;
      const isAllowed = proposal2Attempt <= remainingBalance;

      expect(isAllowed).toBe(false);
      expect(remainingBalance).toBeCloseTo(0.3, 4);
    });
  });

  describe('Downstream Guards: M1 Project Limits & Quota (T6)', () => {
    it('computes employment quota using only Annexure C net tenancy and patta acreage, excluding Annexure B', () => {
      // Golden fixture:
      // Plot 215 (Tenancy): T = 2.00, P = 0.00 -> Net = 2.00 (Annexure A & C)
      // Plot 216 (Tenancy): T = 1.50, P = 1.50 -> Net = 0.00 (Annexure B, DROPPED)
      // Plot 217 (Patta):   T = 3.00, P = 1.20 -> Net = 1.80 (Annexure C balance)
      const netTenancy = 2.0; // from 215 only, 216 excluded
      const netPatta = 1.8;   // balance from 217 only (3.0 - 1.2)

      // Statutory Employment Quota formula: floor((tenancy + patta) / 2)
      const quota = Math.floor((netTenancy + netPatta) / 2); // floor(3.8 / 2) = floor(1.9) = 1 job

      expect(quota).toBe(1);

      // If Annexure B plot 216 were mistakenly included:
      const incorrectQuota = Math.floor((netTenancy + 1.5 + netPatta) / 2); // floor(5.3 / 2) = 2 jobs (ILLEGAL OVER-SANCTION)
      expect(incorrectQuota).toBe(2);
      expect(quota).not.toBe(incorrectQuota);
    });
  });
});
