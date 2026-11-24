import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { AppointmentLetterPdfService, AppointmentLetterData } from '@/modules/employment/application/services/AppointmentLetterPdfService';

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
import { GET } from '@/app/api/employment/documents/download-appointment-letter/route';
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService';

describe('Appointment Letter Service & Download Route', { timeout: 25000 }, () => {
  const sampleAppointmentData: AppointmentLetterData = {
    applicationId: 'app-001',
    applicationCode: 'EMP/KOC/2026/001',
    jobSerialCode: 'JOB/KOC/0001',
    jobSerialNo: 1,
    issueDate: new Date('2026-11-20T10:00:00Z'),
    candidate: {
      name: 'Subhas Chandra Bose',
      fatherGuardianName: 'Janakinath Bose',
      dob: '23/01/1995',
      gender: 'M',
      category: 'General',
      panMasked: '•••• 5678',
      phoneMasked: '9876543210',
      address: 'Village Pandaveswar, Paschim Bardhaman',
      education: 'Higher Secondary (10+2)',
    },
    appointment: {
      postTitle: 'General Mazdoor (Cat-I)',
      unitCd: 'Kottadih Colliery',
      joiningDate: '2026-12-05',
      appointedBy: 'gm_lre@coalindia.in',
      appointedDate: '2026-11-20',
    },
    pooling: {
      projectName: 'Kottadih OCP',
      projCd: 'KOC',
      areaName: 'Pandaveswar Area',
      totalPooledAcreage: 2.35,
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
    verificationUrl: 'http://localhost:3000/citizen?app=EMP%2FKOC%2F2026%2F001&serial=JOB%2FKOC%2F0001',
  };

  const sampleDbApplication = {
    application_id: 'app-001',
    application_code: 'EMP/KOC/2026/001',
    proj_cd: 'KOC',
    pool_id: 'pool-001',
    nominee_pan_hash: IdentityCryptoService.hashPAN('ABCDE1234F'),
    nominee_owner_id: 'owner-candidate-001',
    nominee_name: 'Subhas Chandra Bose',
    nominee_gender: 'M',
    nominee_category: 'General',
    nominee_dob: new Date('1995-01-23'),
    nominee_education: 'Higher Secondary (10+2)',
    nominee_address: 'Village Pandaveswar, Paschim Bardhaman',
    nominee_phone: '9876543210',
    state: 'APPOINTED',
    job_serial_code: 'JOB/KOC/0001',
    job_serial_no: 1,
    appointment_data: {
      post_title: 'General Mazdoor (Cat-I)',
      unit_cd: 'Kottadih Colliery',
      joining_date: '2026-12-05',
      appointed_by: 'gm_lre@coalindia.in',
    },
    form_v_data: {
      nominee_name: 'Subhas Chandra Bose',
      nominee_father_name: 'Janakinath Bose',
      nominee_gender: 'M',
      nominee_category: 'General',
    },
    nominee_pool: {
      pool_id: 'pool-001',
      nominee_name: 'Subhas Chandra Bose',
      nominee_pan_hash: IdentityCryptoService.hashPAN('ABCDE1234F'),
      pooled_acreage: 2.35,
      land_owner: {
        full_name: 'Janakinath Bose',
      },
      nominee_pool_contribution: [
        {
          id: 'contrib-1',
          share_acres: 1.5,
          form_i_claim_id: 'claim-1',
          share_register: {
            mouza: 'Pandaveswar',
            plot_id: '501',
          },
        },
        {
          id: 'contrib-2',
          share_acres: 0.85,
          form_i_claim_id: 'claim-2',
          share_register: {
            mouza: 'Pandaveswar',
            plot_id: '502',
          },
        },
      ],
    },
    project: {
      projCd: 'KOC',
      projNm: 'Kottadih OCP',
    },
    entry_ts: BigInt(1763636400),
    updt_ts: BigInt(1763637000),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('AppointmentLetterPdfService', { timeout: 35000 }, () => {
    it('generates a valid binary PDF buffer starting with %PDF-', async () => {
      const pdfBuffer = await AppointmentLetterPdfService.generate(sampleAppointmentData);
      expect(pdfBuffer).toBeInstanceOf(Buffer);
      expect(pdfBuffer.length).toBeGreaterThan(1000);
      expect(pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    });

    it('generates cleanly with minimal plot contributions and default fields', async () => {
      const minimalData: AppointmentLetterData = {
        ...sampleAppointmentData,
        contributingPlots: [],
        candidate: {
          name: 'Minimal Candidate',
          gender: 'F',
          category: 'SC',
        },
      };
      const pdfBuffer = await AppointmentLetterPdfService.generate(minimalData);
      expect(pdfBuffer).toBeInstanceOf(Buffer);
      expect(pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    });
  });

  describe('GET /api/employment/documents/download-appointment-letter Route', { timeout: 35000 }, () => {
    it('returns 400 when application_id is missing', async () => {
      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-appointment-letter');
      const res = await GET(req);
      expect(res.status).toBe(400);
      const text = await res.text();
      expect(text).toContain('Missing required query parameter');
    });

    it('returns 404 when application is not found in database', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'staff-1', email: 'hr@coalindia.in' } } as any);
      vi.mocked(db.application.findFirst).mockResolvedValue(null);
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null);

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-appointment-letter?application_id=unknown-id');
      const res = await GET(req);
      expect(res.status).toBe(404);
      const text = await res.text();
      expect(text).toContain('Employment application not found');
    });

    it('returns 400 when application exists but is not yet appointed', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'staff-1', email: 'hr@coalindia.in' } } as any);
      vi.mocked(db.application.findFirst).mockResolvedValue({
        ...sampleDbApplication,
        state: 'HQ_SCREENING',
        job_serial_code: null,
      } as any);

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-appointment-letter?application_id=app-001');
      const res = await GET(req);
      expect(res.status).toBe(400);
      const text = await res.text();
      expect(text).toContain('Application is not yet appointed');
    });

    it('returns 403 when unauthenticated and citizen does not match', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: false, response: null } as any);
      vi.mocked(getCurrentCitizen).mockResolvedValue(null);
      vi.mocked(db.application.findFirst).mockResolvedValue(sampleDbApplication as any);

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-appointment-letter?application_id=app-001');
      const res = await GET(req);
      expect(res.status).toBe(403);
      const text = await res.text();
      expect(text).toContain('Unauthorized to download appointment order');
    });

    it('returns 200 with PDF for authorized enterprise staff', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: { id: 'emp-101', email: 'gm_lre@coalindia.in', permissions: ['employment.appoint'] },
      } as any);
      vi.mocked(db.application.findFirst).mockResolvedValue(sampleDbApplication as any);

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-appointment-letter?application_id=app-001');
      const res = await GET(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/pdf');
      expect(res.headers.get('Content-Disposition')).toContain('attachment; filename="Appointment_Order_JOB_KOC_0001.pdf"');

      const arrayBuf = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    });

    it('supports inline=true query parameter for preview', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: { id: 'emp-101', email: 'gm_lre@coalindia.in', permissions: ['employment.view'] },
      } as any);
      vi.mocked(db.application.findFirst).mockResolvedValue(sampleDbApplication as any);

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-appointment-letter?application_id=app-001&inline=true');
      const res = await GET(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Disposition')).toBe('inline');
    });

    it('returns 200 for matching candidate citizen', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: false, response: null } as any);
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-candidate-1',
        pan_number: 'ABCDE1234F',
        pan_hash: IdentityCryptoService.hashPAN('ABCDE1234F'),
        owner_id: 'owner-candidate-001',
      } as any);
      vi.mocked(db.application.findFirst).mockResolvedValue(sampleDbApplication as any);

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-appointment-letter?application_id=app-001');
      const res = await GET(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/pdf');
      const arrayBuf = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    });

    it('returns 200 for contributing landowner citizen in pool', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: false, response: null } as any);
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-contributor-2',
        pan_number: 'XYZPK9876Q',
        pan_hash: IdentityCryptoService.hashPAN('XYZPK9876Q'),
        owner_id: 'owner-contrib-2',
      } as any);

      vi.mocked(db.application.findFirst).mockResolvedValue(sampleDbApplication as any);
      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
        {
          citizen_id_hash: IdentityCryptoService.hashPAN('XYZPK9876Q'),
          citizen_id: 'citizen-contributor-2',
          owner_id: 'owner-contrib-2',
        },
      ] as any);

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-appointment-letter?application_id=app-001');
      const res = await GET(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/pdf');
    });
  });
});
