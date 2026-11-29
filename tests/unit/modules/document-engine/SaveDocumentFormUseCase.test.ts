import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SaveDocumentFormUseCase } from '@/modules/document-engine/application/use-cases/SaveDocumentFormUseCase'
import { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import { IDocumentTemplateRepository } from '@/modules/document-engine/domain/IDocumentTemplateRepository'

describe('SaveDocumentFormUseCase — Dynamic Form Validation & Signature Invalidation (D4, BR-27)', () => {
  let mockInstanceRepo: IDocumentInstanceRepository
  let mockTemplateRepo: IDocumentTemplateRepository
  let useCase: SaveDocumentFormUseCase

  const sampleTemplate = {
    template_code: 'FORM_VII',
    template_name: 'Form VII Land Acquisition Schedule',
    fields: [
      {
        field_key: 'applicant_name',
        label: 'Applicant Name',
        field_type: 'text',
        is_required: true,
      },
      {
        field_key: 'total_acres',
        label: 'Total Acres',
        field_type: 'number',
        is_required: true,
      },
      {
        field_key: 'is_adjacent_mine',
        label: 'Adjacent Mine',
        field_type: 'checkbox',
        is_required: false,
      },
      {
        field_key: 'adjacent_colliery_name',
        label: 'Adjacent Colliery Name',
        field_type: 'text',
        is_required: true,
        show_if: { is_adjacent_mine: true },
      },
      {
        field_key: 'survey_date',
        label: 'Survey Date',
        field_type: 'date',
        is_required: false,
      },
      {
        field_key: 'noc_attachment',
        label: 'NOC Attachment',
        field_type: 'file',
        is_required: false,
      },
    ],
  }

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
      addAuditLog: vi.fn().mockResolvedValue({}),
      claimForGeneration: vi.fn(),
      rollbackGenerationClaim: vi.fn(),
      claimPdfGeneration: vi.fn(),
      setPdfStatus: vi.fn(),
      recordReview: vi.fn(),
      voidInstance: vi.fn(),
      deleteDraft: vi.fn(),
    } as unknown as IDocumentInstanceRepository

    mockTemplateRepo = {
      findByCode: vi.fn().mockResolvedValue(sampleTemplate as any),
      findAll: vi.fn(),
      findSignatureRules: vi.fn(),
    } as unknown as IDocumentTemplateRepository

    useCase = new SaveDocumentFormUseCase(mockInstanceRepo, mockTemplateRepo)
  })

  it('valid form payload saves successfully and updates instance', async () => {
    const existingInstance = {
      document_instance_id: 'inst-001',
      template_code: 'FORM_VII',
      form_data: {},
      status: 'DRAFT',
      signature_data_json: [],
      review_data_json: [],
    }

    vi.mocked(mockInstanceRepo.findById).mockResolvedValue(existingInstance as any)
    vi.mocked(mockInstanceRepo.update).mockImplementation(async (id, data) => ({
      ...existingInstance,
      ...data,
    } as any))

    const validFormData = {
      applicant_name: 'John Doe',
      total_acres: 12.5,
      is_adjacent_mine: false,
    }

    const res = await useCase.execute({
      instanceId: 'inst-001',
      formData: validFormData,
    })

    expect(res.isSuccess).toBe(true)
    expect(res.value!.contentChanged).toBe(true)
    expect(res.value!.signaturesInvalidated).toBe(false)
    expect(mockInstanceRepo.update).toHaveBeenCalledWith(
      'inst-001',
      expect.objectContaining({
        form_data: validFormData,
        form_submitted_at: expect.any(Date),
      })
    )
  })

  it('missing required field returns Fail loudly with validation.required translation key', async () => {
    const existingInstance = {
      document_instance_id: 'inst-001',
      template_code: 'FORM_VII',
      form_data: {},
      status: 'DRAFT',
    }

    vi.mocked(mockInstanceRepo.findById).mockResolvedValue(existingInstance as any)

    const invalidFormData = {
      // missing applicant_name
      total_acres: 5,
    }

    const res = await useCase.execute({
      instanceId: 'inst-001',
      formData: invalidFormData,
    })

    expect(res.isFailure).toBe(true)
    expect(res.error).toContain('applicant_name')
    expect(res.error).toContain('validation.required')
    expect(mockInstanceRepo.update).not.toHaveBeenCalled()
  })

  it('show_if condition hiding a field makes it optional even if is_required is true', async () => {
    const existingInstance = {
      document_instance_id: 'inst-001',
      template_code: 'FORM_VII',
      form_data: {},
      status: 'DRAFT',
    }

    vi.mocked(mockInstanceRepo.findById).mockResolvedValue(existingInstance as any)
    vi.mocked(mockInstanceRepo.update).mockImplementation(async (id, data) => ({
      ...existingInstance,
      ...data,
    } as any))

    // is_adjacent_mine is false, so adjacent_colliery_name is NOT visible
    const formData = {
      applicant_name: 'Jane Doe',
      total_acres: 20,
      is_adjacent_mine: false,
      // adjacent_colliery_name is omitted
    }

    const res = await useCase.execute({
      instanceId: 'inst-001',
      formData,
    })

    expect(res.isSuccess).toBe(true)
  })

  it('show_if condition met requires the conditional field', async () => {
    const existingInstance = {
      document_instance_id: 'inst-001',
      template_code: 'FORM_VII',
      form_data: {},
      status: 'DRAFT',
    }

    vi.mocked(mockInstanceRepo.findById).mockResolvedValue(existingInstance as any)

    // is_adjacent_mine is true, but adjacent_colliery_name is omitted
    const formData = {
      applicant_name: 'Jane Doe',
      total_acres: 20,
      is_adjacent_mine: true,
    }

    const res = await useCase.execute({
      instanceId: 'inst-001',
      formData,
    })

    expect(res.isFailure).toBe(true)
    expect(res.error).toContain('adjacent_colliery_name')
    expect(res.error).toContain('validation.required')
  })

  it('invalid number format fails validation with validation.invalid_number', async () => {
    const existingInstance = {
      document_instance_id: 'inst-001',
      template_code: 'FORM_VII',
      form_data: {},
      status: 'DRAFT',
    }

    vi.mocked(mockInstanceRepo.findById).mockResolvedValue(existingInstance as any)

    const formData = {
      applicant_name: 'Jane Doe',
      total_acres: 'not-a-number',
    }

    const res = await useCase.execute({
      instanceId: 'inst-001',
      formData,
    })

    expect(res.isFailure).toBe(true)
    expect(res.error).toContain('total_acres')
    expect(res.error).toContain('validation.invalid_number')
  })

  it('hard-blocks form_data edits with DOCUMENT_IMMUTABLE when signatures exist without wiping signatures (M2-3)', async () => {
    const existingInstance = {
      document_instance_id: 'inst-001',
      template_code: 'FORM_VII',
      status: 'COMPLETED',
      pdf_status: 'COMPLETED',
      form_data: { applicant_name: 'Original Name', total_acres: 10 },
      signature_data_json: [
        { sig_permission: 'form_vii.sign.surveyor', signedAt: '2026-01-01T00:00:00Z' },
      ],
      review_data_json: [
        { decision: 'APPROVED', reviewerId: 'user-1' },
      ],
    }

    vi.mocked(mockInstanceRepo.findById).mockResolvedValue(existingInstance as any)

    const modifiedFormData = {
      applicant_name: 'Modified Name',
      total_acres: 15,
    }

    const res = await useCase.execute({
      instanceId: 'inst-001',
      formData: modifiedFormData,
    })

    expect(res.isFailure).toBe(true)
    expect(res.error).toBe('DOCUMENT_IMMUTABLE')
    expect(mockInstanceRepo.update).not.toHaveBeenCalled()
    expect(mockInstanceRepo.addAuditLog).not.toHaveBeenCalled()
  })

  it('hard-blocks form_data edits with DOCUMENT_IMMUTABLE when status is SIGNED even if content is identical (M2-3)', async () => {
    const existingFormData = { applicant_name: 'Identical Name', total_acres: 10 }
    const existingInstance = {
      document_instance_id: 'inst-001',
      template_code: 'FORM_VII',
      status: 'SIGNED',
      pdf_status: 'COMPLETED',
      form_data: existingFormData,
      signature_data_json: [],
    }

    vi.mocked(mockInstanceRepo.findById).mockResolvedValue(existingInstance as any)

    const res = await useCase.execute({
      instanceId: 'inst-001',
      formData: existingFormData,
    })

    expect(res.isFailure).toBe(true)
    expect(res.error).toBe('DOCUMENT_IMMUTABLE')
    expect(mockInstanceRepo.update).not.toHaveBeenCalled()
  })

  it('hard-blocks subsequent form_data edits once form_submitted_at is already set (M2-4)', async () => {
    const existingInstance = {
      document_instance_id: 'inst-002',
      template_code: 'FORM_VII',
      status: 'DRAFT',
      form_data: { applicant_name: 'Initial Name', total_acres: 10 },
      signature_data_json: [],
      form_submitted_at: new Date('2026-02-01T10:00:00Z'),
    }

    vi.mocked(mockInstanceRepo.findById).mockResolvedValue(existingInstance as any)

    const res = await useCase.execute({
      instanceId: 'inst-002',
      formData: { applicant_name: 'Changed Name', total_acres: 12 },
    })

    expect(res.isFailure).toBe(true)
    expect(res.error).toBe('FORM_ALREADY_SUBMITTED')
    expect(mockInstanceRepo.update).not.toHaveBeenCalled()
  })
})
