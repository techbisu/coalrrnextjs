import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { GET as canonicalGet } from '@/app/api/claims/nomination-form-a/download/route'
import { GET as forwarderGetD } from '@/app/api/claims/nomination-form-d/download-form-a/route'
import { GET as forwarderGetA } from '@/app/api/claims/nomination-form-a/download-form-a/route'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { resolverRegistry } from '@/infrastructure/di/modules/document-engine.di'
import { Container } from '@/infrastructure/di/Container'
import { uploadFileUseCase, prepareFileDownloadUseCase } from '@/infrastructure/di/modules/file.di'
import { DOCUMENT_TEMPLATES, FORM_A_CONFIG } from '@/core/config/document-engine.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { db } from '@/lib/db'
import { Ok } from '@/core/result/Result'

const { mockResolve, mockAuditLogCustomAction } = vi.hoisted(() => ({
  mockResolve: vi.fn(),
  mockAuditLogCustomAction: vi.fn().mockResolvedValue(undefined),
}))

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
      findUnique: vi.fn(),
    },
    land_owner: {
      findFirst: vi.fn(),
    },
    file_record: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  },
}))

vi.mock('@/infrastructure/di/modules/document-engine.di', () => ({
  resolverRegistry: {
    getResolver: vi.fn(() => ({
      resolve: mockResolve,
    })),
  },
}))

vi.mock('@/infrastructure/di/Container', () => ({
  Container: {
    auditService: {
      logCustomAction: mockAuditLogCustomAction,
    },
  },
}))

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
    expect(mockAuditLogCustomAction).not.toHaveBeenCalled()
  })

  it('returns 401 Unauthorized when neither staff nor citizen is authorized', async () => {
    vi.mocked(authorizeApi).mockResolvedValue({ success: false, response: null } as any)
    vi.mocked(getCurrentCitizen).mockResolvedValue(null)

    const req = new NextRequest(
      'http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-123'
    )
    const res = await canonicalGet(req)

    expect(res.status).toBe(401)
    const text = await res.text()
    expect(text).toContain('Unauthorized to download Form-A document')
    expect(mockAuditLogCustomAction).not.toHaveBeenCalled()
  })

  it('returns 404 Not Found when nomination pool record is not found via DI resolverRegistry', async () => {
    vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'staff-1' } } as any)
    vi.mocked(getCurrentCitizen).mockResolvedValue(null)
    mockResolve.mockResolvedValue({
      fields: { Status: FORM_A_CONFIG.notFoundStatus },
      tables: {},
    })

    const req = new NextRequest(
      'http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-not-found'
    )
    const res = await canonicalGet(req)

    expect(res.status).toBe(404)
    expect(resolverRegistry.getResolver).toHaveBeenCalledWith(DOCUMENT_TEMPLATES.FORM_A)
    const text = await res.text()
    expect(text).toContain('Nomination pool record not found for Form-A generation')
    expect(mockAuditLogCustomAction).not.toHaveBeenCalled()
  })

  it('resolves via resolverRegistry DI, logs PII audit via Container.auditService, and serves through Global File Service', async () => {
    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: { id: 'staff-1', roles: ['unit_officer'] },
    } as any)
    vi.mocked(getCurrentCitizen).mockResolvedValue(null)
    mockResolve.mockResolvedValue({
      fields: {
        NomineeName: 'Anita Sharma',
        ApplicationCode: 'APP-001',
      },
      tables: {},
    })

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

    const req = new NextRequest(
      'http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-123&format=pdf'
    )
    const res = await canonicalGet(req)

    expect(res.status).toBe(200)
    expect(resolverRegistry.getResolver).toHaveBeenCalledWith(DOCUMENT_TEMPLATES.FORM_A)
    expect(mockResolve).toHaveBeenCalledWith('pool-123', { contribution_id: undefined })
    expect(res.headers.get('Content-Type')).toBe('application/pdf')
    expect(res.headers.get('Content-Disposition')).toContain('Form-A_Anita_Sharma_APP-001.pdf')
    expect(res.headers.get('x-coalrr-file-id')).toBe('file-global-uuid-123')

    expect(Container.auditService.logCustomAction).toHaveBeenCalledTimes(1)
    expect(Container.auditService.logCustomAction).toHaveBeenCalledWith(
      expect.objectContaining({
        activity: 'FORM_A_DOWNLOAD',
        action: 'FORM_A_DOWNLOAD',
        entityType: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
        entityId: 'pool-123',
        userId: 'staff-1',
        metadata: {
          action: 'FORM_A_DOWNLOAD',
          entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
          entity_id: 'pool-123',
          contribution_id: null,
          format: 'pdf',
          role_scope: 'unit_officer',
        },
      })
    )
  })

  it('logs PII audit for citizen downloads without exposing plaintext PAN/Aadhaar/EPIC and falls back gracefully if Global File Service fails', async () => {
    const candidatePan = 'ABCDE1234F'
    const candidatePanHash = IdentityCryptoService.hashPAN(candidatePan)!

    vi.mocked(authorizeApi).mockResolvedValue({ success: false } as any)
    vi.mocked(getCurrentCitizen).mockResolvedValue({
      id: 'citizen-1',
      full_name: 'Anita Sharma',
      pan_hash: candidatePanHash,
      pan_number: candidatePan,
      pan_last4: '234F',
    } as any)
    vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
      pool_id: 'pool-123',
      nominee_name: 'Anita Sharma',
      nominee_pan_hash: candidatePanHash,
      nominee_pan_last4: '234F',
      nominee_pool_contribution: [{ id: 'contrib-99', form_i_claim_id: 'claim-99' }],
    } as any)

    mockResolve.mockResolvedValue({
      fields: {
        NomineeName: 'Anita Sharma',
        ApplicationCode: 'APP-001',
      },
      tables: {},
    })

    vi.mocked(uploadFileUseCase.execute).mockRejectedValue(new Error('Storage unavailable'))

    const req = new NextRequest(
      'http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-123&contribution_id=contrib-99&format=docx'
    )
    const res = await canonicalGet(req)

    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )
    expect(res.headers.get('Content-Disposition')).toContain('Form-A_Anita_Sharma_APP-001')
    expect(res.headers.get('x-coalrr-file-id')).toBeNull()

    expect(Container.auditService.logCustomAction).toHaveBeenCalledTimes(1)
    const auditCall = mockAuditLogCustomAction.mock.calls[0]?.[0]
    expect(auditCall).toMatchObject({
      activity: 'FORM_A_DOWNLOAD',
      entityType: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
      entityId: 'pool-123',
      userId: 'citizen-1',
      metadata: {
        contribution_id: 'contrib-99',
        format: 'docx',
        role_scope: 'CITIZEN',
      },
    })
    expect(JSON.stringify(auditCall)).not.toContain(candidatePan)
  })
})
