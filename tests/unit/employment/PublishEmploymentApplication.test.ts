import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  PublishEmploymentApplicationUseCase,
  PublishEmploymentApplicationRequest,
} from '@/application/use-cases/employment/PublishEmploymentApplicationUseCase'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { Ok, Fail } from '@/core'
import { POST } from '@/app/api/employment/[id]/publish/route'
import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('PublishEmploymentApplicationUseCase', () => {
  let mockPrisma: any
  let mockTxManager: any
  let mockAdvanceUseCase: any
  let sampleUser: any

  beforeEach(() => {
    vi.clearAllMocks()

    sampleUser = {
      id: 101,
      email: 'gm.lre@easterncoal.gov.in',
      name: 'GM L&RE Officer',
      roles: ['GM_LRE'],
      permissions: ['employment.edit', 'tier.hq_office'],
    }

    mockPrisma = {
      application: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      workflow_freeze: {
        create: vi.fn(),
        findMany: vi.fn(),
      },
    }

    mockTxManager = {
      runInTransaction: vi.fn(async (fn: any) => fn(mockPrisma)),
    }

    mockAdvanceUseCase = {
      execute: vi.fn(),
    }
  })

  it('rejects when applicationId is missing or empty', async () => {
    const useCase = new PublishEmploymentApplicationUseCase({
      txManager: mockTxManager,
      advanceWorkflowUseCase: mockAdvanceUseCase,
    })

    const req: PublishEmploymentApplicationRequest = {
      applicationId: '',
      actorId: '101',
      user: sampleUser,
    }

    const result = await useCase.execute(req)

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('APPLICATION_ID_REQUIRED')
  })

  it('rejects when application does not exist', async () => {
    mockPrisma.application.findUnique.mockResolvedValue(null)

    const useCase = new PublishEmploymentApplicationUseCase({
      txManager: mockTxManager,
      advanceWorkflowUseCase: mockAdvanceUseCase,
    })

    const result = await useCase.execute({
      applicationId: 'non-existent-uuid',
      actorId: '101',
      user: sampleUser,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('EMPLOYMENT_APPLICATION_NOT_FOUND')
  })

  it('rejects when application is not in HQ_SCREENING state (e.g. POOLING, UNIT_VERIFICATION, AREA_VERIFICATION)', async () => {
    mockPrisma.application.findUnique.mockResolvedValue({
      application_id: 'app-123',
      application_code: 'EMP/PRJ/0001',
      state: EMPLOYMENT_STATES.AREA_VERIFICATION,
    })

    const useCase = new PublishEmploymentApplicationUseCase({
      txManager: mockTxManager,
      advanceWorkflowUseCase: mockAdvanceUseCase,
    })

    const result = await useCase.execute({
      applicationId: 'app-123',
      actorId: '101',
      user: sampleUser,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('INVALID_STATE')
    expect(result.error).toContain('HQ_SCREENING')
    expect(mockPrisma.workflow_freeze.create).not.toHaveBeenCalled()
  })

  it('successfully calculates 21-day notice, inserts active workflow freeze, and advances state to WEBSITE_PUBLICATION', async () => {
    const nowSec = 1770000000
    vi.spyOn(Date, 'now').mockReturnValue(nowSec * 1000)

    mockPrisma.application.findUnique.mockResolvedValue({
      application_id: 'app-999',
      application_code: 'EMP/RJ/0042',
      state: EMPLOYMENT_STATES.HQ_SCREENING,
      publication_data: null,
    })

    const mockFreezeId = 'freeze-uuid-777'
    mockPrisma.workflow_freeze.create.mockResolvedValue({
      freeze_id: mockFreezeId,
      entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entity_id: 'app-999',
      freeze_type: 'WEBSITE_PUBLICATION',
      reason: '21-Day Statutory Website Publication Notice',
      status: 'ACTIVE',
      created_ts: BigInt(nowSec),
    })

    mockPrisma.application.update.mockResolvedValue({
      application_id: 'app-999',
      state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
    })

    mockAdvanceUseCase.execute.mockResolvedValue(
      Ok({
        actionId: 'act-1',
        processId: 'proc-1',
        fromState: EMPLOYMENT_STATES.HQ_SCREENING,
        toState: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      })
    )

    const useCase = new PublishEmploymentApplicationUseCase({
      txManager: mockTxManager,
      advanceWorkflowUseCase: mockAdvanceUseCase,
    })

    const result = await useCase.execute({
      applicationId: 'app-999',
      actorId: '101',
      user: sampleUser,
    })

    expect(result.isSuccess).toBe(true)
    const val = result.value!
    expect(val).toBeDefined()
    expect(val.success).toBe(true)
    expect(val.applicationId).toBe('app-999')
    expect(val.freeze_id).toBe(mockFreezeId)

    // Verify 21-day calculation
    const expectedDays = employmentConfig.publicationWindowDays ?? 21
    const expectedEndTs = nowSec + expectedDays * 86400
    expect(val.window_ends_at).toBe(expectedEndTs)

    // Verify disbursement.workflow_freeze insertion
    expect(mockPrisma.workflow_freeze.create).toHaveBeenCalledWith({
      data: {
        freeze_type: employmentConfig.freezeType,
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: 'app-999',
        reason: '21-Day Statutory Website Publication Notice',
        status: 'ACTIVE',
        created_ts: BigInt(nowSec),
      },
    })

    // Verify application publication fields update
    expect(mockPrisma.application.update).toHaveBeenCalledWith({
      where: { application_id: 'app-999' },
      data: expect.objectContaining({
        publication_expires_ts: BigInt(expectedEndTs),
        publication_data: expect.objectContaining({
          freeze_id: mockFreezeId,
          freeze_type: employmentConfig.freezeType,
          window_days: 21,
          start_ts: BigInt(nowSec),
          end_ts: BigInt(expectedEndTs),
          notice_type: '21_DAY_STATUTORY_WEBSITE_NOTICE',
          published_by: '101',
        }),
      }),
    })

    // Verify workflow advancement to WEBSITE_PUBLICATION
    expect(mockAdvanceUseCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        applicationId: 'app-999',
        action: 'PUBLISH_NOTICE',
        toState: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        user: sampleUser,
        meta: expect.objectContaining({
          freeze_id: mockFreezeId,
          window_days: 21,
          start_ts: BigInt(nowSec),
          end_ts: BigInt(expectedEndTs),
          checklistComplete: true,
        }),
      })
    )
  })

  it('supports custom windowDays override (e.g. 30 days)', async () => {
    const nowSec = 1770000000
    vi.spyOn(Date, 'now').mockReturnValue(nowSec * 1000)

    mockPrisma.application.findUnique.mockResolvedValue({
      application_id: 'app-custom-days',
      application_code: 'EMP/RJ/0088',
      state: EMPLOYMENT_STATES.HQ_SCREENING,
    })

    mockPrisma.workflow_freeze.create.mockResolvedValue({
      freeze_id: 'freeze-custom',
    })

    mockPrisma.application.update.mockResolvedValue({})

    mockAdvanceUseCase.execute.mockResolvedValue(
      Ok({
        fromState: EMPLOYMENT_STATES.HQ_SCREENING,
        toState: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      })
    )

    const useCase = new PublishEmploymentApplicationUseCase({
      txManager: mockTxManager,
      advanceWorkflowUseCase: mockAdvanceUseCase,
    })

    const result = await useCase.execute({
      applicationId: 'app-custom-days',
      actorId: '101',
      user: sampleUser,
      windowDays: 30,
    })

    expect(result.isSuccess).toBe(true)
    const expectedEndTs = nowSec + 30 * 86400
    expect(result.value!.window_ends_at).toBe(expectedEndTs)
    expect(result.value!.window_days).toBe(30)
  })

  it('fails if workflow advancement fails', async () => {
    mockPrisma.application.findUnique.mockResolvedValue({
      application_id: 'app-fail',
      state: EMPLOYMENT_STATES.HQ_SCREENING,
    })

    mockPrisma.workflow_freeze.create.mockResolvedValue({
      freeze_id: 'freeze-fail',
    })

    mockPrisma.application.update.mockResolvedValue({})

    mockAdvanceUseCase.execute.mockResolvedValue(
      Fail('CHECKLIST_UNSATISFIED: Mandatory clearance missing')
    )

    const useCase = new PublishEmploymentApplicationUseCase({
      txManager: mockTxManager,
      advanceWorkflowUseCase: mockAdvanceUseCase,
    })

    const result = await useCase.execute({
      applicationId: 'app-fail',
      actorId: '101',
      user: sampleUser,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('CHECKLIST_UNSATISFIED')
  })
})

describe('POST /api/employment/[id]/publish Route', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 403/401 when authorization fails', async () => {
    vi.mocked(authorizeApi).mockResolvedValue({
      success: false,
      response: new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    } as any)

    const req = new NextRequest('http://localhost:3000/api/employment/app-1/publish', {
      method: 'POST',
      body: JSON.stringify({}),
    })

    const res = await POST(req, { params: Promise.resolve({ id: 'app-1' }) })
    expect(res.status).toBe(401)
  })
})
