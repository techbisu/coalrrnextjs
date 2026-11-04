import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/claims/[id]/download/route';
import { getCurrentCitizen } from '@/lib/citizen-auth';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { claimRepository } from '@/infrastructure/di/Container';
import { FormIResolver } from '@/modules/document-engine/application/resolvers/FormIResolver';
import { DocxGeneratorEngine, PdfService } from '@/lib/engines';

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(),
}));

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}));

vi.mock('@/infrastructure/di/Container', () => ({
  claimRepository: {
    findById: vi.fn(),
    findByClaimCode: vi.fn(),
  },
}));

vi.mock('@/modules/document-engine/application/resolvers/FormIResolver', () => {
  return {
    FormIResolver: vi.fn().mockImplementation(() => ({
      resolve: vi.fn().mockResolvedValue({
        fields: { ClaimCode: 'CLAIM-2026-001' },
        tables: { LandParcels: [] },
      }),
    })),
  };
});

vi.mock('@/lib/engines', () => ({
  DocxGeneratorEngine: {
    generate: vi.fn(() => Buffer.from('mock-docx-buffer')),
  },
  PdfService: {
    convertToPdf: vi.fn(async () => Buffer.from('%PDF-mock-pdf-buffer')),
  },
}));

describe('GET /api/claims/[id]/download', () => {
  const sampleUuid = 'a0000000-0000-0000-0000-000000000001';
  const sampleClaimCode = 'CLAIM-2026-001';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('safely finds claim by claim_code when id is non-UUID claim code', async () => {
    vi.mocked(getCurrentCitizen).mockResolvedValue(null);
    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: { id: 'usr-1', roles: ['officer'], permissions: ['claim.view'] },
    } as any);

    vi.mocked(claimRepository.findByClaimCode).mockResolvedValue({
      id: sampleUuid,
      claim_code: sampleClaimCode,
    });

    const req = new Request(`http://localhost:3000/api/claims/${sampleClaimCode}/download`);
    const res = await GET(req as any, { params: Promise.resolve({ id: sampleClaimCode }) });

    expect(res.status).toBe(200);
    expect(claimRepository.findByClaimCode).toHaveBeenCalledWith(sampleClaimCode);
    expect(claimRepository.findById).not.toHaveBeenCalled();
    expect(res.headers.get('Content-Type')).toContain('wordprocessingml.document');
  });

  it('finds claim by id when id is a valid UUID', async () => {
    vi.mocked(getCurrentCitizen).mockResolvedValue(null);
    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: { id: 'usr-1', roles: ['officer'], permissions: ['claim.view'] },
    } as any);

    vi.mocked(claimRepository.findById).mockResolvedValue({
      id: sampleUuid,
      claim_code: sampleClaimCode,
    });

    const req = new Request(`http://localhost:3000/api/claims/${sampleUuid}/download`);
    const res = await GET(req as any, { params: Promise.resolve({ id: sampleUuid }) });

    expect(res.status).toBe(200);
    expect(claimRepository.findById).toHaveBeenCalledWith(sampleUuid);
    expect(claimRepository.findByClaimCode).not.toHaveBeenCalled();
  });

  it('serves PDF when format=pdf is requested', async () => {
    vi.mocked(getCurrentCitizen).mockResolvedValue(null);
    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: { id: 'usr-1', roles: ['officer'], permissions: ['claim.view'] },
    } as any);

    vi.mocked(claimRepository.findByClaimCode).mockResolvedValue({
      id: sampleUuid,
      claim_code: sampleClaimCode,
    });

    const req = new Request(`http://localhost:3000/api/claims/${sampleClaimCode}/download?format=pdf`);
    const res = await GET(req as any, { params: Promise.resolve({ id: sampleClaimCode }) });

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
    expect(PdfService.convertToPdf).toHaveBeenCalled();
  });

  it('returns 404 when claim is not found', async () => {
    vi.mocked(getCurrentCitizen).mockResolvedValue(null);
    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: { id: 'usr-1', roles: ['officer'], permissions: ['claim.view'] },
    } as any);

    vi.mocked(claimRepository.findByClaimCode).mockResolvedValue(null);

    const req = new Request('http://localhost:3000/api/claims/UNKNOWN-CLAIM/download');
    const res = await GET(req as any, { params: Promise.resolve({ id: 'UNKNOWN-CLAIM' }) });

    expect(res.status).toBe(404);
  });
});
