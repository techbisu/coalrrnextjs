import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PrismaDocumentInstanceRepository } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentInstanceRepository'
import { db } from '@/lib/db'
import { Prisma } from '@/lib/generated/prisma/client'

vi.mock('@/lib/db', () => ({
  db: {
    document_instance: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}))

describe('PrismaDocumentInstanceRepository', () => {
  let repository: PrismaDocumentInstanceRepository

  beforeEach(() => {
    vi.clearAllMocks()
    repository = new PrismaDocumentInstanceRepository()
  })

  describe('findDraft', () => {
    it('uses OR query for null and empty string when contextId is not provided', async () => {
      vi.mocked(db.document_instance.findFirst).mockResolvedValueOnce({
        document_instance_id: 'inst-1',
        template_code: 'FORM_XVI',
        application_id: 'app-1',
        status: 'DRAFT',
      } as any)

      const result = await repository.findDraft('FORM_XVI', 'app-1')

      expect(db.document_instance.findFirst).toHaveBeenCalledWith({
        where: {
          template_code: 'FORM_XVI',
          application_id: 'app-1',
          status: { in: ['DRAFT', 'QUEUED'] },
          OR: [{ context_id: null }, { context_id: '' }],
        },
        orderBy: { updt_ts: 'desc' },
      })
      expect(result?.document_instance_id).toBe('inst-1')
    })

    it('matches exact contextId when trimmed contextId is provided', async () => {
      vi.mocked(db.document_instance.findFirst).mockResolvedValueOnce(null)

      await repository.findDraft('FORM_XVI', 'app-1', '  ctx-999  ')

      expect(db.document_instance.findFirst).toHaveBeenCalledWith({
        where: {
          template_code: 'FORM_XVI',
          application_id: 'app-1',
          status: { in: ['DRAFT', 'QUEUED'] },
          context_id: 'ctx-999',
        },
        orderBy: { updt_ts: 'desc' },
      })
    })
  })

  describe('findLatestByTemplateAndApplication', () => {
    it('retrieves instance regardless of status and includes template', async () => {
      vi.mocked(db.document_instance.findFirst).mockResolvedValueOnce({
        document_instance_id: 'inst-completed',
        template_code: 'FORM_XVI',
        application_id: 'app-1',
        status: 'COMPLETED',
      } as any)

      const result = await repository.findLatestByTemplateAndApplication('FORM_XVI', 'app-1')

      expect(db.document_instance.findFirst).toHaveBeenCalledWith({
        where: {
          template_code: 'FORM_XVI',
          application_id: 'app-1',
          OR: [{ context_id: null }, { context_id: '' }],
        },
        include: { document_template: true },
        orderBy: { entry_ts: 'desc' },
      })
      expect(result?.status).toBe('COMPLETED')
    })
  })

  describe('create', () => {
    it('creates document_instance normally on new records', async () => {
      vi.mocked(db.document_instance.create).mockResolvedValueOnce({
        document_instance_id: 'new-inst',
        template_code: 'FORM_XVI',
        application_id: 'app-1',
        status: 'DRAFT',
      } as any)

      const result = await repository.create({
        template_code: 'FORM_XVI',
        application_id: 'app-1',
      })

      expect(result.document_instance_id).toBeDefined()
      expect(db.document_instance.create).toHaveBeenCalled()
    })

    it('recovers gracefully from P2002 unique constraint collision by returning existing instance', async () => {
      const p2002Error = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the constraint: `uq_doc_instance_context`',
        {
          code: 'P2002',
          clientVersion: '7.10.0',
        }
      )

      vi.mocked(db.document_instance.create).mockRejectedValueOnce(p2002Error)

      const existingInstance = {
        document_instance_id: 'existing-inst',
        template_code: 'FORM_XVI',
        application_id: 'app-1',
        status: 'COMPLETED',
      } as any

      vi.mocked(db.document_instance.findFirst).mockResolvedValueOnce(existingInstance)

      const result = await repository.create({
        template_code: 'FORM_XVI',
        application_id: 'app-1',
      })

      expect(result.document_instance_id).toBe('existing-inst')
      expect(result.status).toBe('COMPLETED')
    })
  })
})
