import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { GET as getFormV } from '@/app/api/employment/documents/download-form-v/route'
import { GET as getFormVI } from '@/app/api/employment/documents/download-form-vi/route'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { FormVResolver } from '@/modules/document-engine/application/resolvers/FormVResolverxx'
import { FormVIResolver } from '@/modules/document-engine/application/resolvers/FormVIResolver'
import { DocxGeneratorEngine, PdfService } from '@/lib/engines'
import { db } from '@/lib/db'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}))

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(),
}))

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
}))

vi.mock('@/modules/document-engine/application/resolvers/FormVResolver', () => {
  const Mock = vi.fn()
  Mock.prototype.resolve = vi.fn()
  return {
    FormVResolver: Mock,
  }
})

vi.mock('@/modules/document-engine/application/resolvers/FormVIResolver', () => {
  const Mock = vi.fn()
  Mock.prototype.resolve = vi.fn()
  return {
    FormVIResolver: Mock,
  }
})

vi.mock('@/lib/engines', () => ({
  DocxGeneratorEngine: {
    generate: vi.fn(() => Buffer.from('mock-docx-buffer')),
  },
  PdfService: {
    convertToPdf: vi.fn(async () => Buffer.from('%PDF-mock-pdf-buffer')),
  },
}))

vi.mock('@/infrastructure/di/modules/file.di', () => ({
  uploadFileUseCase: {
    execute: vi.fn(async () => ({ success: true })),
  },
}))

describe('Statutory Forms Download Routes (Form-V & Form-VI)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('GET /api/employment/documents/download-form-v', () => {
    it('returns 400 when targetId is missing', async () => {
      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-form-v')
      const res = await getFormV(req)
      expect(res.status).toBe(400)
      const text = await res.text()
      expect(text).toContain('Missing required query parameter')
    })

    it('returns 401 when unauthorized', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: false, response: null } as any)
      vi.mocked(getCurrentCitizen).mockResolvedValue(null)
      vi.mocked(db.application.findFirst).mockResolvedValue(null)
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-form-v?pool_id=pool-123')
      const res = await getFormV(req)
      expect(res.status).toBe(401)
    })

    it('returns attachment disposition by default when inline is omitted', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'staff-1' } } as any)
      vi.mocked(db.application.findFirst).mockResolvedValue({
        application_id: 'app-1',
        application_code: 'EMP-001',
      } as any)
      vi.mocked(FormVResolver).prototype.resolve = vi.fn().mockResolvedValue({
        fields: {
          NomineeName: 'Rahul Kumar',
          ApplicationCode: 'EMP-001',
        },
        tables: {},
      })

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-form-v?pool_id=pool-123')
      const res = await getFormV(req)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toBe('application/pdf')
      const disposition = res.headers.get('content-disposition') || ''
      expect(disposition).toContain('attachment; filename="Form-V_Rahul_Kumar_EMP-001.pdf"')
    })

    it('returns inline disposition when inline=true is requested', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'staff-1' } } as any)
      vi.mocked(db.application.findFirst).mockResolvedValue({
        application_id: 'app-1',
        application_code: 'EMP-001',
      } as any)
      vi.mocked(FormVResolver).prototype.resolve = vi.fn().mockResolvedValue({
        fields: {
          NomineeName: 'Rahul Kumar',
          ApplicationCode: 'EMP-001',
        },
        tables: {},
      })

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-form-v?pool_id=pool-123&inline=true')
      const res = await getFormV(req)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toBe('application/pdf')
      expect(res.headers.get('content-disposition')).toBe('inline')
    })
  })

  describe('GET /api/employment/documents/download-form-vi', () => {
    it('returns 400 when targetId is missing', async () => {
      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-form-vi')
      const res = await getFormVI(req)
      expect(res.status).toBe(400)
      const text = await res.text()
      expect(text).toContain('Missing required query parameter')
    })

    it('returns 401 when unauthorized', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: false, response: null } as any)
      vi.mocked(getCurrentCitizen).mockResolvedValue(null)
      vi.mocked(db.application.findFirst).mockResolvedValue(null)
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-form-vi?pool_id=pool-123')
      const res = await getFormVI(req)
      expect(res.status).toBe(401)
    })

    it('returns attachment disposition by default when inline is omitted', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'staff-1' } } as any)
      vi.mocked(db.application.findFirst).mockResolvedValue({
        application_id: 'app-1',
        application_code: 'EMP-001',
      } as any)
      vi.mocked(FormVIResolver).prototype.resolve = vi.fn().mockResolvedValue({
        fields: {
          NomineeName: 'Rahul Kumar',
          ApplicationCode: 'EMP-001',
        },
        tables: {},
      })

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-form-vi?pool_id=pool-123')
      const res = await getFormVI(req)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toBe('application/pdf')
      const disposition = res.headers.get('content-disposition') || ''
      expect(disposition).toContain('attachment; filename="Form-VI_Rahul_Kumar_EMP-001.pdf"')
    })

    it('returns inline disposition when inline=true is requested', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'staff-1' } } as any)
      vi.mocked(db.application.findFirst).mockResolvedValue({
        application_id: 'app-1',
        application_code: 'EMP-001',
      } as any)
      vi.mocked(FormVIResolver).prototype.resolve = vi.fn().mockResolvedValue({
        fields: {
          NomineeName: 'Rahul Kumar',
          ApplicationCode: 'EMP-001',
        },
        tables: {},
      })

      const req = new NextRequest('http://localhost:3000/api/employment/documents/download-form-vi?pool_id=pool-123&inline=true')
      const res = await getFormVI(req)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toBe('application/pdf')
      expect(res.headers.get('content-disposition')).toBe('inline')
    })
  })
})

