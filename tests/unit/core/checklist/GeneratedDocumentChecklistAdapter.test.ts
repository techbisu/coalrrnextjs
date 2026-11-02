import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GeneratedDocumentChecklistAdapter } from '@/core/checklist/services/GeneratedDocumentChecklistAdapter'
import { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { DocumentFingerprintService } from '@/modules/document-engine/domain/services/DocumentFingerprintService'
import { documentSignatureRequirementResolver } from '@/core/document-requirement/DocumentSignatureRequirementResolver'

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

describe('GeneratedDocumentChecklistAdapter — PDF Pipeline Completion Gate (D5, K15)', () => {
  let mockDocRepo: IDocumentInstanceRepository
  let mockChecklistRepo: IChecklistRepository
  let adapter: GeneratedDocumentChecklistAdapter

  const sampleRule = {
    id: 'chk_rule_doc_01',
    chk_id: 'chk_rule_doc_01',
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

    adapter = new GeneratedDocumentChecklistAdapter(mockDocRepo, mockChecklistRepo)
  })

  it('results in GENERATE step IN_PROGRESS and overall status in_progress when docx exists but pdf_file_id is missing', async () => {
    vi.mocked(mockDocRepo.findLatestByTemplateAndApplication).mockResolvedValueOnce({
      document_instance_id: 'inst_01',
      template_code: 'FORM_I',
      application_id: 'app_123',
      generated_docx_path: '/storage/docs/form_i.docx',
      pdf_file_id: null,
      pdf_status: 'PENDING',
      status: 'DRAFT',
    } as any)

    const result = await adapter.resolveStatus(
      sampleRule,
      'form_i_claim',
      'app_123',
      null,
      [],
      'Drafting'
    )

    expect(result.status).toBe('in_progress')
    expect(result.generatedDocInfo.status).toBe('DRAFT')
    const generateStep = result.generatedDocInfo.stepDetails?.find(s => s.type === 'GENERATE')
    expect(generateStep?.status).toBe('IN_PROGRESS')
    expect(result.newlySubmitted).toBe(false)
    expect(mockChecklistRepo.upsertSubmission).not.toHaveBeenCalled()
  })

  it('results in GENERATE step IN_PROGRESS when docx exists and pdf_status is GENERATING', async () => {
    vi.mocked(mockDocRepo.findLatestByTemplateAndApplication).mockResolvedValueOnce({
      document_instance_id: 'inst_02',
      template_code: 'FORM_I',
      application_id: 'app_123',
      generated_docx_path: '/storage/docs/form_i.docx',
      pdf_file_id: 'temp_pdf_id',
      pdf_status: 'GENERATING',
      status: 'DRAFT',
    } as any)

    const result = await adapter.resolveStatus(
      sampleRule,
      'form_i_claim',
      'app_123',
      null,
      [],
      'Drafting'
    )

    expect(result.status).toBe('in_progress')
    expect(result.generatedDocInfo.status).toBe('DRAFT')
    const generateStep = result.generatedDocInfo.stepDetails?.find(s => s.type === 'GENERATE')
    expect(generateStep?.status).toBe('IN_PROGRESS')
    expect(mockChecklistRepo.upsertSubmission).not.toHaveBeenCalled()
  })

  it('results in GENERATE step PENDING with status in_progress when docx exists but pdf_status is FAILED', async () => {
    vi.mocked(mockDocRepo.findLatestByTemplateAndApplication).mockResolvedValueOnce({
      document_instance_id: 'inst_02_fail',
      template_code: 'FORM_I',
      application_id: 'app_123',
      generated_docx_path: '/storage/docs/form_i.docx',
      pdf_file_id: null,
      pdf_status: 'FAILED',
      status: 'DRAFT',
    } as any)

    const result = await adapter.resolveStatus(
      sampleRule,
      'form_i_claim',
      'app_123',
      null,
      [],
      'Drafting'
    )

    expect(result.status).toBe('in_progress')
    expect(result.generatedDocInfo.status).toBe('DRAFT')
    const generateStep = result.generatedDocInfo.stepDetails?.find(s => s.type === 'GENERATE')
    expect(generateStep?.status).toBe('PENDING')
    expect(mockChecklistRepo.upsertSubmission).not.toHaveBeenCalled()
  })

  it('completes GENERATE step and auto-submits checklist when docx exists, pdf_status is COMPLETED, and pdf_file_id is valid', async () => {
    const inst03 = {
      document_instance_id: 'inst_03',
      template_code: 'FORM_I',
      application_id: 'app_123',
      generated_docx_path: '/storage/docs/form_i.docx',
      pdf_file_id: 'pdf_file_uuid_999',
      pdf_status: 'COMPLETED',
      status: 'COMPLETED',
      pdf_fingerprint: '',
    }
    inst03.pdf_fingerprint = DocumentFingerprintService.computeFingerprint({
      templateCode: 'FORM_I',
      templateVerHash: '',
      formData: undefined,
      signatureData: undefined,
      reviewData: undefined,
      status: 'COMPLETED',
      resolverPayloadHash: DocumentFingerprintService.computeResolverPayloadHash({}),
    })

    vi.mocked(mockDocRepo.findLatestByTemplateAndApplication).mockResolvedValueOnce(inst03 as any)

    const result = await adapter.resolveStatus(
      sampleRule,
      'form_i_claim',
      'app_123',
      null,
      [],
      'Drafting'
    )

    expect(result.status).toBe('complete')
    expect(result.generatedDocInfo.status).toBe('COMPLETED')
    const generateStep = result.generatedDocInfo.stepDetails?.find(s => s.type === 'GENERATE')
    expect(generateStep?.status).toBe('COMPLETED')
    expect(result.newlySubmitted).toBe(true)
    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledTimes(1)
    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: 'chk_rule_doc_01',
        checkable_type: 'form_i_claim',
        checkable_id: 'app_123',
        status: 'SUBMITTED',
        document_id: 'pdf_file_uuid_999',
      })
    )
  })

  it('completes GENERATE step and auto-submits checklist when docx exists, pdf_status is READY, and pdf_file_id is valid', async () => {
    const instReady = {
      document_instance_id: 'inst_04',
      template_code: 'FORM_I',
      application_id: 'app_123',
      generated_docx_path: '/storage/docs/form_i.docx',
      pdf_file_id: 'pdf_file_uuid_ready',
      pdf_status: 'READY',
      status: 'COMPLETED',
      pdf_fingerprint: '',
    }
    instReady.pdf_fingerprint = DocumentFingerprintService.computeFingerprint({
      templateCode: 'FORM_I',
      templateVerHash: '',
      formData: undefined,
      signatureData: undefined,
      reviewData: undefined,
      status: 'COMPLETED',
      resolverPayloadHash: DocumentFingerprintService.computeResolverPayloadHash({}),
    })

    vi.mocked(mockDocRepo.findLatestByTemplateAndApplication).mockResolvedValueOnce(instReady as any)

    const result = await adapter.resolveStatus(
      sampleRule,
      'form_i_claim',
      'app_123',
      null,
      [],
      'Drafting'
    )

    expect(result.status).toBe('complete')
    expect(result.generatedDocInfo.status).toBe('COMPLETED')
    const generateStep = result.generatedDocInfo.stepDetails?.find(s => s.type === 'GENERATE')
    expect(generateStep?.status).toBe('COMPLETED')
    expect(result.newlySubmitted).toBe(true)
    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledTimes(1)
  })

  it('returns pending when no instance or docx exists', async () => {
    vi.mocked(mockDocRepo.findLatestByTemplateAndApplication).mockResolvedValueOnce(null)

    const result = await adapter.resolveStatus(
      sampleRule,
      'form_i_claim',
      'app_123',
      null,
      [],
      'Drafting'
    )

    expect(result.status).toBe('pending')
    expect(result.generatedDocInfo.status).toBe('PENDING')
    expect(mockChecklistRepo.upsertSubmission).not.toHaveBeenCalled()
  })
})

