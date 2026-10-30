import { describe, it, expect, vi, beforeEach } from 'vitest'
import { UpdateChecklistSubmissionUseCase } from '@/core/checklist/usecases/UpdateChecklistSubmissionUseCase'
import { GeneratedDocumentChecklistAdapter } from '@/core/checklist/services/GeneratedDocumentChecklistAdapter'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import { DocumentFingerprintService } from '@/modules/document-engine/domain/services/DocumentFingerprintService'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { Ok, Fail } from '@/core'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/workflow/services/SealDossierUseCase', () => ({
  sealDossierUseCase: {
    assertMutationAllowed: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: true }),
  },
}))

vi.mock('@/core/document-requirement/DocumentSignatureRequirementResolver', () => ({
  documentSignatureRequirementResolver: {
    resolve: vi.fn().mockResolvedValue({
      allCurrentStageSatisfied: true,
      hasSignatureRules: false,
      completedCount: 0,
      totalRequired: 0,
      fullyCompleted: true,
    }),
  },
}))

describe('Evidentiary Gates & Dossier Seals (D6, D8, K17, K18)', () => {
  const canonicalRuleUuid = 'a0000000-0000-0000-0000-000000000001'
  const mockRules = [
    {
      id: canonicalRuleUuid,
      chk_id: canonicalRuleUuid,
      chk_code: 'FILE_UPLOAD_RULE',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      title: 'Land Title Document',
      requirement_type: 'DOCUMENT',
      is_mandatory: true,
    },
  ]

  describe('UpdateChecklistSubmissionUseCase — Virus Scan Validation Gate (K17)', () => {
    let mockRepo: IChecklistRepository
    let mockRegistry: ChecklistContextRegistry
    let useCase: UpdateChecklistSubmissionUseCase

    beforeEach(() => {
      vi.clearAllMocks()
      mockRepo = {
        findRulesByModule: vi.fn().mockResolvedValue(mockRules),
        findSubmissions: vi.fn().mockResolvedValue([]),
        findSubmission: vi.fn().mockResolvedValue(null),
        upsertSubmission: vi.fn().mockImplementation(async (data: any) => ({
          checklist_submission_id: 'sub_001',
          ...data,
        })),
        findFileRecord: vi.fn(),
      }
      mockRegistry = new ChecklistContextRegistry()
      const mockGetStatusUseCase = {
        execute: vi.fn().mockResolvedValue({ isSuccess: false }),
      }
      useCase = new UpdateChecklistSubmissionUseCase(mockRepo, mockRegistry, mockGetStatusUseCase as any)
    })

    it('rejects file upload submission with error key when virus_scan_status is "infected"', async () => {
      vi.mocked(mockRepo.findFileRecord!).mockResolvedValueOnce({
        file_id: 'infected-file-123',
        virus_scan_status: 'infected',
      })

      const res = await useCase.execute({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        chk_id: canonicalRuleUuid,
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'prop_001',
        documentId: 'infected-file-123',
        userId: 'user_1',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toBe('validation.virus_scan_pending_or_infected')
      expect(mockRepo.upsertSubmission).not.toHaveBeenCalled()
    })

    it('rejects file upload submission with error key when virus_scan_status is "pending"', async () => {
      vi.mocked(mockRepo.findFileRecord!).mockResolvedValueOnce({
        file_id: 'pending-file-456',
        virus_scan_status: 'pending',
      })

      const res = await useCase.execute({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        chk_id: canonicalRuleUuid,
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'prop_001',
        documentId: 'pending-file-456',
        userId: 'user_1',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toBe('validation.virus_scan_pending_or_infected')
      expect(mockRepo.upsertSubmission).not.toHaveBeenCalled()
    })

    it('accepts file upload submission when virus_scan_status is "clean"', async () => {
      vi.mocked(mockRepo.findFileRecord!).mockResolvedValueOnce({
        file_id: 'clean-file-789',
        virus_scan_status: 'clean',
      })

      const res = await useCase.execute({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        chk_id: canonicalRuleUuid,
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'prop_001',
        documentId: 'clean-file-789',
        userId: 'user_1',
      })

      expect(res.isSuccess).toBe(true)
      expect(mockRepo.upsertSubmission).toHaveBeenCalledTimes(1)
    })
  })

  describe('GeneratedDocumentChecklistAdapter — SHA-256 Tamper Fingerprinting (D6, D8)', () => {
    let mockDocRepo: IDocumentInstanceRepository
    let mockChecklistRepo: IChecklistRepository
    let mockSealService: any
    let adapter: GeneratedDocumentChecklistAdapter

    const docRule = {
      id: canonicalRuleUuid,
      chk_id: canonicalRuleUuid,
      chk_code: 'DOC_FORM_I',
      input_schema: {
        template_code: 'FORM_I',
        completion_steps: ['GENERATE'],
        auto_complete_on_final: true,
      },
    }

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
        findSubmissions: vi.fn().mockResolvedValue([]),
        findSubmission: vi.fn().mockResolvedValue(null),
        upsertSubmission: vi.fn().mockResolvedValue({} as any),
      }

      mockSealService = {
        assertMutationAllowed: vi.fn().mockResolvedValue(Ok(true)),
      }

      adapter = new GeneratedDocumentChecklistAdapter(mockDocRepo, mockChecklistRepo, mockSealService)
    })

    it('refuses to complete checklist item if pdf_fingerprint is missing on document instance', async () => {
      vi.mocked(mockDocRepo.findLatestByTemplateAndApplication).mockResolvedValueOnce({
        document_instance_id: 'inst_1',
        template_code: 'FORM_I',
        application_id: 'prop_001',
        status: 'COMPLETED',
        generated_docx_path: '/path/doc.docx',
        pdf_file_id: 'pdf_01',
        pdf_status: 'COMPLETED',
        pdf_fingerprint: null, // MISSING FINGERPRINT
      } as any)

      const result = await adapter.resolveStatus(
        docRule,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop_001',
        null
      )

      expect(result.status).toBe('in_progress')
      expect(result.generatedDocInfo.status).toBe('DRAFT')
      expect(result.newlySubmitted).toBe(false)
      const genStep = result.generatedDocInfo.stepDetails?.find((s) => s.type === 'GENERATE')
      expect(genStep?.label).toBe('Document Verification (Fingerprint Mismatch)')
      expect(mockChecklistRepo.upsertSubmission).not.toHaveBeenCalled()
    })

    it('refuses to complete checklist item if SHA-256 fingerprint has drifted or does not match', async () => {
      const instance = {
        document_instance_id: 'inst_1',
        template_code: 'FORM_I',
        application_id: 'prop_001',
        status: 'COMPLETED',
        generated_docx_path: '/path/doc.docx',
        pdf_file_id: 'pdf_01',
        pdf_status: 'COMPLETED',
        pdf_fingerprint: 'forged_or_stale_fingerprint_hash',
        document_template: {
          template_code: 'FORM_I',
          storage_path: 's3://tpl',
          template_id: 'tpl_1',
          updt_ts: new Date('2026-01-01'),
        },
        form_data: { claimantName: 'Tampered Value' },
        signature_data_json: [],
        review_data_json: [],
      }

      vi.mocked(mockDocRepo.findLatestByTemplateAndApplication).mockResolvedValueOnce(instance as any)

      const result = await adapter.resolveStatus(
        docRule,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop_001',
        null
      )

      expect(result.status).toBe('in_progress')
      expect(result.generatedDocInfo.status).toBe('DRAFT')
      expect(result.newlySubmitted).toBe(false)
      const genStep = result.generatedDocInfo.stepDetails?.find((s) => s.type === 'GENERATE')
      expect(genStep?.label).toBe('Document Verification (Fingerprint Mismatch)')
      expect(mockChecklistRepo.upsertSubmission).not.toHaveBeenCalled()
    })

    it('marks checklist complete and auto-submits when SHA-256 fingerprint matches cryptographic calculation', async () => {
      const template = {
        template_code: 'FORM_I',
        storage_path: 's3://tpl',
        template_id: 'tpl_1',
        updt_ts: new Date('2026-01-01'),
      }
      const formData = { claimantName: 'Valid Claimant' }
      const signatures: any[] = []
      const reviews: any[] = []
      const resolverFields = { mouza: 'Topa' }

      const tplHash = DocumentFingerprintService.computeTemplateVersionHash(template)
      const payloadHash = DocumentFingerprintService.computeResolverPayloadHash({ fields: resolverFields })
      const legitimateFingerprint = DocumentFingerprintService.computeFingerprint({
        templateCode: 'FORM_I',
        templateVerHash: tplHash,
        formData,
        signatureData: signatures,
        reviewData: reviews,
        status: 'COMPLETED',
        resolverPayloadHash: payloadHash,
      })

      const instance = {
        document_instance_id: 'inst_valid_1',
        template_code: 'FORM_I',
        application_id: 'prop_001',
        status: 'COMPLETED',
        generated_docx_path: '/path/doc.docx',
        pdf_file_id: 'pdf_01',
        pdf_status: 'COMPLETED',
        pdf_fingerprint: legitimateFingerprint,
        document_template: template,
        form_data: formData,
        signature_data_json: signatures,
        review_data_json: reviews,
        resolver_fields_json: resolverFields,
      }

      vi.mocked(mockDocRepo.findLatestByTemplateAndApplication).mockResolvedValueOnce(instance as any)

      const result = await adapter.resolveStatus(
        docRule,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop_001',
        null
      )

      expect(result.status).toBe('complete')
      expect(result.generatedDocInfo.status).toBe('COMPLETED')
      expect(result.newlySubmitted).toBe(true)
      expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledTimes(1)
    })
  })

  describe('GeneratedDocumentChecklistAdapter — Dossier Seal Coordination Gate (K18, DEC-9/CR4)', () => {
    let mockDocRepo: IDocumentInstanceRepository
    let mockChecklistRepo: IChecklistRepository
    let mockSealService: any
    let adapter: GeneratedDocumentChecklistAdapter

    const docRule = {
      id: canonicalRuleUuid,
      chk_id: canonicalRuleUuid,
      chk_code: 'DOC_FORM_I',
      input_schema: {
        template_code: 'FORM_I',
        completion_steps: ['GENERATE'],
        auto_complete_on_final: true,
      },
    }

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
        findSubmissions: vi.fn().mockResolvedValue([]),
        findSubmission: vi.fn().mockResolvedValue(null),
        upsertSubmission: vi.fn().mockResolvedValue({} as any),
      }

      mockSealService = {
        assertMutationAllowed: vi.fn(),
      }

      adapter = new GeneratedDocumentChecklistAdapter(mockDocRepo, mockChecklistRepo, mockSealService)
    })

    it('refuses to auto-complete checklist submission when dossier is in sealed state', async () => {
      const template = {
        template_code: 'FORM_I',
        storage_path: 's3://tpl',
        template_id: 'tpl_1',
        updt_ts: new Date('2026-01-01'),
      }
      const tplHash = DocumentFingerprintService.computeTemplateVersionHash(template)
      const payloadHash = DocumentFingerprintService.computeResolverPayloadHash({})
      const fingerprint = DocumentFingerprintService.computeFingerprint({
        templateCode: 'FORM_I',
        templateVerHash: tplHash,
        formData: {},
        signatureData: [],
        reviewData: [],
        status: 'COMPLETED',
        resolverPayloadHash: payloadHash,
      })

      const instance = {
        document_instance_id: 'inst_sealed_1',
        template_code: 'FORM_I',
        application_id: 'prop_sealed_001',
        status: 'COMPLETED',
        generated_docx_path: '/path/doc.docx',
        pdf_file_id: 'pdf_01',
        pdf_status: 'COMPLETED',
        pdf_fingerprint: fingerprint,
        document_template: template,
        form_data: {},
        signature_data_json: [],
        review_data_json: [],
      }

      vi.mocked(mockDocRepo.findLatestByTemplateAndApplication).mockResolvedValueOnce(instance as any)
      vi.mocked(mockSealService.assertMutationAllowed).mockResolvedValueOnce(
        Fail('DOSSIER_SEALED: mutations are frozen under apex seal')
      )

      const result = await adapter.resolveStatus(
        docRule,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        'prop_sealed_001',
        null
      )

      expect(mockSealService.assertMutationAllowed).toHaveBeenCalledWith({
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'prop_sealed_001',
        mutation: 'checklist_submission',
      })
      // Auto-complete must not mutate repository
      expect(mockChecklistRepo.upsertSubmission).not.toHaveBeenCalled()
      expect(result.newlySubmitted).toBe(false)
    })
  })
})
