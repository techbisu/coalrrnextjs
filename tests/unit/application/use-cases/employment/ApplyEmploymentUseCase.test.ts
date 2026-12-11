import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ApplyEmploymentUseCase } from '@/application/use-cases/employment/ApplyEmploymentUseCase'
import { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

import { ITransactionManager } from '@/core/database/ITransactionManager'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('ApplyEmploymentUseCase', () => {
  let useCase: ApplyEmploymentUseCase
  let mockRepo: Partial<IEmploymentRepository>
  let mockTx: any
  let mockTxManager: ITransactionManager
  let mockSpine: WorkflowSpineEngine

  beforeEach(() => {
    mockRepo = {
      createApplicationForPool: vi.fn(),
      findPoolById: vi.fn(),
      getExistingJobConsumption: vi.fn(),
      findApplicationsByPanHash: vi.fn(),
      createApplication: vi.fn(),
      updatePoolStatus: vi.fn(),
    }
    mockTx = {
      form_i_claim: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      file_attachment: {
        findMany: vi.fn().mockResolvedValue([{ entity_id: 'pool-1', file_id: 'doc-form-a-1' }]),
      },
      employment_nominee_pool_contribution: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      process: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'proc-1' }),
        update: vi.fn().mockResolvedValue({ id: 'proc-1' }),
      },
    }
    mockTxManager = {
      runInTransaction: vi.fn(async (fn) => fn(mockTx)),
    }
    mockSpine = {
      createProcess: vi.fn().mockResolvedValue({ isFailure: false, value: { id: 'proc-1' } }),
    } as unknown as WorkflowSpineEngine
    useCase = new ApplyEmploymentUseCase(mockRepo as IEmploymentRepository, mockTxManager, mockSpine)
  })

  it('fails if pool_id is missing', async () => {
    const result = await useCase.execute({ pool_id: '', actor_id: 'user-1' })
    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('pool_id is required')
  })

  it('creates employment application successfully via createApplication and spine', async () => {
    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-1',
      nominee_name: 'John Doe',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.0000',
      apply_button_unlocked: true,
    })
    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.findApplicationsByPanHash!).mockResolvedValue([])

    const mockApp = {
      application_id: 'app-1',
      application_code: 'APP-101',
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pool_id: 'pool-1',
      project_id: 'PRJ001',
      nominee_pan_hash: 'pan-hash-1',
      nominee_name: 'John Doe',
      state: 'FORM_V_SUBMITTED',
      entry_by: 'user-1',
    }
    vi.mocked(mockRepo.createApplication!).mockResolvedValue(mockApp)

    const result = await useCase.execute({ pool_id: 'pool-1', actor_id: 'user-1' })
    expect(result.isSuccess).toBe(true)
    expect(result.value).toEqual(mockApp)
    expect(mockRepo.createApplication).toHaveBeenCalled()
  })

  it('fails with POOL_NOT_FOUND if pool does not exist', async () => {
    vi.mocked(mockRepo.findPoolById!).mockResolvedValue(null)

    const result = await useCase.execute({ pool_id: 'pool-1', actor_id: 'user-1' })
    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('POOL_NOT_FOUND')
  })

  it('fails with PROJECT_RESOLUTION_FAILED if pool does not have proj_cd', async () => {
    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: 'pool-1',
      proj_cd: '',
      nominee_pan_hash: 'pan-hash-1',
      nominee_name: 'John Doe',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.0000',
      apply_button_unlocked: true,
    })

    const result = await useCase.execute({ pool_id: 'pool-1', actor_id: 'user-1' })
    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('PROJECT_RESOLUTION_FAILED')
  })

  it('fails with POOL_THRESHOLD_NOT_MET if pool has not reached 2.0000 acres', async () => {
    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-1',
      nominee_name: 'John Doe',
      status: 'FORMING',
      pooled_acreage: '1.5000',
      apply_button_unlocked: false,
    })

    const result = await useCase.execute({ pool_id: 'pool-1', actor_id: 'user-1' })
    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('POOL_THRESHOLD_NOT_MET')
  })

  it('fails if Form-A signed copy is not uploaded to the pool', async () => {
    mockTx.file_attachment.findMany.mockResolvedValueOnce([])
    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-1',
      nominee_name: 'John Doe',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.0000',
      apply_button_unlocked: true,
      signed_form_a_doc_id: null,
    })

    const result = await useCase.execute({ pool_id: 'pool-1', actor_id: 'user-1' })
    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('Form-A signed copy must be uploaded')
  })

  it('fails with UNAUTHORIZED_NOMINEE_IDENTITY if citizen PAN does not match nominee PAN', async () => {
    const nomineePan = 'ABCDE1234F'
    const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!
    const outsiderPan = 'XYZAB9999K'

    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: nomineePanHash,
      nominee_name: 'John Doe',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.0000',
      apply_button_unlocked: true,
      signed_form_a_doc_id: 'doc-form-a-1',
    })

    const result = await useCase.execute({
      pool_id: 'pool-1',
      actor_id: 'user-1',
      citizen_pan: outsiderPan,
      is_citizen_submission: true,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('UNAUTHORIZED_NOMINEE_IDENTITY')
  })

  it('fails with SINGLE_JOB_PER_PAN_VIOLATION (BR-1) if nominee already consumed a job', async () => {
    const nomineePan = 'ABCDE1234F'
    const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!

    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: nomineePanHash,
      nominee_name: 'John Doe',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.5000',
      apply_button_unlocked: true,
      signed_form_a_doc_id: 'doc-form-a-1',
    })

    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue({
      entry_id: 'ledger-1',
      proj_cd: 'OTHER-PRJ',
      job_serial_code: 'JOB/OTHER/0001',
    })

    const result = await useCase.execute({
      pool_id: 'pool-1',
      actor_id: 'user-1',
      citizen_pan: nomineePan,
      is_citizen_submission: true,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('SINGLE_JOB_PER_PAN_VIOLATION')
  })

  it('successfully passes statutory gates and upserts application with SUBMITTED state', async () => {
    const nomineePan = 'ABCDE1234F'
    const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!

    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: nomineePanHash,
      nominee_name: 'John Doe',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.5000',
      apply_button_unlocked: true,
      signed_form_a_doc_id: 'doc-form-a-1',
    })

    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.findApplicationsByPanHash!).mockResolvedValue([])

    const mockCreatedApp = {
      application_id: 'app-uuid',
      application_code: 'EMP/PRJ001/0001',
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: nomineePanHash,
      nominee_name: 'John Doe',
      state: 'SUBMITTED',
      entry_by: 'citizen-id',
    }
    vi.mocked(mockRepo.createApplication!).mockResolvedValue(mockCreatedApp)
    vi.mocked(mockRepo.updatePoolStatus!).mockResolvedValue()

    const result = await useCase.execute({
      pool_id: 'pool-1',
      actor_id: 'citizen-id',
      citizen_pan: nomineePan,
      is_citizen_submission: true,
      form_v_data: {
        nominee_name: 'John Doe',
        nominee_father_name: 'Richard Doe',
        nominee_gender: 'M',
        nominee_dob: '1995-05-15',
        nominee_category: 'General',
        nominee_education: 'Graduate',
        nominee_pan: nomineePan,
        nominee_address: 'Village A, PO B, Dist C',
        nominee_phone: '9876543210',
        identification_mark_1: 'Mole on right arm',
        marital_status: 'Single',
        medical_fitness: true,
      },
      form_vi_data: {
        relationship_with_landloser: 'Son',
        never_employed_declaration: true,
        xor_acknowledgment: true,
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value).toEqual(mockCreatedApp)
    expect(mockRepo.createApplication).toHaveBeenCalled()
    expect(mockRepo.updatePoolStatus).toHaveBeenCalledWith('pool-1', 'APPLICATION_SUBMITTED', 'citizen-id')
  })

  it('fails if another active pool for the same nominee PAN is missing signed Form-A', async () => {
    const nomineePan = 'ABCDE1234F'
    const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!

    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: nomineePanHash,
      nominee_name: 'John Doe',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.5000',
      apply_button_unlocked: true,
      signed_form_a_doc_id: 'doc-form-a-1',
    })

    mockRepo.findPoolsByPanHash = vi.fn().mockResolvedValue([
      { pool_id: 'pool-1', status: 'THRESHOLD_MET', signed_form_a_doc_id: 'doc-form-a-1' },
      { pool_id: 'pool-2', status: 'THRESHOLD_MET', signed_form_a_doc_id: null },
    ])

    const result = await useCase.execute({
      pool_id: 'pool-1',
      actor_id: 'citizen-id',
      citizen_pan: nomineePan,
      is_citizen_submission: true,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('All nomination pools for this nominee must have signed Form-A uploaded')
  })

  it('succeeds when all active pools for the same nominee PAN have signed Form-A uploaded', async () => {
    const nomineePan = 'ABCDE1234F'
    const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!

    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: nomineePanHash,
      nominee_name: 'John Doe',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.5000',
      apply_button_unlocked: true,
      signed_form_a_doc_id: 'doc-form-a-1',
    })

    mockRepo.findPoolsByPanHash = vi.fn().mockResolvedValue([
      { pool_id: 'pool-1', status: 'THRESHOLD_MET', signed_form_a_doc_id: 'doc-form-a-1' },
      { pool_id: 'pool-2', status: 'THRESHOLD_MET', signed_form_a_doc_id: 'doc-form-a-2' },
    ])

    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.findApplicationsByPanHash!).mockResolvedValue([])
    vi.mocked(mockRepo.createApplication!).mockResolvedValue({
      application_id: 'app-uuid',
      application_code: 'EMP/PRJ001/0002',
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: nomineePanHash,
      nominee_name: 'John Doe',
      state: 'FORM_V_SUBMITTED',
      entry_by: 'citizen-id',
    })
    vi.mocked(mockRepo.updatePoolStatus!).mockResolvedValue()

    const result = await useCase.execute({
      pool_id: 'pool-1',
      actor_id: 'citizen-id',
      citizen_pan: nomineePan,
      is_citizen_submission: true,
    })

    expect(result.isSuccess).toBe(true)
  })
})
