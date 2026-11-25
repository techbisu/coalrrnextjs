import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST, GET } from '@/app/api/files/upload/route';
import { getCurrentUser } from '@/lib/auth';
import { getCurrentCitizen } from '@/lib/citizen-auth';
import { uploadFileUseCase } from '@/infrastructure/di/Container';
import { Ok } from '@/core/result/Result';

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(),
}));

vi.mock('@/infrastructure/di/Container', () => ({
  uploadFileUseCase: {
    execute: vi.fn(),
  },
}));

describe('POST /api/files/upload — Dual Realm Authentication (DEC-3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function createMockRequest(fileContent: string, fileName = 'sample.pdf', mimeType = 'application/pdf') {
    const file = {
      name: fileName,
      type: mimeType,
      size: fileContent.length,
      arrayBuffer: vi.fn().mockResolvedValue(Buffer.from(fileContent)),
    };

    const formData = {
      get: vi.fn((key: string) => {
        if (key === 'file') return file;
        if (key === 'module') return 'form_i_claims';
        if (key === 'entity_type') return 'form_i_claim';
        if (key === 'entity_id') return 'claim-123';
        return null;
      }),
    };

    return {
      formData: vi.fn().mockResolvedValue(formData),
    } as unknown as Request;
  }

  it('rejects with 401 when neither employee nor citizen session is present', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    vi.mocked(getCurrentCitizen).mockResolvedValue(null);

    const req = createMockRequest('sample content');
    const res = await POST(req);
    expect(res.status).toBe(401);

    const json = await res.json();
    expect(json.error).toBe('Unauthorized');
    expect(uploadFileUseCase.execute).not.toHaveBeenCalled();
  });

  it('allows upload when employee session is present', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: 'emp-456',
      name: 'Surveyor User',
      email: 'surveyor@coalrr.test',
      roles: ['surveyor'],
    } as any);
    vi.mocked(getCurrentCitizen).mockResolvedValue(null);
    vi.mocked(uploadFileUseCase.execute).mockResolvedValue(
      Ok({ id: 'file-uuid-1', originalName: 'sample.pdf' } as any)
    );

    const req = createMockRequest('sample content');
    const res = await POST(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.file_id).toBe('file-uuid-1');
    expect(json.fileId).toBe('file-uuid-1');
    expect(json.id).toBe('file-uuid-1');
    expect(uploadFileUseCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: 'emp-456',
        module: 'form_i_claims',
        entityType: 'form_i_claim',
        entityId: 'claim-123',
      })
    );
  });

  it('allows upload when citizen portal session is present (Form 1 claim flow)', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    vi.mocked(getCurrentCitizen).mockResolvedValue({
      id: 'citizen-uuid-789',
      name: 'Ramesh Kumar',
      full_name: 'Ramesh Kumar',
      pan_hash: 'a'.repeat(64),
      pan_last4: '1234',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      owner_id: 'owner-uuid-1',
    });
    vi.mocked(uploadFileUseCase.execute).mockResolvedValue(
      Ok({ id: 'file-uuid-citizen-doc', originalName: 'sample.pdf' } as any)
    );

    const req = createMockRequest('sample citizen land document');
    const res = await POST(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.file_id).toBe('file-uuid-citizen-doc');
    expect(json.fileId).toBe('file-uuid-citizen-doc');
    expect(uploadFileUseCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: 'citizen-uuid-789',
        module: 'form_i_claims',
        entityType: 'form_i_claim',
        entityId: 'claim-123',
      })
    );
  });

  it('responds with 200 on GET /api/files/upload health check', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe('ok');
  });
});
