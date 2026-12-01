import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PrismaDocumentInstanceRepository } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentInstanceRepository'
import { db } from '@/lib/db'
import { Prisma } from '@/lib/generated/prisma/client'
import { GenerationLeaseLostError } from '@/modules/document-engine/domain/GenerationLease'
import { EventBus } from '@/core/notifications/EventBus'

const { rawQuery, transactionRawQuery, transaction } = vi.hoisted(() => ({
  rawQuery: vi.fn(),
  transactionRawQuery: vi.fn(),
  transaction: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: rawQuery,
    $transaction: transaction,
    document_instance: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}))
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn() },
}))

describe('PrismaDocumentInstanceRepository', () => {
  let repository: PrismaDocumentInstanceRepository

  beforeEach(() => {
    vi.clearAllMocks()
    transaction.mockImplementation((callback: (tx: { $queryRaw: typeof transactionRawQuery }) => Promise<unknown>) =>
      callback({ $queryRaw: transactionRawQuery })
    )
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

  describe('findByFileId', () => {
    it('matches generated document file IDs without treating entity IDs as files', async () => {
      vi.mocked(db.document_instance.findFirst).mockResolvedValueOnce(null)

      await repository.findByFileId('file-1')

      expect(db.document_instance.findFirst).toHaveBeenCalledWith({
        where: {
          OR: [
            { generated_docx_id: 'file-1' },
            { generated_pdf_id: 'file-1' },
            { generated_docx_path: 'file-1' },
            { pdf_file_id: 'file-1' },
          ],
        },
      })
    })
  })

  describe('findStatusById', () => {
    it('selects only the fields needed for workspace status polling', async () => {
      vi.mocked(db.document_instance.findUnique).mockResolvedValueOnce({
        document_instance_id: 'inst-1',
        template_code: 'FORM_XVI',
        status: 'GENERATING',
        generated_docx_path: null,
        pdf_file_id: null,
        pdf_status: 'PENDING',
        signature_data_json: [],
        form_submitted_at: null,
      } as any)

      await repository.findStatusById('inst-1', 'app-1')

      expect(db.document_instance.findUnique).toHaveBeenCalledWith({
        where: {
          document_instance_id: 'inst-1',
          application_id: 'app-1',
        },
        select: {
          document_instance_id: true,
          template_code: true,
          status: true,
          generated_docx_path: true,
          pdf_file_id: true,
          pdf_status: true,
          signature_data_json: true,
          form_submitted_at: true,
        },
      })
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

    describe('claimQueuedForGeneration', () => {
      it('atomically changes only queued instances to generating', async () => {
        vi.mocked(db.document_instance.updateMany).mockResolvedValueOnce({ count: 1 } as any)

        await expect(repository.claimQueuedForGeneration('inst-1')).resolves.toBe(true)
        expect(db.document_instance.updateMany).toHaveBeenCalledWith({
          where: {
            document_instance_id: 'inst-1',
            status: 'QUEUED',
          },
          data: { status: 'GENERATING' },
        })
      })

      it('reports an unclaimed instance when another worker already changed its status', async () => {
        vi.mocked(db.document_instance.updateMany).mockResolvedValueOnce({ count: 0 } as any)

        await expect(repository.claimQueuedForGeneration('inst-1')).resolves.toBe(false)
      })
    })
  })

  describe('generation leases', () => {
    it('atomically claims queued work with a fresh token and an expiry', async () => {
      rawQuery.mockResolvedValueOnce([{ generation_lease_token: 'fresh-lease-token' }])

      await expect(repository.claimGenerationLease('inst-1')).resolves.toEqual({
        status: 'CLAIMED',
        token: 'fresh-lease-token',
      })

      const query = rawQuery.mock.calls[0][0] as { sql: string; values: unknown[] }
      expect(query.sql).toContain('status =')
      expect(query.values).toContain('QUEUED')
      expect(query.values).toContain('GENERATING')
      expect(query.sql).toContain('generation_lease_expires_at <= clock_timestamp()')
      expect(query.values).toContain('inst-1')
      expect(query.values.some((value) => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value))).toBe(true)
    })

    it('allows an expired GENERATING row to be reclaimed and reports live ownership as busy', async () => {
      rawQuery
        .mockResolvedValueOnce([{ generation_lease_token: 'recovery-token' }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ active: true }])

      await expect(repository.claimGenerationLease('expired-instance')).resolves.toEqual({
        status: 'CLAIMED',
        token: 'recovery-token',
      })
      await expect(repository.claimGenerationLease('live-instance')).resolves.toEqual({ status: 'BUSY' })

      const expiredClaim = rawQuery.mock.calls[0][0] as { sql: string }
      expect(expiredClaim.sql).toContain('status =')
      expect(expiredClaim.sql).toContain('generation_lease_expires_at <= clock_timestamp()')
    })

    it('renews only a matching unexpired lease and returns false after ownership is lost', async () => {
      rawQuery
        .mockResolvedValueOnce([{ document_instance_id: 'inst-1' }])
        .mockResolvedValueOnce([])

      await expect(repository.renewGenerationLease('inst-1', 'owner-token')).resolves.toBe(true)
      await expect(repository.renewGenerationLease('inst-1', 'stale-token')).resolves.toBe(false)

      const renewal = rawQuery.mock.calls[0][0] as { sql: string; values: unknown[] }
      expect(renewal.sql).toContain('generation_lease_token =')
      expect(renewal.sql).toContain('generation_lease_expires_at > clock_timestamp()')
      expect(renewal.values).toContain('owner-token')
    })

    it('fences worker state updates by instance, token, and expiry', async () => {
      rawQuery.mockResolvedValueOnce([{ document_instance_id: 'inst-1', status: 'GENERATING' }])

      await repository.update('inst-1', { resolver_version: 'v1' }, 'owner-token')

      const update = rawQuery.mock.calls[0][0] as { sql: string; values: unknown[] }
      expect(update.sql).toContain('WHERE document_instance_id =')
      expect(update.sql).toContain('generation_lease_token =')
      expect(update.sql).toContain('generation_lease_expires_at > clock_timestamp()')
      expect(update.values).toContain('owner-token')
      expect(update.values).toContain('v1')
      expect(db.document_instance.update).not.toHaveBeenCalled()
    })

    it('rejects a stale worker update when the token no longer owns the row', async () => {
      rawQuery.mockResolvedValueOnce([])

      await expect(repository.update('inst-1', { resolver_version: 'stale' }, 'stale-token'))
        .rejects.toBeInstanceOf(GenerationLeaseLostError)
    })

    it('commits status, completion events, and lease clearing only while the token is valid', async () => {
      transactionRawQuery
        .mockResolvedValueOnce([{ document_instance_id: 'inst-1' }])
        .mockResolvedValueOnce([{ document_instance_id: 'inst-1' }])

      await repository.completeGenerationLease('inst-1', 'owner-token', 'COMPLETED', [{
        event_name: 'DOCUMENT_GENERATED',
        module: 'DOCUMENT_ENGINE',
        entity_id: 'inst-1',
      }])

      expect(transaction).toHaveBeenCalledOnce()
      expect(transactionRawQuery).toHaveBeenCalledTimes(2)
      const ownershipCheck = transactionRawQuery.mock.calls[0][0] as { sql: string; values: unknown[] }
      const completion = transactionRawQuery.mock.calls[1][0] as { sql: string; values: unknown[] }
      expect(ownershipCheck.sql).toContain('FOR UPDATE')
      expect(ownershipCheck.values).toContain('owner-token')
      expect(completion.sql).toContain('generation_lease_token = NULL')
      expect(completion.sql).toContain('generation_lease_expires_at = NULL')
      expect(completion.values).toContain('owner-token')
      expect(completion.values).toContain('COMPLETED')
    })

    it('does not publish completion events when the token has lost ownership', async () => {
      transactionRawQuery.mockResolvedValueOnce([])

      await expect(repository.completeGenerationLease('inst-1', 'stale-token', 'COMPLETED', [{
        event_name: 'DOCUMENT_GENERATED',
        module: 'DOCUMENT_ENGINE',
      }])).rejects.toBeInstanceOf(GenerationLeaseLostError)

      expect(EventBus.publish).not.toHaveBeenCalled()
      expect(transactionRawQuery).toHaveBeenCalledOnce()
    })

    it('marks failure and clears only the matching active lease', async () => {
      rawQuery.mockResolvedValueOnce([{ document_instance_id: 'inst-1' }])

      await repository.failGenerationLease('inst-1', 'owner-token')

      const failure = rawQuery.mock.calls[0][0] as { sql: string; values: unknown[] }
      expect(failure.sql).toContain('status =')
      expect(failure.sql).toContain('generation_lease_token = NULL')
      expect(failure.values).toContain('owner-token')
      expect(failure.values).toContain('FAILED')
      expect(failure.sql).toContain('generation_lease_expires_at > clock_timestamp()')
    })
  })
})
