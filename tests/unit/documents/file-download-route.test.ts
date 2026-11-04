import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/files/[fileId]/download/route';
import { getCurrentUser } from '@/lib/auth';
import { downloadFileUseCase } from '@/infrastructure/di/Container';
import { signFileDownloadToken } from '@/core/authorization/utils/signed-token';

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock('@/infrastructure/di/Container', () => ({
  downloadFileUseCase: {
    execute: vi.fn(),
  },
  Container: {
    documentInstanceRepository: {
      findByFileId: vi.fn().mockResolvedValue(null),
    },
  },
}));

vi.mock('@/lib/engines', () => ({
  PdfService: {
    convertToPdf: vi.fn(async (buf: Buffer) => Buffer.from('%PDF-mock-pdf')),
  },
}));

vi.mock('qrcode', () => ({
  default: {
    toBuffer: vi.fn(async () => Buffer.from('mock-qr')),
  },
}));

vi.mock('pdf-lib', () => {
  const mockPage = {
    getSize: () => ({ width: 600, height: 800 }),
    drawRectangle: vi.fn(),
    drawText: vi.fn(),
    drawImage: vi.fn(),
  };
  const mockDoc = {
    getPages: () => [mockPage],
    embedFont: vi.fn().mockResolvedValue({}),
    embedPng: vi.fn().mockResolvedValue({ scale: () => ({ width: 50, height: 50 }) }),
    save: vi.fn().mockResolvedValue(new Uint8Array(Buffer.from('%PDF-saved'))),
  };
  return {
    PDFDocument: {
      load: vi.fn().mockResolvedValue(mockDoc),
    },
    rgb: vi.fn(),
    StandardFonts: { Helvetica: 'Helvetica' },
  };
});

