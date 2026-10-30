import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GeneratedDocumentChecklistAdapter } from '@/core/checklist/services/GeneratedDocumentChecklistAdapter'
import { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { GetDocumentInstancesUseCase } from '@/modules/document-engine/application/use-cases/GetDocumentInstancesUseCase'
import { DocumentSignatureRequirementResolver, documentSignatureRequirementResolver } from '@/core/document-requirement/DocumentSignatureRequirementResolver'
import { DocumentFingerprintService } from '@/modules/document-engine/domain/services/DocumentFingerprintService'

describe('MultiTargetContextAdapter — Multi-Colliery Context Isolation (D2)', () => {
  let mockDocRepo: IDocumentInstanceRepository
  let mockChecklistRepo: IChecklistRepository
  let adapter: GeneratedDocumentChecklistAdapter
  let mockSignatureResolver: DocumentSignatureRequirementResolver

  const proposalId = 'prop-multimine-123'
  const templateCode = 'FORM_VII'
  const rule = {
    id: '11111111-2222-3333-4444-555555555555',
    chk_id: '11111111-2222-3333-4444-555555555555',
    chk_code: 'FORM_VII_COLLIERY_DOCKET',
    input_schema: {
      template_code: templateCode,
      completion_steps: ['GENERATE', 'SIGN'],
      auto_complete_on_final: true,
      context_source: 'adjacent_mine_cds',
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
      upsertSubmission: vi.fn().mockResolvedValue({}),
    }

    vi.spyOn(documentSignatureRequirementResolver, 'resolve').mockImplementation(
      async (_tmpl, sigs, _stage, fallbackRules) => {
        const rules = fallbackRules || []
        const appliedSigs = Array.isArray(sigs) ? sigs : []
        const isSatisfied = rules.length === 0 || appliedSigs.length >= rules.length
        return {
          hasSignatureRules: rules.length > 0,
          allRules: rules,
          currentStageRequiredRules: rules,
          completedCount: appliedSigs.length,
          totalRequired: rules.length,
          allCurrentStageSatisfied: isSatisfied,
          fullyCompleted: isSatisfied,
          nextPendingRule: null,
          appliedSignatures: appliedSigs.map((s: any) => ({ permission: s.sig_permission, applied: true })),
          currentUserCanSign: () => true,
        }
      }
    )

    adapter = new GeneratedDocumentChecklistAdapter(mockDocRepo, mockChecklistRepo)
  })

  it('preserves contextId in respondent_context when auto-completing submission for a specific mine', async () => {
    const mine01Instance = {
      document_instance_id: 'inst-mine-01',
      template_code: templateCode,
      application_id: proposalId,
      context_id: 'MINE-01',
      status: 'COMPLETED',
      generated_docx_path: '/docs/form_vii_mine01.docx',
      pdf_file_id: 'file-pdf-mine01',
      pdf_status: 'COMPLETED',
      signature_data_json: [
        { sig_permission: 'form_vii.sign.surveyor', signedAt: new Date().toISOString() },
      ],
      resolver_signatures_json: [
        { sig_permission: 'form_vii.sign.surveyor', is_required: true, display_order: 1 },
      ],
      pdf_fingerprint: '',
    }
    mine01Instance.pdf_fingerprint = DocumentFingerprintService.computeFingerprint({
      templateCode,
      templateVerHash: '',
      formData: undefined,
      signatureData: mine01Instance.signature_data_json,
      reviewData: undefined,
      status: 'COMPLETED',
      resolverPayloadHash: DocumentFingerprintService.computeResolverPayloadHash({}),
    })

    vi.mocked(mockDocRepo.findLatestByTemplateAndApplication).mockImplementation(
      async (tmpl, app, ctx) => {
        if (ctx === 'MINE-01') return mine01Instance as any
        return null
      }
    )

    const result = await adapter.resolveStatusWithContext(
      rule,
      'ACQ_LAND_SCHEDULE',
      proposalId,
      null,
      ['form_vii.sign.surveyor'],
      'DRAFTING',
      'MINE-01'
    )

    expect(result.status).toBe('complete')
    expect(result.newlySubmitted).toBe(true)
    expect(result.generatedDocInfo.contextId).toBe('MINE-01')

    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        checkable_id: proposalId,
        checkable_type: 'ACQ_LAND_SCHEDULE',
        status: 'SUBMITTED',
        document_id: 'file-pdf-mine01',
        respondent_context: {
          context_id: 'MINE-01',
          contextId: 'MINE-01',
        },
      })
    )
  })

  it('maintains isolated statuses: completing MINE-01 does not auto-complete MINE-02', async () => {
    const mine01Instance = {
      document_instance_id: 'inst-mine-01',
      template_code: templateCode,
      application_id: proposalId,
      context_id: 'MINE-01',
      status: 'COMPLETED',
      generated_docx_path: '/docs/mine01.docx',
      pdf_file_id: 'pdf-mine01',
      pdf_status: 'COMPLETED',
      signature_data_json: [{ sig_permission: 'form_vii.sign.surveyor' }],
      resolver_signatures_json: [{ sig_permission: 'form_vii.sign.surveyor', is_required: true }],
      pdf_fingerprint: '',
    }
    mine01Instance.pdf_fingerprint = DocumentFingerprintService.computeFingerprint({
      templateCode,
      templateVerHash: '',
      formData: undefined,
      signatureData: mine01Instance.signature_data_json,
      reviewData: undefined,
      status: 'COMPLETED',
      resolverPayloadHash: DocumentFingerprintService.computeResolverPayloadHash({}),
    })

    const mine02Instance = {
      document_instance_id: 'inst-mine-02',
      template_code: templateCode,
      application_id: proposalId,
      context_id: 'MINE-02',
      status: 'DRAFT',
      generated_docx_path: null,
      pdf_file_id: null,
      pdf_status: null,
      signature_data_json: [],
      resolver_signatures_json: [{ sig_permission: 'form_vii.sign.surveyor', is_required: true }],
    }

    vi.mocked(mockDocRepo.findLatestByTemplateAndApplication).mockImplementation(
      async (tmpl, app, ctx) => {
        if (ctx === 'MINE-01') return mine01Instance as any
        if (ctx === 'MINE-02') return mine02Instance as any
        return null
      }
    )

    // Evaluate MINE-01
    const resMine01 = await adapter.resolveStatusWithContext(
      rule,
      'ACQ_LAND_SCHEDULE',
      proposalId,
      null,
      ['form_vii.sign.surveyor'],
      'DRAFTING',
      'MINE-01'
    )

    expect(resMine01.status).toBe('complete')
    expect(resMine01.generatedDocInfo.status).toBe('COMPLETED')
    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledTimes(1)

    // Evaluate MINE-02
    const resMine02 = await adapter.resolveStatusWithContext(
      rule,
      'ACQ_LAND_SCHEDULE',
      proposalId,
      null,
      ['form_vii.sign.surveyor'],
      'DRAFTING',
      'MINE-02'
    )

    expect(resMine02.status).toBe('pending')
    expect(resMine02.generatedDocInfo.status).toBe('PENDING')
    // Upsert submission should NOT have been called for MINE-02
    expect(mockChecklistRepo.upsertSubmission).toHaveBeenCalledTimes(1)
  })

  it('GetDocumentInstancesUseCase filters instances accurately by contextId', async () => {
    mockSignatureResolver = {
      getSignatureRules: vi.fn().mockResolvedValue([]),
    } as any

    const mockInstances = [
      {
        document_instance_id: 'inst-mine-01',
        template_code: 'FORM_VII',
        application_id: proposalId,
        context_id: 'MINE-01',
        status: 'COMPLETED',
        signature_data_json: [],
        final_fields_json: {},
        form_data: {},
      },
      {
        document_instance_id: 'inst-mine-02',
        template_code: 'FORM_VII',
        application_id: proposalId,
        context_id: 'MINE-02',
        status: 'DRAFT',
        signature_data_json: [],
        final_fields_json: {},
        form_data: {},
      },
    ]

    vi.mocked(mockDocRepo.findManyByTemplateCode).mockResolvedValue(mockInstances as any)

    const useCase = new GetDocumentInstancesUseCase(mockDocRepo, mockSignatureResolver)

    // Fetch for MINE-01 only
    const res01 = await useCase.execute({
      templateCode: 'FORM_VII',
      applicationId: proposalId,
      contextId: 'MINE-01',
    })

    expect(res01.isSuccess).toBe(true)
    const val01 = res01.value!
    expect(val01).toHaveLength(1)
    expect(val01[0]?.instanceId).toBe('inst-mine-01')
    expect(val01[0]?.contextId).toBe('MINE-01')

    // Fetch for MINE-02 only
    const res02 = await useCase.execute({
      templateCode: 'FORM_VII',
      applicationId: proposalId,
      contextId: 'MINE-02',
    })

    expect(res02.isSuccess).toBe(true)
    const val02 = res02.value!
    expect(val02).toHaveLength(1)
    expect(val02[0]?.instanceId).toBe('inst-mine-02')
    expect(val02[0]?.contextId).toBe('MINE-02')

    // Fetch without contextId gets both
    const resAll = await useCase.execute({
      templateCode: 'FORM_VII',
      applicationId: proposalId,
    })

    expect(resAll.isSuccess).toBe(true)
    expect(resAll.value).toHaveLength(2)
  })
})
