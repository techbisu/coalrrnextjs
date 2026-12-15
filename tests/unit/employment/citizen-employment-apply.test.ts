import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ApplyEmploymentUseCase } from '@/application/use-cases/employment/ApplyEmploymentUseCase'
import { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { CitizenEmploymentApplySchema } from '@/shared/schemas/employment-application.schema'
import { ITransactionManager } from '@/core/database/ITransactionManager'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'

const { mockGenerateAckPdf, mockUploadAckFile } = vi.hoisted(() => ({
  mockGenerateAckPdf: vi.fn(),
  mockUploadAckFile: vi.fn(),
}))

vi.mock('@/modules/employment/application/services/NomineeAcknowledgmentPdfService', () => ({
  NomineeAcknowledgmentPdfService: {
    generate: mockGenerateAckPdf,
  },
}))

vi.mock('@/infrastructure/di/modules/file.di', () => ({
  uploadFileUseCase: {
    execute: mockUploadAckFile,
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue({}),
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('Citizen Employment Application Intake & Statutory Gating', () => {
  let useCase: ApplyEmploymentUseCase
  let mockRepo: Partial<IEmploymentRepository>
  let mockTx: any
  let mockTxManager: ITransactionManager
  let mockSpine: WorkflowSpineEngine

  beforeEach(() => {
    vi.clearAllMocks()
    mockGenerateAckPdf.mockResolvedValue(Buffer.from('%PDF-1.4-mock'))
    mockUploadAckFile.mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: { id: 'ack-file-citizen-1' },
    })
    mockRepo = {
      findPoolById: vi.fn(),
      getExistingJobConsumption: vi.fn(),
      findApplicationsByPanHash: vi.fn(),
      createApplication: vi.fn(),
      updatePoolStatus: vi.fn().mockResolvedValue({}),
      createApplicationForPool: vi.fn(),
    }
    mockTx = {
      form_i_claim: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      file_attachment: {
        findMany: vi.fn().mockResolvedValue([
          { entity_id: '11111111-1111-1111-1111-111111111111', file_id: 'doc-form-a-123' },
        ]),
      },
      employment_nominee_pool_contribution: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'contrib-1111', status: 'ACTIVE' },
        ]),
      },
      process: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'proc-123' }),
        update: vi.fn().mockResolvedValue({ id: 'proc-123' }),
      },
    }
    mockTxManager = {
      runInTransaction: vi.fn(async (fn) => fn(mockTx)),
    }
    mockSpine = {
      createProcess: vi.fn().mockResolvedValue({ isFailure: false, value: { id: 'proc-123' } }),
    } as unknown as WorkflowSpineEngine
    useCase = new ApplyEmploymentUseCase(mockRepo as IEmploymentRepository, mockTxManager, mockSpine)
  })

  // Test Case 1: Threshold Gate
  it('rejects submission if pool acreage < 2.0000 acres or status is not THRESHOLD_MET', async () => {
    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: '11111111-1111-1111-1111-111111111111',
      proj_cd: 'KOC',
      status: 'FORMING',
      pooled_acreage: '1.8000',
      apply_button_unlocked: false,
      nominee_pan_hash: 'some-hash',
    })

    const result = await useCase.execute({
      pool_id: '11111111-1111-1111-1111-111111111111',
      actor_id: 'citizen-001',
      is_citizen_submission: true,
      citizen_pan: 'ABCDE1234F',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('POOL_THRESHOLD_NOT_MET')
  })

  // Test Case: Form-A Signed Copy Gate (BR-FormA)
  it('rejects submission if pool.signed_form_a_doc_id is missing', async () => {
    const nomineePan = 'ABCDE1234F'
    const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!
    mockTx.file_attachment.findMany.mockResolvedValue([])

    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: '11111111-1111-1111-1111-111111111111',
      proj_cd: 'KOC',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.0000',
      apply_button_unlocked: true,
      nominee_pan_hash: nomineePanHash,
      signed_form_a_doc_id: null,
    })

    const result = await useCase.execute({
      pool_id: '11111111-1111-1111-1111-111111111111',
      actor_id: 'citizen-001',
      is_citizen_submission: true,
      citizen_pan: nomineePan,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('Form-A signed copy must be uploaded before submitting employment application (BR-56)')
  })

  // Test Case 2: Candidate Identity Gate
  it('rejects submission if authenticated citizen PAN hash does not match pool.nominee_pan_hash', async () => {
    const nomineePan = 'ABCDE1234F'
    const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!
    const unauthorizedCitizenPan = 'XYZAB9999K'

    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: '11111111-1111-1111-1111-111111111111',
      proj_cd: 'KOC',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.0000',
      apply_button_unlocked: true,
      nominee_pan_hash: nomineePanHash,
      signed_form_a_doc_id: 'doc-form-a-123',
    })

    const result = await useCase.execute({
      pool_id: '11111111-1111-1111-1111-111111111111',
      actor_id: 'citizen-unauthorized',
      is_citizen_submission: true,
      citizen_pan: unauthorizedCitizenPan,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('UNAUTHORIZED_NOMINEE_IDENTITY')
  })

  // Test Case 3: Single Job per PAN Invariant BR-1
  it('rejects submission if nominee has an existing consumed or active job (BR-1)', async () => {
    const nomineePan = 'ABCDE1234F'
    const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!

    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: '11111111-1111-1111-1111-111111111111',
      proj_cd: 'KOC',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.0000',
      apply_button_unlocked: true,
      nominee_pan_hash: nomineePanHash,
      signed_form_a_doc_id: 'doc-form-a-123',
    })

    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue({
      consumed: true,
      job_code: 'JOB-999',
      unit_cd: 'KOC',
    } as any)

    const result = await useCase.execute({
      pool_id: '11111111-1111-1111-1111-111111111111',
      actor_id: 'citizen-001',
      is_citizen_submission: true,
      citizen_pan: nomineePan,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('SINGLE_JOB_PER_PAN_VIOLATION')
  })

  // Test Case 4: Success Path
  it('atomically creates employment.application with state FORM_V_SUBMITTED and updates pool', async () => {
    const nomineePan = 'ABCDE1234F'
    const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!

    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: '11111111-1111-1111-1111-111111111111',
      proj_cd: 'KOC',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.2500',
      apply_button_unlocked: true,
      nominee_pan_hash: nomineePanHash,
      nominee_name: 'Subhas Bose',
      owner_id: 'owner-001',
      signed_form_a_doc_id: 'doc-form-a-123',
    })

    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.findApplicationsByPanHash!).mockResolvedValue([])

    const createdApp = {
      application_id: 'app-uuid-1',
      application_code: 'EMP/KOC/0001',
      pool_id: '11111111-1111-1111-1111-111111111111',
      proj_cd: 'KOC',
      state: 'FORM_V_SUBMITTED',
      nominee_pan_hash: nomineePanHash,
      nominee_name: 'Subhas Bose',
      entry_by: 'citizen-001',
    }
    vi.mocked(mockRepo.createApplication!).mockResolvedValue(createdApp as any)

    const result = await useCase.execute({
      pool_id: '11111111-1111-1111-1111-111111111111',
      actor_id: 'citizen-001',
      is_citizen_submission: true,
      citizen_pan: nomineePan,
      form_v_data: {
        nominee_name: 'Subhas Bose',
        nominee_father_name: 'Janakinath Bose',
        nominee_dob: '1995-01-23',
        nominee_gender: 'M',
        nominee_category: 'General',
        nominee_education: 'Graduate',
        nominee_pan: nomineePan,
        nominee_address: 'Cuttack, Odisha',
        nominee_phone: '9876543210',
        marital_status: 'Single',
        medical_fitness: true,
        identification_mark_1: 'Mole on cheek',
      },
      form_vi_data: {
        relationship_with_landloser: 'Son',
        never_employed_declaration: true,
        xor_acknowledgment: true,
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.application_code).toBe('EMP/KOC/0001')
    expect(result.value!.state).toBe('FORM_V_SUBMITTED')
    expect(result.value!.acknowledgment_file_id).toBe('ack-file-citizen-1')
    expect(mockGenerateAckPdf).toHaveBeenCalledTimes(1)
    expect(mockUploadAckFile).toHaveBeenCalledTimes(1)
    expect(mockRepo.updatePoolStatus).toHaveBeenCalledWith(
      '11111111-1111-1111-1111-111111111111',
      'APPLICATION_SUBMITTED',
      'citizen-001',
      mockTx
    )
  })

  it('synchronously initializes a working txManager with runInTransaction when txManager arg is omitted', async () => {
    const defaultWiredUseCase = new ApplyEmploymentUseCase(mockRepo as IEmploymentRepository)
    const txManager = (defaultWiredUseCase as any).txManager
    expect(txManager).toBeDefined()
    expect(typeof txManager.runInTransaction).toBe('function')
  })

  // Test Case 5: Schema Validation
  it('confirms CitizenEmploymentApplySchema rejects malformed PAN, missing identification marks, or unacknowledged declarations', () => {
    // 5a: Invalid PAN
    const invalidPanResult = CitizenEmploymentApplySchema.safeParse({
      pool_id: '11111111-1111-1111-1111-111111111111',
      form_v: {
        nominee_name: 'Test',
        nominee_father_name: 'Father',
        nominee_gender: 'M',
        nominee_dob: '1995-01-01',
        nominee_category: 'General',
        nominee_education: '10th',
        identification_mark_1: 'Scar on arm',
        nominee_pan: 'INVALID_PAN',
        nominee_address: 'Address',
        nominee_phone: '9876543210',
        marital_status: 'Single',
        medical_fitness: true,
      },
      form_vi: {
        relationship_with_landloser: 'Son',
        never_employed_declaration: true,
        xor_acknowledgment: true,
      },
    })
    expect(invalidPanResult.success).toBe(false)

    // 5b: Missing Identification Mark 1
    const missingMarkResult = CitizenEmploymentApplySchema.safeParse({
      pool_id: '11111111-1111-1111-1111-111111111111',
      form_v: {
        nominee_name: 'Test',
        nominee_father_name: 'Father',
        nominee_gender: 'M',
        nominee_dob: '1995-01-01',
        nominee_category: 'General',
        nominee_education: '10th',
        identification_mark_1: '',
        nominee_pan: 'ABCDE1234F',
        nominee_address: 'Address',
        nominee_phone: '9876543210',
        marital_status: 'Single',
        medical_fitness: true,
      },
      form_vi: {
        relationship_with_landloser: 'Son',
        never_employed_declaration: true,
        xor_acknowledgment: true,
      },
    })
    expect(missingMarkResult.success).toBe(false)

    // 5c: Unacknowledged Never Employed Declaration
    const unacknowledgedDeclResult = CitizenEmploymentApplySchema.safeParse({
      pool_id: '11111111-1111-1111-1111-111111111111',
      form_v: {
        nominee_name: 'Test',
        nominee_father_name: 'Father',
        nominee_gender: 'M',
        nominee_dob: '1995-01-01',
        nominee_category: 'General',
        nominee_education: '10th',
        identification_mark_1: 'Scar on forehead',
        nominee_pan: 'ABCDE1234F',
        nominee_address: 'Address',
        nominee_phone: '9876543210',
        marital_status: 'Single',
        medical_fitness: true,
      },
      form_vi: {
        relationship_with_landloser: 'Son',
        never_employed_declaration: false, // Must be true
        xor_acknowledgment: true,
      },
    })
    expect(unacknowledgedDeclResult.success).toBe(false)
  })
})
