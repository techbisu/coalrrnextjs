import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ClaimAcknowledgmentPdfService, ClaimAcknowledgmentData } from '@/modules/claims/application/services/ClaimAcknowledgmentPdfService';
import { NextRequest } from 'next/server';

vi.mock('@/lib/db', () => ({
  db: {
    form_i_claim: {
      findFirst: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}));

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(),
}));

vi.mock('@/infrastructure/di/modules/file.di', () => ({
  uploadFileUseCase: {
    execute: vi.fn().mockResolvedValue({ isSuccess: true }),
  },
}));

import { db } from '@/lib/db';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { getCurrentCitizen } from '@/lib/citizen-auth';
import { GET } from '@/app/api/claims/[id]/acknowledgment/route';

describe('ClaimAcknowledgmentPdfService', { timeout: 20000 }, () => {
  const sampleData: ClaimAcknowledgmentData = {
    claimId: 'claim-123',
    claimCode: 'CLM/2026/001',
    acknowledgmentNumber: 'ACK-CLM-2026-001',
    submissionTimestamp: new Date('2026-11-20T10:00:00Z'),
    status: 'SUBMITTED',
    claimant: {
      name: 'Rameshwar Mahato',
      fatherHusbandName: 'Late Shibu Mahato',
      panMasked: '•••• 1234',
      address: 'Village Amritnagar, Raniganj, Paschim Bardhaman',
      bankName: 'State Bank of India',
      bankBranch: 'Raniganj',
      bankAccountMasked: '••••••••5678',
      bankIfsc: 'SBIN0001234',
    },
    project: {
      projectName: 'Raniganj Underground Colliery',
      areaName: 'Raniganj Area',
    },
    plots: [
      {
        slNo: 1,
        mouza: 'Amritnagar',
        jlNo: '45',
        khatianNo: '112',
        plotNo: '405',
        shareAcres: 0.75,
        ownershipBasis: 'RECORDED_OWNER',
        optedMonetary: false,
      },
      {
        slNo: 2,
        mouza: 'Amritnagar',
        jlNo: '45',
        khatianNo: '115',
        plotNo: '409',
        shareAcres: 0.5,
        ownershipBasis: 'PURCHASE_DEED',
        optedMonetary: true,
      },
    ],
    totalShareAcres: 1.25,
    verificationUrl: 'http://localhost:3000/citizen?claim=CLM-2026-001',
  };

  it('generates a valid binary PDF buffer starting with %PDF-', async () => {
    const pdfBuffer = await ClaimAcknowledgmentPdfService.generate(sampleData);
    expect(pdfBuffer).toBeInstanceOf(Buffer);
    expect(pdfBuffer.length).toBeGreaterThan(1000);
    expect(pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });

  it('generates cleanly even with empty plot schedules', async () => {
    const emptyPlotData: ClaimAcknowledgmentData = {
      ...sampleData,
      plots: [],
      totalShareAcres: 0,
    };
    const pdfBuffer = await ClaimAcknowledgmentPdfService.generate(emptyPlotData);
    expect(pdfBuffer).toBeInstanceOf(Buffer);
    expect(pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});

describe('GET /api/claims/[id]/acknowledgment Route', { timeout: 20000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockClaim = {
    id: 'claim-123',
    claim_code: 'CLM/2026/001',
    proposal_id: 'prop-001',
    citizen_id_hash: 'abc123hash',
    claimant_name: 'Rameshwar Mahato',
    state: 'SUBMITTED',
    own_share_acres: '1.2500',
    form_i_claim_plot: [
      {
        id: 'cp-1',
        plot_no: '405',
        khatian_no: '112',
        own_share_acres: '0.7500',
        opted_monetary_in_lieu: false,
      },
    ],
  };

  it('returns 200 with PDF for authorized enterprise staff', async () => {
    (authorizeApi as any).mockResolvedValue({ success: true, user: { id: 'staff-1', roles: ['surveyor'] } });
    (db.form_i_claim.findFirst as any).mockResolvedValue(mockClaim);
    (db.acq_proposal.findUnique as any).mockResolvedValue({
      project: { projNm: 'Raniganj Colliery' },
      area: { area_en: 'Raniganj Area' },
    });

    const req = new NextRequest('http://localhost:3000/api/claims/claim-123/acknowledgment');
    const res = await GET(req, { params: Promise.resolve({ id: 'claim-123' }) });

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
    expect(res.headers.get('Content-Disposition')).toContain('attachment; filename="Claim_Acknowledgment_CLM_2026_001.pdf"');
  });

  it('supports inline=true query parameter', async () => {
    (authorizeApi as any).mockResolvedValue({ success: true, user: { id: 'staff-1' } });
    (db.form_i_claim.findFirst as any).mockResolvedValue(mockClaim);

    const req = new NextRequest('http://localhost:3000/api/claims/claim-123/acknowledgment?inline=true');
    const res = await GET(req, { params: Promise.resolve({ id: 'claim-123' }) });

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toBe('inline');
  });

  it('returns 200 for matching citizen claimant', async () => {
    (authorizeApi as any).mockResolvedValue({ success: false });
    (getCurrentCitizen as any).mockResolvedValue({
      id: 'cit-1',
      pan_hash: 'abc123hash',
      pan_number: 'ABCDE1234F',
    });
    (db.form_i_claim.findFirst as any).mockResolvedValue(mockClaim);

    const req = new NextRequest('http://localhost:3000/api/claims/claim-123/acknowledgment');
    const res = await GET(req, { params: Promise.resolve({ id: 'claim-123' }) });

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
  });

  it('returns 403 for citizen with non-matching PAN', async () => {
    (authorizeApi as any).mockResolvedValue({ success: false });
    (getCurrentCitizen as any).mockResolvedValue({
      id: 'cit-diff',
      pan_hash: 'differenthash',
      pan_number: 'ZZZZZ9999Z',
    });
    (db.form_i_claim.findFirst as any).mockResolvedValue(mockClaim);

    const req = new NextRequest('http://localhost:3000/api/claims/claim-123/acknowledgment');
    const res = await GET(req, { params: Promise.resolve({ id: 'claim-123' }) });

    expect(res.status).toBe(403);
  });

  it('returns 404 if claim does not exist', async () => {
    (authorizeApi as any).mockResolvedValue({ success: true });
    (db.form_i_claim.findFirst as any).mockResolvedValue(null);

    const req = new NextRequest('http://localhost:3000/api/claims/nonexistent/acknowledgment');
    const res = await GET(req, { params: Promise.resolve({ id: 'nonexistent' }) });

    expect(res.status).toBe(404);
  });
});
