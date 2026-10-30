import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GeneratedDocumentChecklistAdapter } from '@/core/checklist/services/GeneratedDocumentChecklistAdapter'
import { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { processDomainEventHandler } from '@/core/jobs/handlers/processDomainEvent.job'
import { PrismaDocumentInstanceRepository } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentInstanceRepository'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    $transaction: vi.fn((cb: any) => cb(db)),
    document_instance: {
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    outbox_events: {
      create: vi.fn().mockResolvedValue({ id: 'outbox_123' }),
    },
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
    updateRecord: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/jobs/handlers/processNotificationEvent.job', () => ({
  processNotificationEvent: vi.fn().mockResolvedValue(undefined),
}))

export const mockSyncLifecycle = vi.fn().mockResolvedValue(undefined)

vi.mock('@/infrastructure/di/modules/core.di', () => ({
  generatedDocumentChecklistAdapter: {
    syncDocumentLifecycleToChecklist: (...args: any[]) => mockSyncLifecycle(...args),
  },
}))

describe('DocumentChecklistLifecycleSync (D1, K15)', () => {
  let mockDocRepo: IDocumentInstanceRepository
  let mockChecklistRepo: IChecklistRepository
  let adapter: GeneratedDocumentChecklistAdapter

  beforeEach(() => {
    vi.clearAllMocks()

    mockDocRepo = {
      findById: vi.fn(),
      findDraft: vi.fn(),
      findLatestByTemplateAndApplication: vi.fn(),
      findManyByApplicationId: vi.fn(),
      findManyByTemplateCode: vi.fn(),
      findByFileId: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      addAuditLog: vi.fn(),
      claimForGeneration: vi.fn(),
      rollbackGenerationClaim: vi.fn(),
      claimPdfGeneration: vi.fn(),
      setPdfStatus: vi.fn(),
      recordReview: vi.fn(),
      voidInstance: vi.fn(),
      deleteDraft: vi.fn(),
    }

    mockChecklistRepo = {
      findRulesByModule: vi.fn().mockResolvedValue([]),
      findSubmissions: vi.fn(),
      findSubmission: vi.fn().mockResolvedValue(null),
      upsertSubmission: vi.fn().mockResolvedValue({} as any),
    }

    adapter = new GeneratedDocumentChecklistAdapter(mockDocRepo, mockChecklistRepo)
  })

  it('resets checklist submission to PENDING and clears document_id when an instance is voided', async () => {
    vi.mocked(mockChecklistRepo.findSubmissions).mockImplementation(async (type, id) => {
      if (id === 'prop_123') {
        return [
          {
            checklist_submission_id: 'sub_001',
            chk_id: 'a0000000-0000-0000-0000-000000000001',
            checkable_type: 'acq_land_schedule',
            checkable_id: 'prop_123',
            status: 'SUBMITTED',
            document_id: 'file_pdf_777',
            user_input: {
              documentInstanceId: 'inst_abc_123',
              templateCode: 'FORM_I',
              autoCompleted: true,
            },
          },
        ]
      }
      return []
    })

    await adapter.syncDocumentLifecycleToChecklist({
      instanceId: 'inst_abc_123',
      templateCode: 'FORM_I',
      applicationId: 'prop_123',
      action: 'VOIDED',
      reason: 'Land boundaries revised by surveyor',
    })

    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledTimes(1)
    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: 'a0000000-0000-0000-0000-000000000001',
        checkable_type: 'acq_land_schedule',
        checkable_id: 'prop_123',
        status: 'PENDING',
        document_id: null,
        user_input: expect.objectContaining({
          documentInstanceId: 'inst_abc_123',
          templateCode: 'FORM_I',
          autoCompleted: false,
          action: 'VOIDED',
          voidReason: 'Land boundaries revised by surveyor',
          voidedAt: expect.any(String),
        }),
      })
    )
  })

  it('marks checklist submission as REJECTED with revision comments when revision is requested', async () => {
    vi.mocked(mockChecklistRepo.findSubmissions).mockImplementation(async (type, id) => {
      if (id === 'prop_123') {
        return [
          {
            checklist_submission_id: 'sub_002',
            chk_id: 'a0000000-0000-0000-0000-000000000002',
            checkable_type: 'acq_land_schedule',
            checkable_id: 'prop_123',
            status: 'SUBMITTED',
            document_id: 'file_pdf_888',
            user_input: {
              documentInstanceId: 'inst_rev_456',
              templateCode: 'FORM_I',
            },
          },
        ]
      }
      return []
    })

    await adapter.syncDocumentLifecycleToChecklist({
      instanceId: 'inst_rev_456',
      templateCode: 'FORM_I',
      applicationId: 'prop_123',
      action: 'REVISION_REQUESTED',
      reason: 'Missing magistrate seal on page 2',
    })

    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledTimes(1)
    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: 'a0000000-0000-0000-0000-000000000002',
        checkable_type: 'acq_land_schedule',
        checkable_id: 'prop_123',
        status: 'REJECTED',
        user_input: expect.objectContaining({
          documentInstanceId: 'inst_rev_456',
          revisionRequested: true,
          revisionReason: 'Missing magistrate seal on page 2',
          revisionRequestedAt: expect.any(String),
        }),
      })
    )
  })

  it('resets checklist submission to PENDING and clears document_id when draft is deleted', async () => {
    vi.mocked(mockChecklistRepo.findSubmissions).mockImplementation(async (type, id) => {
      if (id === 'prop_123') {
        return [
          {
            checklist_submission_id: 'sub_003',
            chk_id: 'a0000000-0000-0000-0000-000000000003',
            checkable_type: 'acq_land_schedule',
            checkable_id: 'prop_123',
            status: 'SUBMITTED',
            document_id: 'file_draft_999',
            user_input: {
              documentInstanceId: 'inst_draft_789',
              templateCode: 'FORM_I',
            },
          },
        ]
      }
      return []
    })

    await adapter.syncDocumentLifecycleToChecklist({
      instanceId: 'inst_draft_789',
      templateCode: 'FORM_I',
      applicationId: 'prop_123',
      action: 'DELETED',
    })

    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledTimes(1)
    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: 'a0000000-0000-0000-0000-000000000003',
        status: 'PENDING',
        document_id: null,
      })
    )
  })

  describe('PrismaDocumentInstanceRepository lifecycle methods', () => {
    it('voidInstance updates status to VOIDED, invalidates signatures, and emits outbox event', async () => {
      const repo = new PrismaDocumentInstanceRepository()

      const mockExisting = {
        document_instance_id: 'inst_live_1',
        template_code: 'FORM_I',
        application_id: 'app_1',
        status: 'COMPLETED',
        signature_data_json: [
          { role: 'Surveyor', applied: true, signature_id: 'sig_1' },
        ],
      }
      vi.mocked(db.document_instance.findUnique).mockResolvedValueOnce(mockExisting as any)
      vi.mocked(db.document_instance.update).mockResolvedValueOnce({
        ...mockExisting,
        status: 'VOIDED',
      } as any)

      const res = await repo.voidInstance('inst_live_1', 'Changed area measurement', 'user_101')

      expect(res.status).toBe('VOIDED')
      expect(db.document_instance.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { document_instance_id: 'inst_live_1' },
          data: expect.objectContaining({
            status: 'VOIDED',
            updt_by: 'user_101',
            signature_data_json: expect.arrayContaining([
              expect.objectContaining({
                role: 'Surveyor',
                applied: false,
                void_reason: 'Changed area measurement',
                voided_by: 'user_101',
              }),
            ]),
          }),
        })
      )
      expect(db.outbox_events.create).toHaveBeenCalledWith({
        data: {
          event_name: 'DOCUMENT_VOIDED',
          module: 'DOCUMENT_ENGINE',
          payload: {
            instanceId: 'inst_live_1',
            templateCode: 'FORM_I',
            applicationId: 'app_1',
            action: 'VOIDED',
            reason: 'Changed area measurement',
            actorId: 'user_101',
          },
        },
      })
    })

    it('deleteDraft deletes DRAFT instance and emits DOCUMENT_DELETED outbox event', async () => {
      const repo = new PrismaDocumentInstanceRepository()

      const mockExisting = {
        document_instance_id: 'inst_draft_1',
        template_code: 'FORM_I',
        application_id: 'app_1',
        status: 'DRAFT',
      }
      vi.mocked(db.document_instance.findUnique).mockResolvedValueOnce(mockExisting as any)
      vi.mocked(db.document_instance.delete).mockResolvedValueOnce(mockExisting as any)

      await repo.deleteDraft('inst_draft_1', 'user_101')

      expect(db.document_instance.delete).toHaveBeenCalledWith({
        where: { document_instance_id: 'inst_draft_1' },
      })
      expect(db.outbox_events.create).toHaveBeenCalledWith({
        data: {
          event_name: 'DOCUMENT_DELETED',
          module: 'DOCUMENT_ENGINE',
          payload: {
            instanceId: 'inst_draft_1',
            templateCode: 'FORM_I',
            applicationId: 'app_1',
            action: 'DELETED',
            actorId: 'user_101',
          },
        },
      })
    })
  })

  describe('processDomainEventHandler wiring', () => {
    it('handles DOCUMENT_VOIDED event and syncs lifecycle', async () => {
      const result = await processDomainEventHandler({
        event_name: 'DOCUMENT_VOIDED',
        entity_id: 'inst_test_void',
        user_id: 'user_admin',
        payload: {
          instanceId: 'inst_test_void',
          templateCode: 'FORM_I',
          applicationId: 'prop_999',
          action: 'VOIDED',
          reason: 'Voided by administrative order',
        },
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value!.handled).toBe(true)
      expect(result.value!.action).toBe('DOCUMENT_VOIDED_SYNCED_TO_CHECKLIST')
      expect(mockSyncLifecycle).toHaveBeenCalledWith(
        expect.objectContaining({
          instanceId: 'inst_test_void',
          templateCode: 'FORM_I',
          applicationId: 'prop_999',
          action: 'VOIDED',
          reason: 'Voided by administrative order',
        })
      )
    })

    it('handles DOCUMENT_DELETED event and syncs lifecycle', async () => {
      const result = await processDomainEventHandler({
        event_name: 'DOCUMENT_DELETED',
        entity_id: 'inst_test_del',
        user_id: 'user_admin',
        payload: {
          instanceId: 'inst_test_del',
          templateCode: 'FORM_I',
          applicationId: 'prop_999',
          action: 'DELETED',
        },
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value!.handled).toBe(true)
      expect(result.value!.action).toBe('DOCUMENT_DELETED_SYNCED_TO_CHECKLIST')
      expect(mockSyncLifecycle).toHaveBeenCalledWith(
        expect.objectContaining({
          instanceId: 'inst_test_del',
          templateCode: 'FORM_I',
          applicationId: 'prop_999',
          action: 'DELETED',
        })
      )
    })

    it('handles DOCUMENT_REVISION_REQUESTED event and syncs lifecycle', async () => {
      const result = await processDomainEventHandler({
        event_name: 'DOCUMENT_REVISION_REQUESTED',
        entity_id: 'inst_test_rev',
        user_id: 'user_admin',
        payload: {
          instanceId: 'inst_test_rev',
          templateCode: 'FORM_I',
          applicationId: 'prop_999',
          action: 'REVISION_REQUESTED',
          reason: 'Correction needed in survey number',
        },
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value!.handled).toBe(true)
      expect(result.value!.action).toBe('DOCUMENT_REVISION_REQUESTED_SYNCED_TO_CHECKLIST')
      expect(mockSyncLifecycle).toHaveBeenCalledWith(
        expect.objectContaining({
          instanceId: 'inst_test_rev',
          templateCode: 'FORM_I',
          applicationId: 'prop_999',
          action: 'REVISION_REQUESTED',
          reason: 'Correction needed in survey number',
        })
      )
    })
  })
})

