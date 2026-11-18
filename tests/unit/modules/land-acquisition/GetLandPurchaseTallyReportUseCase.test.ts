/**
 * tests/unit/modules/land-acquisition/GetLandPurchaseTallyReportUseCase.test.ts
 *
 * Unit tests verifying GetLandPurchaseTallyReportUseCase behavior, boundary guards, and SSoT tally output (BR-53 / DEC-41).
 */

import { describe, it, expect, vi } from 'vitest';
import { GetLandPurchaseTallyReportUseCase } from '@/application/use-cases/land-acquisition/GetLandPurchaseTallyReportUseCase';
import {
  ILandPurchaseTallyRepository,
  LandPurchaseTallyReportResult,
} from '@/modules/land-acquisition/interfaces/ILandPurchaseTallyRepository';

describe('GetLandPurchaseTallyReportUseCase', () => {
  const mockReport: LandPurchaseTallyReportResult = {
    rows: [
      {
        proposal_id: '99999999-9999-9999-9999-999999999999',
        proposal_no: 'PROP-2026-001',
        proj_cd: 'PROJ-01',
        project_name: 'Amrit Colliery Phase-I',
        schedule_id: '101',
        mouza_lgd: '123456',
        mouza_name: 'Dhanbad Mouza',
        jl_no: '12',
        plot_no: '452',
        plot_ty: 'LR',
        bata_no: null,
        plot_gross_ror_acres: 5.5,
        plot_acquired_acres: 2.5,
        annexure_state: 'ANNEXURE_A',
        plot_acq_status: 'ACTIVE',
        share_reg_id: 'SR-001',
        khatian_no: '88',
        khatian_type: 'LR',
        legal_share_acres: 2.5,
        share_status: 'VERIFIED',
        owner_id: 'OWN-001',
        landowner_name: 'Rameshwar Mahato',
        owner_type: 'PERSON',
        pan_last4: '1234',
        pan_hash: 'hash-abc',
        award_land_value: 500000,
        award_asset_value: 100000,
        award_solatium: 600000,
        award_escalation: 50000,
        total_award_determined: 1250000,
        monetary_in_lieu_flag: false,
        total_disbursed_amount: 1250000,
        undisbursed_balance: 0,
        disbursement_order_nos: 'ORD-2026-01',
        latest_disbursement_ts: 1763376000,
        emp_application_code: 'EMP-APP-001',
        emp_job_serial_code: 'JOB/PROJ-01/0001',
        emp_nominee_name: 'Sunil Mahato',
        employment_state: 'APPOINTED',
        rnr_cash_awarded: 386000,
        rnr_colony_plot_ref: 'CP-102',
        rnr_colony_name: 'Kalyanpur Resettlement Colony',
        financial_tally_status: 'FULLY_DISBURSED',
        employment_tally_status: 'JOB_APPOINTED',
      },
    ],
    kpi: {
      totalPlots: 1,
      totalAcquiredAcres: 2.5,
      totalAwardDetermined: 1250000,
      totalDisbursedAmount: 1250000,
      undisbursedBalance: 0,
      employmentAppointedCount: 1,
      moneyInLieuCount: 0,
      rnrTotalCashAwarded: 386000,
    },
    totalCount: 1,
  };

  const mockRepo: ILandPurchaseTallyRepository = {
    getTallyReport: vi.fn().mockResolvedValue(mockReport),
  };

  it('returns successful result with rows and KPIs for valid filter', async () => {
    const useCase = new GetLandPurchaseTallyReportUseCase(mockRepo);
    const result = await useCase.execute({
      proposalId: '99999999-9999-9999-9999-999999999999',
      limit: 50,
      offset: 0,
    });

    expect(result.isSuccess).toBe(true);
    if (result.isSuccess) {
      expect(result.value.rows).toHaveLength(1);
      expect(result.value.rows[0].financial_tally_status).toBe('FULLY_DISBURSED');
      expect(result.value.rows[0].employment_tally_status).toBe('JOB_APPOINTED');
      expect(result.value.kpi.totalAcquiredAcres).toBe(2.5);
      expect(result.value.kpi.totalAwardDetermined).toBe(1250000);
      expect(result.value.kpi.totalDisbursedAmount).toBe(1250000);
      expect(result.value.kpi.undisbursedBalance).toBe(0);
    }
  });

  it('rejects invalid limit exceeding 1000 with fail result', async () => {
    const useCase = new GetLandPurchaseTallyReportUseCase(mockRepo);
    const result = await useCase.execute({ limit: 5000 });

    expect(result.isFailure).toBe(true);
    if (result.isFailure) {
      expect(result.error).toContain('validation.invalid_limit');
    }
  });

  it('rejects negative offset with fail result', async () => {
    const useCase = new GetLandPurchaseTallyReportUseCase(mockRepo);
    const result = await useCase.execute({ offset: -10 });

    expect(result.isFailure).toBe(true);
    if (result.isFailure) {
      expect(result.error).toContain('validation.invalid_offset');
    }
  });

  it('handles repository failure gracefully without throwing', async () => {
    const failingRepo: ILandPurchaseTallyRepository = {
      getTallyReport: vi.fn().mockRejectedValue(new Error('Database connectivity lost')),
    };
    const useCase = new GetLandPurchaseTallyReportUseCase(failingRepo);
    const result = await useCase.execute({});

    expect(result.isFailure).toBe(true);
    if (result.isFailure) {
      expect(result.error).toContain('Database connectivity lost');
    }
  });
});
