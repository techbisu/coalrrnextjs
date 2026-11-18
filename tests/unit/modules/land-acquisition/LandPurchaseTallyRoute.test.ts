/**
 * tests/unit/modules/land-acquisition/LandPurchaseTallyRoute.test.ts
 *
 * Route handler tests for GET /api/land-acquisition/tally-report (DEC-41 / BR-53).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/land-acquisition/tally-report/route';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { getLandPurchaseTallyReportUseCase } from '@/infrastructure/di/modules/land.di';
import { Ok, Fail } from '@/core/result/Result';

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}));

describe('GET /api/land-acquisition/tally-report', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockReportData = {
    rows: [
      {
        proposal_id: '11111111-1111-1111-1111-111111111111',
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

  it('rejects unauthorized requests with 401/403', async () => {
    vi.mocked(authorizeApi).mockResolvedValueOnce({
      success: false,
      response: new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 }),
    } as any);

    const req = new NextRequest('http://localhost/api/land-acquisition/tally-report');
    const res = await GET(req);

    expect(res.status).toBe(401);
  });

  it('returns JSON payload when authorized', async () => {
    vi.mocked(authorizeApi).mockResolvedValueOnce({
      success: true,
      user: { user_id: 'u-1', roles: ['surveyor'], permissions: ['proposal.view'] },
    } as any);

    vi.spyOn(getLandPurchaseTallyReportUseCase, 'execute').mockResolvedValueOnce(
      Ok(mockReportData as any)
    );

    const req = new NextRequest('http://localhost/api/land-acquisition/tally-report?proposalId=11111111-1111-1111-1111-111111111111');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data).toHaveLength(1);
    expect(json.data[0].plot_no).toBe('452');
    expect(json.kpi.totalAcquiredAcres).toBe(2.5);
  });

  it('returns CSV formatted file when format=csv is requested', async () => {
    vi.mocked(authorizeApi).mockResolvedValueOnce({
      success: true,
      user: { user_id: 'u-1', roles: ['admin'], permissions: ['proposal.view'] },
    } as any);

    vi.spyOn(getLandPurchaseTallyReportUseCase, 'execute').mockResolvedValueOnce(
      Ok(mockReportData as any)
    );

    const req = new NextRequest('http://localhost/api/land-acquisition/tally-report?format=csv');
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/csv');
    const text = await res.text();
    expect(text).toContain('Proposal No,Project Code,Mouza');
    expect(text).toContain('Formatted Plot No');
    expect(text).toContain('Mouza with JL');
    expect(text).toContain('Formatted Khatian No');
    expect(text).toContain('"PROP-2026-001"');
    expect(text).toContain('"452"');
    expect(text).toContain('"LR 452"');
    expect(text).toContain('"Dhanbad Mouza (J.L. No. 12)"');
    expect(text).toContain('"LR Kh: 88"');
  });

  it('returns 400 when use case reports validation failure', async () => {
    vi.mocked(authorizeApi).mockResolvedValueOnce({
      success: true,
      user: { user_id: 'u-1', roles: ['admin'], permissions: ['proposal.view'] },
    } as any);

    vi.spyOn(getLandPurchaseTallyReportUseCase, 'execute').mockResolvedValueOnce(
      Fail('validation.invalid_limit: Limit must be between 1 and 1000')
    );

    const req = new NextRequest('http://localhost/api/land-acquisition/tally-report?limit=5000');
    const res = await GET(req);

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('validation.invalid_limit');
  });
});
