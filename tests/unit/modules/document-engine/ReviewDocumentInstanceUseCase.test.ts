import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ReviewDocumentInstanceUseCase } from '@/modules/document-engine/application/use-cases/ReviewDocumentInstanceUseCase'
import { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { Audit } from '@/core/audit/services/AuditService'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('ReviewDocumentInstanceUseCase — Review Ceremony Linkage (D7)', () => {
  let mockInstanceRepo: IDocumentInstanceRepository
  let mockChecklistRepo: IChecklistRepository
  let useCase: ReviewDocumentInstanceUseCase

  beforeEach(() => {
    vi.clearAllMocks()

    mockInstanceRepo = {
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
      recordReview: vi.fn().mockImplementation(async (instanceId, reviewEntry, outboxEvent) => ({
        reviews: [reviewEntry],
      })),
      voidInstance: vi.fn(),
      deleteDraft: vi.fn(),
    }

    mockChecklistRepo = {
      findRulesByModule: vi.fn().mockResolvedValue([]),
      findSubmissions: vi.fn().mockResolvedValue([]),
      findSubmission: vi.fn().mockResolvedValue(null),
      upsertSubmission: vi.fn().mockImplementation(async (data: any) => ({
        checklist_submission_id: 'sub_001',
        ...data,
      })),
    }

    useCase = new ReviewDocumentInstanceUseCase(mockInstanceRepo, mockChecklistRepo)
  })

  it('records review approval and emits DOCUMENT_REVIEWED outbox event', async () => {
    vi.mocked(mockInstanceRepo.findById).mockResolvedValueOnce({
      document_instance_id: 'inst_01',
      template_code: 'FORM_I',
      application_id: 'prop_001',
      status: 'IN_REVIEW',
    } as any)

    const res = await useCase.execute({
      instanceId: 'inst_01',
      decision: 'APPROVED',
      comment: 'All clauses meet statutory requirements',
      reviewer: {
        id: 'user_evaluator_1',
        name: 'John Evaluator',
        email: 'john@ccl.in',
      },
    })

    expect(res.isSuccess).toBe(true)
    expect(res.value?.decision).toBe('APPROVED')
    expect(mockInstanceRepo.recordReview).toHaveBeenCalledWith(
      'inst_01',
      expect.objectContaining({
        decision: 'APPROVED',
        comment: 'All clauses meet statutory requirements',
        reviewerId: 'user_evaluator_1',
        reviewerName: 'John Evaluator',
      }),
      expect.objectContaining({
        event_name: 'DOCUMENT_REVIEWED',
        module: MODULE_CODES.DOCUMENT_ENGINE,
        payload: expect.objectContaining({
          instanceId: 'inst_01',
          decision: 'APPROVED',
          reviewerId: 'user_evaluator_1',
        }),
      })
    )
    expect(mockChecklistRepo.upsertSubmission).not.toHaveBeenCalled()
  })

  it('synchronizes review rejection to linked checklist submission as REJECTED', async () => {
    vi.mocked(mockInstanceRepo.findById).mockResolvedValueOnce({
      document_instance_id: 'inst_02',
      template_code: 'FORM_I',
      application_id: 'prop_002',
      status: 'IN_REVIEW',
    } as any)

    const existingSub = {
      checklist_submission_id: 'sub_123',
      chk_id: 'chk_rule_001',
      checkable_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      checkable_id: 'prop_002',
      document_id: 'inst_02',
      status: 'SUBMITTED',
      user_input: {
        initialField: 'test',
        documentInstanceId: 'inst_02',
      },
    }

    vi.mocked(mockChecklistRepo.findSubmissions).mockImplementation(async (cType, entityId) => {
      if (cType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE && entityId === 'prop_002') {
        return [existingSub]
      }
      return []
    })

    const res = await useCase.execute({
      instanceId: 'inst_02',
      decision: 'REVISION_REQUESTED',
      comment: 'Khasra boundary mismatch on Plot 42',
      reviewer: {
        id: 'reviewer_lead_9',
        name: 'Sarah Inspector',
      },
    })

    expect(res.isSuccess).toBe(true)
    expect(mockInstanceRepo.recordReview).toHaveBeenCalledWith(
      'inst_02',
      expect.objectContaining({
        decision: 'REVISION_REQUESTED',
        comment: 'Khasra boundary mismatch on Plot 42',
      }),
      expect.objectContaining({
        event_name: 'DOCUMENT_REVISION_REQUESTED',
      })
    )

    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: 'chk_rule_001',
        checkable_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkable_id: 'prop_002',
        status: 'REJECTED',
        document_id: 'inst_02',
      })
    )
  })

  it('preserves rejection reason, reviewer id, and timestamp in submission metadata', async () => {
    vi.mocked(mockInstanceRepo.findById).mockResolvedValueOnce({
      document_instance_id: 'inst_03',
      template_code: 'CLAIM_FORM_XXII',
      application_id: 'claim_999',
      status: 'IN_REVIEW',
    } as any)

    const existingSub = {
      checklist_submission_id: 'sub_claim_1',
      chk_id: 'chk_rule_claim_01',
      checkable_type: CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
      checkable_id: 'claim_999',
      document_id: 'inst_03',
      status: 'SUBMITTED',
      user_input: {
        existingDraftNote: 'Awaiting signature verification',
      },
    }

    vi.mocked(mockChecklistRepo.findSubmissions).mockImplementation(async (cType, entityId) => {
      if (cType === CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM && entityId === 'claim_999') {
        return [existingSub]
      }
      return []
    })

    const res = await useCase.execute({
      instanceId: 'inst_03',
      decision: 'REVISION_REQUESTED',
      comment: 'Missing Legal Heir affidavit endorsement',
      reviewer: {
        id: 'legal_officer_4',
        name: 'Advocate Verma',
      },
    })

    expect(res.isSuccess).toBe(true)
    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: 'chk_rule_claim_01',
        status: 'REJECTED',
        user_input: expect.objectContaining({
          existingDraftNote: 'Awaiting signature verification',
          rejection_reason: 'Missing Legal Heir affidavit endorsement',
          rejected_by: 'legal_officer_4',
          rejected_at: expect.any(String),
        }),
        entry_by: 'legal_officer_4',
      })
    )
  })
})