describe('GET /api/files/[fileId]/download — Raw DOCX Permission & Token Policy', () => {
  const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setupFileMock = (mimeType = docxMime, originalName = 'document.docx') => {
    vi.mocked(downloadFileUseCase.execute).mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: {
        buffer: Buffer.from('PK-mock-docx-binary'),
        mimeType,
        originalName,
      },
      error: null,
    } as any);
  };

  const createBase64Token = (payloadObj: any) => {
    return signFileDownloadToken({
      fileId: 'file-101',
      exp: Date.now() + 3600000,
      ...payloadObj,
    });
  };

  describe('1. Active Session Downloads', () => {
    it('allows raw DOCX download when session user has document.download_docx permission', async () => {
      setupFileMock();
      vi.mocked(getCurrentUser).mockResolvedValue({
        id: 'usr-1',
        name: 'Authorized User',
        roles: ['officer'],
        permissions: ['document.download_docx'],
      } as any);

      const req = new Request('http://localhost:3000/api/files/file-101/download');
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe(docxMime);
    });

    it('denies raw DOCX download (403) when session user lacks DOCX permissions', async () => {
      setupFileMock();
      vi.mocked(getCurrentUser).mockResolvedValue({
        id: 'usr-2',
        name: 'Regular Viewer',
        roles: ['viewer'],
        permissions: ['document.view'],
      } as any);

      const req = new Request('http://localhost:3000/api/files/file-101/download');
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(403);
      const text = await res.text();
      expect(text).toContain('Requires permission (document.download_docx or document.edit)');
    });
  });

  describe('2. Token Downloads — Token-Derived Auth & Policy', () => {
    it('allows raw DOCX download when token claims include document.download_docx permission', async () => {
      setupFileMock();
      const token = createBase64Token({
        userId: 'ext-usr-1',
        userName: 'External Signer',
        exp: Date.now() + 3600000,
        permissions: ['document.download_docx'],
      });

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${token}`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe(docxMime);
    });

    it('allows raw DOCX download when token has explicit policy allowRawDocx: true', async () => {
      setupFileMock();
      const token = createBase64Token({
        exp: Date.now() + 3600000,
        allowRawDocx: true,
      });

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${token}`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe(docxMime);
    });

    it('allows raw DOCX download when token has scope: "raw_docx"', async () => {
      setupFileMock();
      const token = createBase64Token({
        exp: Date.now() + 3600000,
        scope: 'raw_docx',
      });

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${token}`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe(docxMime);
    });

    it('denies raw DOCX download (403) when token policy explicitly sets allowRawDocx: false', async () => {
      setupFileMock();
      const token = createBase64Token({
        exp: Date.now() + 3600000,
        allowRawDocx: false,
        permissions: ['document.download_docx'], // Even with permission, explicit policy disallows
      });

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${token}`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(403);
      const text = await res.text();
      expect(text).toContain('Token policy disallows downloading raw DOCX files');
    });

    it('denies raw DOCX download (403) when token has no DOCX claims and no explicit policy', async () => {
      setupFileMock();
      const token = createBase64Token({
        userId: 'guest-1',
        exp: Date.now() + 3600000,
        permissions: ['document.view'],
      });

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${token}`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(403);
      const text = await res.text();
      expect(text).toContain('Requires permission (document.download_docx or document.edit)');
    });

    it('returns 403 when token is expired', async () => {
      setupFileMock();
      const token = createBase64Token({
        exp: Date.now() - 1000,
        allowRawDocx: true,
      });

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${token}`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(403);
      const text = await res.text();
      expect(text).toBe('Token Expired');
    });

    it('returns 400 when token is malformed', async () => {
      setupFileMock();
      const req = new Request('http://localhost:3000/api/files/file-101/download?token=not-valid-base64-json!!!');
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(400);
      const text = await res.text();
      expect(text).toBe('Invalid Token');
    });
  });

  describe('3. Preview and PDF format bypass raw DOCX permission', () => {
    it('converts DOCX to PDF and returns 200 for preview without raw DOCX permission', async () => {
      setupFileMock();
      vi.mocked(getCurrentUser).mockResolvedValue({
        id: 'usr-preview',
        name: 'Preview User',
        roles: ['viewer'],
        permissions: [],
      } as any);

      const req = new Request('http://localhost:3000/api/files/file-101/download?preview=true');
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/pdf');
    });

    it('converts DOCX to PDF and returns 200 for format=pdf via token without raw DOCX permission', async () => {
      setupFileMock();
      const token = createBase64Token({
        exp: Date.now() + 3600000,
        permissions: [],
      });

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${token}&format=pdf`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/pdf');
    });

    it('serves pre-baked PDF directly when docInstance has pdf_file_id', async () => {
      setupFileMock();
      vi.mocked(getCurrentUser).mockResolvedValue({
        id: 'usr-preview',
        name: 'Preview User',
        roles: ['viewer'],
        permissions: [],
      } as any);

      const { Container } = await import('@/infrastructure/di/Container');
      vi.mocked(Container.documentInstanceRepository.findByFileId).mockResolvedValueOnce({
        id: 'inst-1',
        pdf_file_id: 'pdf-baked-101',
      } as any);

      vi.mocked(downloadFileUseCase.execute).mockResolvedValueOnce({
        isSuccess: true,
        value: {
          buffer: Buffer.from('%PDF-prebaked-binary'),
          mimeType: 'application/pdf',
          originalName: 'document.pdf',
        },
      } as any);

      const req = new Request('http://localhost:3000/api/files/file-101/download?format=pdf');
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/pdf');
      expect(downloadFileUseCase.execute).toHaveBeenCalledWith({
        fileId: 'pdf-baked-101',
        userId: 'usr-preview',
      });
    });
  });

  describe('4. Cryptographic Signature Verification & Scoped Authorization', () => {
    it('denies download (403) when token is completely unsigned', async () => {
      setupFileMock();
      const unsignedBase64 = Buffer.from(
        JSON.stringify({ fileId: 'file-101', exp: Date.now() + 3600000, allowRawDocx: true })
      ).toString('base64');

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${unsignedBase64}`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(403);
      const text = await res.text();
      expect(text).toContain('Forbidden: Unsigned or invalid token');
    });

    it('denies download (403) when token signature is tampered', async () => {
      setupFileMock();
      const validToken = signFileDownloadToken({
        fileId: 'file-101',
        exp: Date.now() + 3600000,
        allowRawDocx: true,
      });
      const tamperedToken = `${validToken.split('.')[0]}.tampered-invalid-signature`;

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${tamperedToken}`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(403);
      const text = await res.text();
      expect(text).toContain('Forbidden: Invalid or tampered token signature');
    });

    it('denies download (403) when token is scoped to a different fileId', async () => {
      setupFileMock();
      const wrongFileToken = signFileDownloadToken({
        fileId: 'file-999', // Token issued for file-999
        exp: Date.now() + 3600000,
        allowRawDocx: true,
      });

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${wrongFileToken}`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(403);
      const text = await res.text();
      expect(text).toContain('Forbidden: Token is not authorized for requested file');
    });

    it('denies download (403) when token is missing fileId resource scope', async () => {
      setupFileMock();
      const unscopedToken = signFileDownloadToken({
        exp: Date.now() + 3600000,
        allowRawDocx: true,
      });

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${unscopedToken}`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(403);
      const text = await res.text();
      expect(text).toContain('Forbidden: Token is missing fileId resource scope');
    });

    it('denies direct download (403) when token action scope is limited to preview', async () => {
      setupFileMock();
      const previewOnlyToken = signFileDownloadToken({
        fileId: 'file-101',
        exp: Date.now() + 3600000,
        action: 'preview',
        allowRawDocx: true,
      });

      // Attempting direct download (!isPreview)
      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${previewOnlyToken}`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(403);
      const text = await res.text();
      expect(text).toContain('Forbidden: Token only permits file preview, not direct download');
    });

    it('allows preview when token action scope is limited to preview and preview=true', async () => {
      setupFileMock();
      const previewOnlyToken = signFileDownloadToken({
        fileId: 'file-101',
        exp: Date.now() + 3600000,
        action: 'preview',
      });

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${previewOnlyToken}&preview=true`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/pdf');
    });

    it('denies raw DOCX download (403) when token format scope only allows pdf', async () => {
      setupFileMock();
      const pdfOnlyToken = signFileDownloadToken({
        fileId: 'file-101',
        exp: Date.now() + 3600000,
        allowedFormats: ['pdf'],
        allowRawDocx: true,
      });

      const req = new Request(`http://localhost:3000/api/files/file-101/download?token=${pdfOnlyToken}`);
      const res = await GET(req, { params: Promise.resolve({ fileId: 'file-101' }) });

      expect(res.status).toBe(403);
      const text = await res.text();
      expect(text).toContain('Forbidden: Token does not authorize downloading DOCX format');
    });
  });
});

