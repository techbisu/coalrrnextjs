import { describe, it, expect, vi, beforeEach } from 'vitest'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

const mockTx = vi.hoisted(() => ({
  form_i_claim: {
    findFirst: vi.fn(),
  },
  file_attachment: {
    findMany: vi.fn(),
  },
  employment_nominee_pool_contribution: {
    findMany: vi.fn(),
  },
  application: {
    create: vi.fn(),
  },
  employment_nominee_pool: {
    update: vi.fn(),
  },
  process: {
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  outbox_events: {
    create: vi.fn(),
  },
  $queryRawUnsafe: vi.fn(),
}))

const mockDb = vi.hoisted(() => ({
  $transaction: vi.fn(async (fn: (tx: any) => Promise<any>) => fn(mockTx)),
  employment_nominee_pool: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  file_attachment: {
    findMany: vi.fn(),
  },
  application: {
    findMany: vi.fn(),
  },
  entitlement_ledger: {
    findFirst: vi.fn(),
  },
}))

vi.mock('@/lib/db', () => ({
  db: mockDb,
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

describe('Employment DI Wiring Regression (txManager & Container)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Reset globalThis DI cache so employment.di constructs fresh instances against mocked db
    const g = globalThis as Record<string, any>
    delete g.employmentRepository
    delete g.applyEmploymentUseCase
    delete g.publishEmploymentApplicationUseCase
    delete g.transactionManager
  })

  it('wires employment.di applyEmploymentUseCase with a real PrismaTransactionManager and executes inside $transaction', { timeout: 60000 }, async () => {
    const { applyEmploymentUseCase } = await import('@/infrastructure/di/modules/employment.di')

    expect(typeof (applyEmploymentUseCase as any).txManager?.runInTransaction).toBe('function')

    const nomineePan = 'ABCDE1234F'
    const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!
    const poolId = 'e1010001-0000-4000-8000-000000000002'

    mockDb.employment_nominee_pool.findUnique.mockResolvedValue({
      pool_id: poolId,
      proj_cd: '19410141030001',
      status: 'THRESHOLD_MET',
      pooled_acreage: '2.2500',
      apply_button_unlocked: true,
      nominee_pan_hash: nomineePanHash,
      nominee_name: 'Amit Kumar Sharma',
      owner_id: 'owner-001',
      nominee_pool_contribution: [],
      application: null,
      land_owner: null,
      project: { projCd: '19410141030001', projNm: 'Bankola' },
    })
    mockDb.employment_nominee_pool.findMany.mockResolvedValue([
      { pool_id: poolId, status: 'THRESHOLD_MET', application: null },
    ])
    mockDb.file_attachment.findMany.mockResolvedValue([
      { entity_id: poolId, file_id: 'doc-form-a-001' },
    ])
    mockDb.entitlement_ledger.findFirst.mockResolvedValue(null)
    mockDb.application.findMany.mockResolvedValue([])

    mockTx.form_i_claim.findFirst.mockResolvedValue(null)
    mockTx.file_attachment.findMany.mockResolvedValue([
      { entity_id: poolId, file_id: 'doc-form-a-001' },
    ])
    mockTx.$queryRawUnsafe.mockResolvedValue([{ code: 'EMP/19410141030001/0002' }])
    mockTx.application.create.mockResolvedValue({
      application_id: 'app-di-001',
      application_code: 'EMP/19410141030001/0002',
      pool_id: poolId,
      proj_cd: '19410141030001',
      nominee_pan_hash: nomineePanHash,
      nominee_name: 'Amit Kumar Sharma',
      state: 'FORM_V_SUBMITTED',
      entry_by: 'citizen-001',
    })
    mockTx.employment_nominee_pool.update.mockResolvedValue({ pool_id: poolId, status: 'APPLICATION_SUBMITTED' })
    mockTx.process.findFirst.mockResolvedValue(null)
    mockTx.process.create.mockResolvedValue({
      id: 'proc-di-001',
      entity_type: 'employment_application',
      entity_id: 'app-di-001',
      flow_code: 'EMPLOYMENT_APP',
      state: 'FORM_V_SUBMITTED',
      state_entered_at: new Date(),
      created_at: new Date(),
    })
    mockTx.outbox_events.create.mockResolvedValue({ id: 'outbox-001' })

    const result = await applyEmploymentUseCase.execute({
      pool_id: poolId,
      actor_id: 'citizen-001',
      citizen_pan: nomineePan,
      is_citizen_submission: true,
      form_v_data: {
        nominee_name: 'Amit Kumar Sharma',
        nominee_father_name: 'Ramesh Sharma',
        nominee_gender: 'M',
        nominee_dob: '1996-04-10',
        nominee_category: 'General',
        nominee_education: 'Graduate',
        identification_mark_1: 'Scar on left hand',
        nominee_pan: nomineePan,
        nominee_address: 'Bankola, Paschim Bardhaman',
        nominee_phone: '9876543210',
        marital_status: 'Single',
        medical_fitness: true,
      },
      form_vi_data: {
        relationship_with_landloser: 'Family Member',
        never_employed_declaration: true,
        xor_acknowledgment: true,
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.application_code).toBe('EMP/19410141030001/0002')
    expect(result.value?.state).toBe('FORM_V_SUBMITTED')
    expect(mockDb.$transaction).toHaveBeenCalledTimes(1)
    expect(mockTx.employment_nominee_pool.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { pool_id: poolId },
        data: expect.objectContaining({
          status: 'APPLICATION_SUBMITTED',
          updt_by: 'citizen-001',
        }),
      })
    )
  })

  it('synchronously initializes txManager.runInTransaction on AdvanceEmploymentWorkflowUseCase and AttachSignedFormAUseCase when omitted', async () => {
    const { AdvanceEmploymentWorkflowUseCase } = await import(
      '@/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase'
    )
    const { AttachSignedFormAUseCase } = await import(
      '@/application/use-cases/employment/AttachSignedFormAUseCase'
    )

    const advanceUc = new AdvanceEmploymentWorkflowUseCase()
    const attachUc = new AttachSignedFormAUseCase({} as any, {} as any)

    expect(typeof (advanceUc as any).txManager?.runInTransaction).toBe('function')
    expect(typeof (attachUc as any).txManager?.runInTransaction).toBe('function')
  })

  it('ignores stale globalThis.applyEmploymentUseCase / globalThis.transactionManager across dev HMR reloads', async () => {
    const g = globalThis as Record<string, any>
    g.transactionManager = { broken: true }
    g.applyEmploymentUseCase = { txManager: Promise.resolve({}) }

    vi.resetModules()
    const { applyEmploymentUseCase } = await import('@/infrastructure/di/modules/employment.di')

    expect(typeof (applyEmploymentUseCase as any).txManager?.runInTransaction).toBe('function')
  })
})
