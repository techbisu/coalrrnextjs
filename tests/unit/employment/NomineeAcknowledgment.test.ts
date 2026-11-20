import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NomineeAcknowledgmentPdfService, NomineeAcknowledgmentData } from '@/modules/employment/application/services/NomineeAcknowledgmentPdfService';
import { NextRequest } from 'next/server';

vi.mock('@/lib/db', () => ({
  db: {
    application: {
      findFirst: vi.fn(),
    },
    employment_nominee_pool: {
      findFirst: vi.fn(),
    },
    form_i_claim: {
      findMany: vi.fn(),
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
import { GET } from '@/app/api/employment/documents/download-acknowledgment/route';

describe('NomineeAcknowledgmentPdfService', { timeout: 20000 }, () => {
  const sampleData: NomineeAcknowledgmentData = {
    applicationId: 'app-001',
    applicationCode: 'EMP/KOC/2026/001',
    poolId: 'pool-001',
    acknowledgmentNumber: 'ACK-EMP-KOC-2026-001',
    submissionTimestamp: new Date('2026-11-20T11:00:00Z'),
    status: 'SUBMITTED',
    candidate: {
      name: 'Subhas Chandra Bose',
      fatherGuardianName: 'Janakinath Bose',
      dob: '23/01/1995',
      calculatedAgeYears: 31,
      calculatedAgeMonths: 9,
      gender: 'M',
      category: 'General',
      panMasked: '•••• 5678',
      phoneMasked: '98765•••••',
      address: 'Village Pandaveswar, Paschim Bardhaman',
      education: 'Higher Secondary (10+2)',
    },
    pooling: {
      projectName: 'Kottadih OCP',
      projCd: 'KOC',
      areaName: 'Pandaveswar Area',
      primaryLandownerName: 'Janakinath Bose',
      relationshipWithLandloser: 'Father',
      totalPooledAcreage: 2.35,
      quotaThresholdMet: true,
    },
    contributingPlots: [
      {
        slNo: 1,
        landownerName: 'Janakinath Bose',
        mouza: 'Pandaveswar',
        khatianPlot: 'Plot 501',
        contributedAcres: 1.5,
        shareRegisterRef: 'SR-101',
      },
      {
        slNo: 2,
        landownerName: 'Prabhabati Bose',
        mouza: 'Pandaveswar',
        khatianPlot: 'Plot 502',
        contributedAcres: 0.85,
        shareRegisterRef: 'SR-102',
      },
    ],
    relativeDeclaration: {
      hasRelativeInECL: true,
      relativeDetails: 'Birendranath Bose (Overman, Kottadih Colliery)',
    },
    verificationUrl: 'http://localhost:3000/citizen?app=EMP-KOC-2026-001',
  };

  it('generates a valid binary PDF buffer starting with %PDF-', async () => {
    const pdfBuffer = await NomineeAcknowledgmentPdfService.generate(sampleData);
    expect(pdfBuffer).toBeInstanceOf(Buffer);
    expect(pdfBuffer.length).toBeGreaterThan(1000);
    expect(pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });

  it('generates cleanly when candidate has no close relative in ECL', async () => {
    const noRelativeData: NomineeAcknowledgmentData = {
      ...sampleData,
      relativeDeclaration: {
        hasRelativeInECL: false,
      },
    };
    const pdfBuffer = await NomineeAcknowledgmentPdfService.generate(noRelativeData);
    expect(pdfBuffer).toBeInstanceOf(Buffer);
    expect(pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});

describe('GET /api/employment/documents/download-acknowledgment Route', { timeout: 20000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockApp = {
    application_id: 'app-001',
    application_code: 'EMP/KOC/2026/001',
    nominee_name: 'Subhas Chandra Bose',
    nominee_pan_hash: 'nomineepanhash',
    nominee_owner_id: 'owner-candidate',
    state: 'SUBMITTED',
    pooled_acreage: '2.3500',
    entry_ts: BigInt(1763636400),
    project: {
      projNm: 'Kottadih OCP',
    },
    nominee_pool: {
      pool_id: 'pool-001',
      nominee_name: 'Subhas Chandra Bose',
      nominee_pan_hash: 'nomineepanhash',
      pooled_acreage: '2.3500',
      threshold_met: true,
      land_owner: {
        full_name: 'Janakinath Bose',
      },
      nominee_pool_contribution: [
        {
          id: 'npc-1',
          share_acres: '1.5000',
          share_reg_id: 'sr-1',
          form_i_claim_id: 'claim-101',
        },
      ],
    },
  };

  it('returns 200 with PDF for authorized enterprise staff', async () => {
    (authorizeApi as any).mockResolvedValue({ success: true, user: { id: 'staff-1', roles: ['admin'] } });
    (db.application.findFirst as any).mockResolvedValue(mockApp);

    const req = new NextRequest('http://localhost:3000/api/employment/documents/download-acknowledgment?application_id=app-001');
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
    expect(res.headers.get('Content-Disposition')).toContain('attachment; filename="Nomination_Acknowledgment_Subhas_Chandra_Bose_EMP_KOC_2026_001.pdf"');
  });

  it('supports inline=true query parameter', async () => {
    (authorizeApi as any).mockResolvedValue({ success: true, user: { id: 'staff-1' } });
    (db.application.findFirst as any).mockResolvedValue(mockApp);

    const req = new NextRequest('http://localhost:3000/api/employment/documents/download-acknowledgment?application_id=app-001&inline=true');
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toBe('inline');
  });

  it('returns 200 for matching candidate citizen', async () => {
    (authorizeApi as any).mockResolvedValue({ success: false });
    (getCurrentCitizen as any).mockResolvedValue({
      id: 'cit-candidate',
      pan_hash: 'nomineepanhash',
      pan_number: 'NOMINEE123',
    });
    (db.application.findFirst as any).mockResolvedValue(mockApp);

    const req = new NextRequest('http://localhost:3000/api/employment/documents/download-acknowledgment?application_id=app-001');
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
  });

  it('returns 200 for contributing landowner citizen in pool', async () => {
    (authorizeApi as any).mockResolvedValue({ success: false });
    (getCurrentCitizen as any).mockResolvedValue({
      id: 'cit-landowner',
      pan_hash: 'landownerhash',
      owner_id: 'owner-janakinath',
    });
    (db.application.findFirst as any).mockResolvedValue(mockApp);
    (db.form_i_claim.findMany as any).mockResolvedValue([
      { citizen_id_hash: 'landownerhash', citizen_id: 'cit-landowner', owner_id: 'owner-janakinath' },
    ]);

    const req = new NextRequest('http://localhost:3000/api/employment/documents/download-acknowledgment?application_id=app-001');
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
  });

  it('returns 403 for unauthorized citizen with no link to application or pool', async () => {
    (authorizeApi as any).mockResolvedValue({ success: false });
    (getCurrentCitizen as any).mockResolvedValue({
      id: 'cit-unrelated',
      pan_hash: 'unrelatedhash',
    });
    (db.application.findFirst as any).mockResolvedValue(mockApp);
    (db.form_i_claim.findMany as any).mockResolvedValue([]);

    const req = new NextRequest('http://localhost:3000/api/employment/documents/download-acknowledgment?application_id=app-001');
    const res = await GET(req);

    expect(res.status).toBe(403);
  });

  it('returns 400 when missing both application_id and pool_id', async () => {
    const req = new NextRequest('http://localhost:3000/api/employment/documents/download-acknowledgment');
    const res = await GET(req);

    expect(res.status).toBe(400);
  });

  it('returns 404 when application/pool record is not found', async () => {
    (authorizeApi as any).mockResolvedValue({ success: true });
    (db.application.findFirst as any).mockResolvedValue(null);
    (db.employment_nominee_pool.findFirst as any).mockResolvedValue(null);

    const req = new NextRequest('http://localhost:3000/api/employment/documents/download-acknowledgment?application_id=nonexistent');
    const res = await GET(req);

    expect(res.status).toBe(404);
  });
});
