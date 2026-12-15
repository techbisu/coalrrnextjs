import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ApplyEmploymentUseCase } from '@/application/use-cases/employment/ApplyEmploymentUseCase'
import { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'

import { ITransactionManager } from '@/core/database/ITransactionManager'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'

const { mockGeneratePdf, mockUploadExecute } = vi.hoisted(() => ({
  mockGeneratePdf: vi.fn(),
  mockUploadExecute: vi.fn(),
}))

vi.mock('@/modules/employment/application/services/NomineeAcknowledgmentPdfService', () => ({
  NomineeAcknowledgmentPdfService: {
    generate: mockGeneratePdf,
  },
}))

vi.mock('@/infrastructure/di/modules/file.di', () => ({
  uploadFileUseCase: {
    execute: mockUploadExecute,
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
  },
}))

describe('ApplyEmploymentUseCase', () => {
  let useCase: ApplyEmploymentUseCase
  let mockRepo: Partial<IEmploymentRepository>
  let mockTx: any
  let mockTxManager: ITransactionManager
  let mockSpine: WorkflowSpineEngine

  beforeEach(() => {
    vi.clearAllMocks()
    mockGeneratePdf.mockResolvedValue(Buffer.from('%PDF-1.4-mock'))
    mockUploadExecute.mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: { id: 'ack-file-1' },
    })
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
        findMany: vi.fn().mockImplementation(async ({ where }: any) => {
          const pid = where?.pool_id || 'pool-1'
          return [{ id: `contrib-${pid}`, status: 'ACTIVE' }]
        }),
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
    expect(result.value).toEqual({ ...mockApp, acknowledgment_file_id: 'ack-file-1' })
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
    mockTx.file_attachment.findMany.mockResolvedValue([])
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
    expect(result.value).toEqual({ ...mockCreatedApp, acknowledgment_file_id: 'ack-file-1' })
    expect(mockRepo.createApplication).toHaveBeenCalled()
    expect(mockRepo.updatePoolStatus).toHaveBeenCalledWith('pool-1', 'APPLICATION_SUBMITTED', 'citizen-id', mockTx)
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
    mockTx.file_attachment.findMany.mockImplementation(async ({ where }: any) => {
      const ids: string[] = where?.entity_id?.in ?? []
      return ids.includes('pool-1') ? [{ entity_id: 'pool-1', file_id: 'doc-form-a-1' }] : []
    })

    const result = await useCase.execute({
      pool_id: 'pool-1',
      actor_id: 'citizen-id',
      citizen_pan: nomineePan,
      is_citizen_submission: true,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('All nomination pools for this nominee must have signed Form-A uploaded')
  })

  it('fails if another multi-owner pool for the same nominee PAN has partial Form-A attachments even when signed_form_a_doc_id is set', async () => {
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
      { pool_id: 'pool-2', status: 'THRESHOLD_MET', signed_form_a_doc_id: 'doc-form-a-partial' },
    ])

    mockTx.employment_nominee_pool_contribution.findMany.mockImplementation(async ({ where }: any) => {
      if (where?.pool_id === 'pool-2') {
        return [
          { id: 'contrib-2a', status: 'ACTIVE' },
          { id: 'contrib-2b', status: 'ACTIVE' },
        ]
      }
      return [{ id: 'contrib-pool-1', status: 'ACTIVE' }]
    })
    mockTx.file_attachment.findMany.mockImplementation(async ({ where }: any) => {
      const ids: string[] = where?.entity_id?.in ?? []
      const rows: Array<{ entity_id: string; file_id: string }> = []
      if (ids.includes('pool-1')) rows.push({ entity_id: 'pool-1', file_id: 'doc-form-a-1' })
      if (ids.includes('contrib-2a')) rows.push({ entity_id: 'contrib-2a', file_id: 'doc-form-a-2a' })
      return rows
    })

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
    mockTx.file_attachment.findMany.mockImplementation(async ({ where }: any) => {
      const ids: string[] = where?.entity_id?.in ?? []
      const rows: Array<{ entity_id: string; file_id: string }> = []
      if (ids.includes('pool-1')) rows.push({ entity_id: 'pool-1', file_id: 'doc-form-a-1' })
      if (ids.includes('pool-2')) rows.push({ entity_id: 'pool-2', file_id: 'doc-form-a-2' })
      return rows
    })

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

  it('archives Nominee Acknowledgment PDF via NomineeAcknowledgmentPdfService and uploadFileUseCase after tx and returns acknowledgment_file_id', async () => {
    const nomineePan = 'ABCDE1234F'
    const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!
    const pdfBuf = Buffer.from('%PDF-1.4-acknowledgment')
    mockGeneratePdf.mockResolvedValueOnce(pdfBuf)
    mockUploadExecute.mockResolvedValueOnce({
      isSuccess: true,
      isFailure: false,
      value: { id: 'ack-archive-999' },
    })

    vi.mocked(mockRepo.findPoolById!).mockResolvedValue({
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      project: { projNm: 'Kottadih OCP' },
      nominee_pan_hash: nomineePanHash,
      nominee_name: 'John Doe',
      owner_id: 'owner-1',
      land_owner: { full_name: 'Richard Doe' },
      relationship_with_landloser: 'Son',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.5000',
      threshold_met: true,
      apply_button_unlocked: true,
      signed_form_a_doc_id: 'doc-form-a-1',
      nominee_pool_contribution: [
        {
          id: 'c-1',
          share_acres: '2.5000',
          share_reg_id: 'sr-1',
          share_register: { mouza: 'Pandaveswar', plot_id: '501' },
        },
      ],
    })
    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.findApplicationsByPanHash!).mockResolvedValue([])
    vi.mocked(mockRepo.createApplication!).mockResolvedValue({
      application_id: 'app-ack-1',
      application_code: 'EMP/PRJ001/0099',
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: nomineePanHash,
      nominee_owner_id: 'owner-1',
      nominee_name: 'John Doe',
      state: 'SIGNED_COPY_PENDING',
      entry_by: 'citizen-id',
      entry_ts: 1763636400,
    })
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
        nominee_address: 'Village A',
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
    expect(result.value?.acknowledgment_file_id).toBe('ack-archive-999')
    expect(mockGeneratePdf).toHaveBeenCalledTimes(1)
    expect(mockGeneratePdf).toHaveBeenCalledWith(
      expect.objectContaining({
        applicationId: 'app-ack-1',
        applicationCode: 'EMP/PRJ001/0099',
        poolId: 'pool-1',
        acknowledgmentNumber: 'ACK-EMP_PRJ001_0099',
        candidate: expect.objectContaining({
          name: 'John Doe',
          fatherGuardianName: 'Richard Doe',
        }),
        pooling: expect.objectContaining({
          projectName: 'Kottadih OCP',
          projCd: 'PRJ001',
          totalPooledAcreage: 2.5,
          quotaThresholdMet: true,
        }),
      })
    )
    expect(mockUploadExecute).toHaveBeenCalledWith(
      expect.objectContaining({
        buffer: pdfBuf,
        mimeType: 'application/pdf',
        sizeBytes: pdfBuf.length,
        ownerId: 'owner-1',
        entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entityId: 'app-ack-1',
        module: MODULE_CODES.EMPLOYMENT_APP,
      })
    )
  })

  it('remains non-blocking if acknowledgment PDF generation throws after transaction succeeds', async () => {
    mockGeneratePdf.mockRejectedValueOnce(new Error('Chromium unavailable'))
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
      nominee_pan_hash: 'pan-hash-1',
      nominee_name: 'John Doe',
      state: 'SIGNED_COPY_PENDING',
      entry_by: 'user-1',
    }
    vi.mocked(mockRepo.createApplication!).mockResolvedValue(mockApp)

    const result = await useCase.execute({ pool_id: 'pool-1', actor_id: 'user-1' })

    expect(result.isSuccess).toBe(true)
    expect(result.value).toEqual(mockApp)
    expect(mockUploadExecute).not.toHaveBeenCalled()
  })
})
