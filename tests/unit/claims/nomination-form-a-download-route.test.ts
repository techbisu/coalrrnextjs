import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { GET as canonicalGet } from '@/app/api/claims/nomination-form-a/download/route'
import { GET as forwarderGetD } from '@/app/api/claims/nomination-form-d/download-form-a/route'
import { GET as forwarderGetA } from '@/app/api/claims/nomination-form-a/download-form-a/route'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { FormAResolver } from '@/modules/document-engine/application/resolvers/FormAResolver'
import { DocxGeneratorEngine, PdfService } from '@/lib/engines'
import { uploadFileUseCase, prepareFileDownloadUseCase } from '@/infrastructure/di/modules/file.di'
import { Ok, Fail } from '@/core/result/Result'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}))

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    employment_nominee_pool: {
      findUnique: vi.fn(),
    },
    form_i_claim: {
      findMany: vi.fn(),
    },
    file_record: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  },
}))

vi.mock('@/modules/document-engine/application/resolvers/FormAResolver', () => {
  const FormAResolverMock = vi.fn()
  FormAResolverMock.prototype.resolve = vi.fn()
  return {
    FormAResolver: FormAResolverMock,
  }
})

vi.mock('@/lib/engines', () => ({
  DocxGeneratorEngine: {
    generate: vi.fn(() => Buffer.from('mock-docx-buffer')),
  },
  PdfService: {
    convertToPdf: vi.fn(async () => Buffer.from('%PDF-mock-buffer')),
  },
}))

vi.mock('@/infrastructure/di/modules/file.di', () => ({
  uploadFileUseCase: {
    execute: vi.fn(),
  },
  prepareFileDownloadUseCase: {
    execute: vi.fn(),
  },
}))

describe('Form-A Download Canonical & Forwarder Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('verifies that backward-compatibility routes re-export the canonical handler', () => {
    expect(forwarderGetD).toBe(canonicalGet)
    expect(forwarderGetA).toBe(canonicalGet)
  })

  it('returns 400 Bad Request when pool_id is missing', async () => {
    const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download')
    const res = await canonicalGet(req)

    expect(res.status).toBe(400)
    const text = await res.text()
    expect(text).toContain('Missing required query parameter: pool_id')
  })

  it('returns 401 Unauthorized when neither staff nor citizen is authorized', async () => {
    vi.mocked(authorizeApi).mockResolvedValue({ success: false, response: null } as any)
    vi.mocked(getCurrentCitizen).mockResolvedValue(null)

    const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-123')
    const res = await canonicalGet(req)

    expect(res.status).toBe(401)
    const text = await res.text()
    expect(text).toContain('Unauthorized to download Form-A document')
  })

  it('returns 404 Not Found when nomination pool record is not found', async () => {
    vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'staff-1' } } as any)
    const resolveMock = vi.fn().mockResolvedValue({
      fields: { Status: 'NOT_FOUND' },
      tables: {},
    })
    vi.mocked(FormAResolver).prototype.resolve = resolveMock

    const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-not-found')
    const res = await canonicalGet(req)

    expect(res.status).toBe(404)
    const text = await res.text()
    expect(text).toContain('Nomination pool record not found for Form-A generation')
  })

  it('successfully serves through the Global File Service with x-coalrr-file-id and watermarked buffer', async () => {
    vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'staff-1' } } as any)
    const resolveMock = vi.fn().mockResolvedValue({
      fields: {
        NomineeName: 'Anita Sharma',
        ApplicationCode: 'APP-001',
      },
      tables: {},
    })
    vi.mocked(FormAResolver).prototype.resolve = resolveMock

    vi.mocked(uploadFileUseCase.execute).mockResolvedValue(
      Ok({ id: 'file-global-uuid-123' } as any)
    )
    vi.mocked(prepareFileDownloadUseCase.execute).mockResolvedValue(
      Ok({
        buffer: Buffer.from('%PDF-watermarked-global-service'),
        mimeType: 'application/pdf',
        originalName: 'Form-A_Anita_Sharma_APP-001.pdf',
        isPreview: false,
      })
    )

    const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-123&format=pdf')
    const res = await canonicalGet(req)

    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/pdf')
    expect(res.headers.get('Content-Disposition')).toContain('Form-A_Anita_Sharma_APP-001.pdf')
    expect(res.headers.get('x-coalrr-file-id')).toBe('file-global-uuid-123')
  })

  it('gracefully falls back to direct streaming if the Global File Service encounters an error', async () => {
    vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'staff-1' } } as any)
    const resolveMock = vi.fn().mockResolvedValue({
      fields: {
        NomineeName: 'Anita Sharma',
        ApplicationCode: 'APP-001',
      },
      tables: {},
    })
    vi.mocked(FormAResolver).prototype.resolve = resolveMock

    // Simulate file service failure
    vi.mocked(uploadFileUseCase.execute).mockRejectedValue(new Error('Storage unavailable'))

    const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-123&format=docx')
    const res = await canonicalGet(req)

    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )
    expect(res.headers.get('Content-Disposition')).toContain('Form-A_Anita_Sharma_APP-001.docx')
    expect(res.headers.get('x-coalrr-file-id')).toBeNull()
  })
})
