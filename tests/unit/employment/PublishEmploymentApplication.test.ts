import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  PublishEmploymentApplicationUseCase,
  PublishEmploymentApplicationRequest,
} from '@/application/use-cases/employment/PublishEmploymentApplicationUseCase'
import { EMPLOYMENT_STATES, employmentFlow } from '@/core/workflow/flows/employment.flow'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import { Ok, Fail } from '@/core'
import { POST } from '@/app/api/employment/[id]/publish/route'
import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { EventBus } from '@/core/notifications/EventBus'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { WorkflowFreezeService } from '@/core/workflow/services/WorkflowFreezeService'
import { PrismaWorkflowFreezeRepository } from '@/infrastructure/persistence/repositories/PrismaWorkflowFreezeRepository'
import { handleEmploymentTransition, employmentPlugin, employmentGuards } from '@/modules/employment/workflow'
import { CheckApplicationGatesUseCase } from '@/application/use-cases/employment/CheckApplicationGatesUseCase'
import { employmentPublicationSweepJob } from '@/core/jobs/handlers/employmentPublicationSweep.job'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import { db } from '@/lib/db'

const {
  mockDocInstanceRepo,
  mockDocTemplateRepo,
  mockResolverRegistry,
  mockRunLeasedGen,
} = vi.hoisted(() => ({
  mockDocInstanceRepo: {
    findLatestByTemplateAndApplication: vi.fn(),
    create: vi.fn(),
    findById: vi.fn(),
  },
  mockDocTemplateRepo: {
    findSignatureRules: vi.fn(),
  },
  mockResolverRegistry: {
    getResolver: vi.fn(),
  },
  mockRunLeasedGen: {
    execute: vi.fn(),
  },
}))

vi.mock('@/infrastructure/di/modules/document-engine.di', () => ({
  documentInstanceRepository: mockDocInstanceRepo,
  documentTemplateRepository: mockDocTemplateRepo,
  resolverRegistry: mockResolverRegistry,
  runLeasedDocumentGenerationUseCase: mockRunLeasedGen,
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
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

describe('PublishEmploymentApplicationUseCase', () => {
  let mockPrisma: any
  let mockTxManager: any
  let mockAdvanceUseCase: any
  let sampleUser: any

  beforeEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()

    mockDocInstanceRepo.findLatestByTemplateAndApplication.mockResolvedValue(null)
    mockDocInstanceRepo.create.mockResolvedValue({ document_instance_id: 'doc-inst-default' })
    mockDocInstanceRepo.findById.mockResolvedValue({ document_instance_id: 'doc-inst-default', pdf_file_id: null })
    mockDocTemplateRepo.findSignatureRules.mockResolvedValue([])
    mockResolverRegistry.getResolver.mockReturnValue({
      resolve: vi.fn().mockResolvedValue({ fields: {}, tables: {} }),
    })
    mockRunLeasedGen.execute.mockResolvedValue(
      Ok({ status: 'COMPLETED', fileId: 'docx-1', pdfFileId: 'pdf-1' })
    )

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
    vi.restoreAllMocks()
    vi.clearAllMocks()

    mockDocInstanceRepo.findLatestByTemplateAndApplication.mockResolvedValue(null)
    mockDocInstanceRepo.create.mockResolvedValue({ document_instance_id: 'doc-inst-default' })
    mockDocInstanceRepo.findById.mockResolvedValue({ document_instance_id: 'doc-inst-default', pdf_file_id: null })
    mockDocTemplateRepo.findSignatureRules.mockResolvedValue([])
    mockResolverRegistry.getResolver.mockReturnValue({
      resolve: vi.fn().mockResolvedValue({ fields: {}, tables: {} }),
    })
    mockRunLeasedGen.execute.mockResolvedValue(
      Ok({ status: 'COMPLETED', fileId: 'docx-1', pdfFileId: 'pdf-1' })
    )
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

describe('Phase 20-02 — Spine Publish Bypass Closure, FORM_XIV Auto-Gen & Freeze Lock', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()

    mockDocInstanceRepo.findLatestByTemplateAndApplication.mockResolvedValue(null)
    mockDocInstanceRepo.create.mockResolvedValue({ document_instance_id: 'doc-form-xiv-1' })
    mockDocInstanceRepo.findById.mockResolvedValue({
      document_instance_id: 'doc-form-xiv-1',
      pdf_file_id: 'pdf-form-xiv-1',
    })
    mockDocTemplateRepo.findSignatureRules.mockResolvedValue([])
    mockResolverRegistry.getResolver.mockReturnValue({
      resolve: vi.fn().mockResolvedValue({ fields: { NomineeName: 'Ramesh' }, tables: {} }),
    })
    mockRunLeasedGen.execute.mockResolvedValue(
      Ok({ status: 'COMPLETED', fileId: 'docx-form-xiv-1', pdfFileId: 'pdf-form-xiv-1' })
    )
  })

  it('handleEmploymentTransition on WEBSITE_PUBLICATION creates workflow_freeze, updates publication_expires_ts, triggers FORM_XIV via docx-engine, and emits EMPLOYMENT_NOTICE_PUBLISHED', async () => {
    const nowSec = 1770000000
    vi.spyOn(Date, 'now').mockReturnValue(nowSec * 1000)

    const freezes: any[] = []
    const mockTx: any = {
      workflow_freeze: {
        findMany: vi.fn(async () => freezes.filter((f) => f.status === 'ACTIVE')),
        create: vi.fn(async ({ data }: any) => {
          const rec = { freeze_id: `frz-${freezes.length + 1}`, ...data }
          freezes.push(rec)
          return rec
        }),
      },
      application: {
        findUnique: vi.fn(async () => ({
          application_id: 'app-spine-pub-1',
          publication_data: { prior_note: 'ok' },
        })),
        update: vi.fn(async () => ({ application_id: 'app-spine-pub-1', state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION })),
      },
    }

    const actionDTO: any = {
      id: 'act-pub-1',
      processId: 'proc-pub-1',
      entityId: 'app-spine-pub-1',
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      action: 'PUBLISH_NOTICE',
      fromState: EMPLOYMENT_STATES.HQ_SCREENING,
      toState: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      actorId: 302,
      justification: 'Publishing 21-day statutory website notice for employment.',
      recommendation: null,
      inReplyTo: null,
      meta: {},
      createdAt: new Date(nowSec * 1000),
    }

    await handleEmploymentTransition(actionDTO, mockTx)

    // 1. Freeze created
    expect(mockTx.workflow_freeze.create).toHaveBeenCalledTimes(1)
    expect(freezes[0]).toMatchObject({
      entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entity_id: 'app-spine-pub-1',
      freeze_type: employmentConfig.freezeType,
      status: 'ACTIVE',
      created_ts: BigInt(nowSec),
    })

    // 2. FORM_XIV generated via docx-engine
    expect(mockDocInstanceRepo.findLatestByTemplateAndApplication).toHaveBeenCalledWith(
      DOCUMENT_TEMPLATES.FORM_XIV,
      'app-spine-pub-1'
    )
    expect(mockDocInstanceRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        template_code: DOCUMENT_TEMPLATES.FORM_XIV,
        application_id: 'app-spine-pub-1',
        flow_code: MODULE_CODES.EMPLOYMENT_APP,
        state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      })
    )
    expect(mockRunLeasedGen.execute).toHaveBeenCalledWith({
      instanceId: 'doc-form-xiv-1',
      allowRegeneration: true,
    })

    // 3. Application updated with publication_expires_ts = startTs + 21 * 86400 & form_xiv_pdf_file_id
    const expectedEndTs = nowSec + 21 * 86400
    expect(mockTx.application.update).toHaveBeenCalledWith({
      where: { application_id: 'app-spine-pub-1' },
      data: expect.objectContaining({
        state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        publication_expires_ts: BigInt(expectedEndTs),
        publication_data: expect.objectContaining({
          prior_note: 'ok',
          freeze_id: 'frz-1',
          window_days: 21,
          start_ts: nowSec,
          end_ts: expectedEndTs,
          form_xiv_pdf_file_id: 'pdf-form-xiv-1',
          form_xiv_instance_id: 'doc-form-xiv-1',
        }),
      }),
    })

    // 4. Event emitted
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: employmentConfig.eventTypes.PUBLISHED,
        module: MODULE_CODES.EMPLOYMENT_APP,
        entity_id: 'app-spine-pub-1',
      }),
      mockTx
    )
  })

  it('skips duplicate FORM_XIV generation when existing instance already has pdf_file_id', async () => {
    mockDocInstanceRepo.findLatestByTemplateAndApplication.mockResolvedValue({
      document_instance_id: 'doc-existing-xiv',
      pdf_file_id: 'pdf-existing-xiv',
    })

    const mockTx: any = {
      workflow_freeze: {
        findMany: vi.fn(async () => [
          {
            freeze_id: 'frz-existing',
            freeze_type: employmentConfig.freezeType,
            status: 'ACTIVE',
          },
        ]),
        create: vi.fn(),
      },
      application: {
        findUnique: vi.fn(async () => ({ application_id: 'app-dup-1', publication_data: null })),
        update: vi.fn(async () => ({})),
      },
    }

    await handleEmploymentTransition(
      {
        id: 'act-2',
        processId: 'proc-2',
        entityId: 'app-dup-1',
        action: 'PUBLISH_NOTICE',
        fromState: EMPLOYMENT_STATES.HQ_SCREENING,
        toState: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        actorId: 302,
        justification: 'Idempotent publish notice transition check.',
        recommendation: null,
        inReplyTo: null,
        meta: {},
        createdAt: new Date(),
      },
      mockTx
    )

    expect(mockTx.workflow_freeze.create).not.toHaveBeenCalled()
    expect(mockDocInstanceRepo.create).not.toHaveBeenCalled()
    expect(mockRunLeasedGen.execute).not.toHaveBeenCalled()
    expect(mockTx.application.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          publication_data: expect.objectContaining({
            freeze_id: 'frz-existing',
            form_xiv_pdf_file_id: 'pdf-existing-xiv',
            form_xiv_instance_id: 'doc-existing-xiv',
          }),
        }),
      })
    )
  })

  it('PublishEmploymentApplicationUseCase delegates to Spine inside ONE transaction without duplicate freeze creation and returns form_xiv_pdf_file_id', async () => {
    const nowSec = 1770000000
    vi.spyOn(Date, 'now').mockReturnValue(nowSec * 1000)

    const freezes: any[] = []
    const processes = new Map<string, any>([
      [
        'proc-unified-1',
        {
          id: 'proc-unified-1',
          entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entity_id: 'app-unified-1',
          flow_code: MODULE_CODES.EMPLOYMENT_APP,
          state: EMPLOYMENT_STATES.HQ_SCREENING,
          claimed_by: null,
          state_entered_at: new Date(),
          created_at: new Date(),
        },
      ],
    ])

    const appRecord: any = {
      application_id: 'app-unified-1',
      application_code: 'EMP/KOC/001',
      state: EMPLOYMENT_STATES.HQ_SCREENING,
      publication_data: null,
      publication_expires_ts: null,
    }

    const mockClient: any = {
      process: {
        findFirst: vi.fn(async () => processes.get('proc-unified-1')),
        findUnique: vi.fn(async ({ where }: any) => processes.get(where.id) ?? null),
        update: vi.fn(async ({ where, data }: any) => {
          const updated = { ...processes.get(where.id), ...data }
          processes.set(where.id, updated)
          return updated
        }),
      },
      workflow_action: {
        create: vi.fn(async ({ data }: any) => ({ id: 'act-uni-1', ...data, created_at: new Date() })),
        findFirst: vi.fn(async () => null),
      },
      workflow_freeze: {
        findMany: vi.fn(async () => freezes.filter((f) => f.status === 'ACTIVE')),
        create: vi.fn(async ({ data }: any) => {
          const created = { freeze_id: `frz-uni-${freezes.length + 1}`, ...data }
          freezes.push(created)
          return created
        }),
      },
      application: {
        findFirst: vi.fn(async () => appRecord),
        findUnique: vi.fn(async () => appRecord),
        update: vi.fn(async ({ data }: any) => {
          Object.assign(appRecord, data)
          return appRecord
        }),
      },
      grievance: { findMany: vi.fn(async () => []) },
      $queryRaw: vi.fn(async () => [processes.get('proc-unified-1')]),
    }

    const mockTxManager = {
      runInTransaction: vi.fn(async (fn: any) => fn(mockClient)),
    }

    const freezeService = new WorkflowFreezeService(new PrismaWorkflowFreezeRepository())
    const testPlugin = {
      ...employmentPlugin,
      guards: {
        ...employmentPlugin.guards,
        checklistComplete: vi.fn().mockResolvedValue({ passed: true }),
        screeningCommitteeCleared: vi.fn().mockResolvedValue({ passed: true }),
        boardSanctionsCleared: vi.fn().mockResolvedValue({ passed: true }),
        gazettePublished: vi.fn().mockResolvedValue({ passed: true }),
      },
    }

    const spine = new WorkflowSpineEngine({
      prisma: mockClient,
      transactionManager: mockTxManager as any,
      flows: { [MODULE_CODES.EMPLOYMENT_APP]: employmentFlow },
      plugins: [testPlugin],
      freezeService,
    })

    const ensureFormXivSpy = vi.fn().mockResolvedValue({
      instanceId: 'doc-xiv-unified',
      pdfFileId: 'pdf-xiv-unified',
    })

    const useCase = new PublishEmploymentApplicationUseCase({
      spine,
      freezeService,
      txManager: mockTxManager as any,
      ensureFormXivGenerated: ensureFormXivSpy,
    })

    const result = await useCase.execute({
      applicationId: 'app-unified-1',
      actorId: '302',
      user: {
        id: 302,
        email: 'gm@coalrr.gov.in',
        name: 'GM LRE',
        roles: ['GM_LRE'],
        permissions: ['employment.publish', 'tier.hq_office'],
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(mockTxManager.runInTransaction).toHaveBeenCalledTimes(1)
    expect(mockClient.workflow_freeze.create).toHaveBeenCalledTimes(1)
    expect(freezes).toHaveLength(1)
    expect(result.value?.freeze_id).toBe('frz-uni-1')
    expect(result.value?.form_xiv_pdf_file_id).toBe('pdf-xiv-unified')
    expect(result.value?.form_xiv_instance_id).toBe('doc-xiv-unified')
    expect(appRecord.state).toBe(EMPLOYMENT_STATES.WEBSITE_PUBLICATION)
    expect(ensureFormXivSpy).toHaveBeenCalledTimes(1)

    // Idempotent second call returns existing freeze without creating a duplicate
    const secondResult = await useCase.execute({
      applicationId: 'app-unified-1',
      actorId: '302',
      user: {
        id: 302,
        email: 'gm@coalrr.gov.in',
        name: 'GM LRE',
        roles: ['GM_LRE'],
        permissions: ['employment.publish', 'tier.hq_office'],
      },
    })
    expect(secondResult.isSuccess).toBe(true)
    expect(secondResult.value?.freeze_id).toBe('frz-uni-1')
    expect(mockClient.workflow_freeze.create).toHaveBeenCalledTimes(1)
  })

  it('CheckApplicationGatesUseCase Gate 4 passes post-21-day window when zero unresolved grievances exist and fails when grievance is OPEN', async () => {
    const startTs = 1770000000
    vi.spyOn(Date, 'now').mockReturnValue((startTs + 22 * 86400) * 1000)

    const mockEmpRepo: any = {
      findApplicationById: vi.fn().mockResolvedValue({
        application_id: 'app-gate4-1',
        application_code: 'EMP/G4/1',
        proj_cd: 'PROJ-1',
        pool_id: 'pool-g4-1',
        state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        nominee_pan_hash: 'pan-hash-1',
        nominee_gender: 'M',
        publication_expires_ts: BigInt(startTs + 21 * 86400),
        nominee_pool: {
          pool_id: 'pool-g4-1',
          status: 'APPLICATION_SUBMITTED',
          pooled_acreage: '2.5000',
          nominee_pool_contribution: [{ id: 'c1', status: 'ACTIVE', form_i_claim_id: 'claim-g4-1' }],
        },
      }),
      getProjectByCode: vi.fn().mockResolvedValue({ projCd: 'PROJ-1', totalEmpSanctioned: 5 }),
      getActiveFreezesForEntity: vi.fn().mockResolvedValue([
        { freeze_id: 'frz-g4-1', freeze_type: employmentConfig.freezeType, status: 'ACTIVE' },
      ]),
      getExistingJobConsumption: vi.fn().mockResolvedValue(null),
      countConsumedJobsForProject: vi.fn().mockResolvedValue(0),
      getUnpossessedPlots: vi.fn().mockResolvedValue([]),
    }

    const grievances: any[] = []
    const mockTx: any = {
      grievance: {
        findMany: vi.fn(async () => [...grievances]),
      },
      manual_milestone: { findFirst: vi.fn(async () => ({ id: 'ms-1', outcome: 'COMPLETED' })) },
      file_attachment: { findMany: vi.fn(async () => [{ entity_id: 'c1', file_id: 'fa-1' }]) },
      employment_nominee_pool_contribution: {
        findMany: vi.fn(async () => [{ id: 'c1', status: 'ACTIVE', form_i_claim_id: 'claim-g4-1' }]),
      },
    }

    const gatesUc = new CheckApplicationGatesUseCase(mockEmpRepo)

    // 1. Zero grievances + elapsed window -> Gate 4 PASSED even while freeze row is still ACTIVE
    const passRes = await gatesUc.execute({ applicationId: 'app-gate4-1', tx: mockTx })
    expect(passRes.isSuccess).toBe(true)
    const gate4Pass = passRes.value!.gates.find((g) => g.gate_no === 4)
    expect(gate4Pass?.status).toBe('PASSED')
    expect(gate4Pass?.message).toContain('ready for appointment')

    // 2. Open grievance linked to contributing claim -> Gate 4 FAILED
    grievances.push({
      id: 'grv-g4-1',
      claim_id: 'claim-g4-1',
      capa_status: 'OPEN',
      resolved_at: null,
    })
    const failRes = await gatesUc.execute({ applicationId: 'app-gate4-1', tx: mockTx })
    expect(failRes.isSuccess).toBe(true)
    const gate4Fail = failRes.value!.gates.find((g) => g.gate_no === 4)
    expect(gate4Fail?.status).toBe('FAILED')
    expect(gate4Fail?.message).toContain('unresolved public objection grievance')
  })

  it('employmentPublicationSweepJob uses nowEpoch(), skips clearing on OPEN capa_status grievance, and clears when resolved', async () => {
    const startTs = 1770000000
    vi.spyOn(Date, 'now').mockReturnValue((startTs + 22 * 86400) * 1000)

    const freezes = [
      {
        freeze_id: 'frz-sweep-blocked',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: 'app-sweep-blocked',
        freeze_type: employmentConfig.freezeType,
        status: 'ACTIVE',
        created_ts: BigInt(startTs),
      },
      {
        freeze_id: 'frz-sweep-clear',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: 'app-sweep-clear',
        freeze_type: employmentConfig.freezeType,
        status: 'ACTIVE',
        created_ts: BigInt(startTs),
      },
    ]

    vi.spyOn(PrismaTransactionManager.prototype, 'runInTransaction').mockImplementation(
      async (fn: any) => fn(db)
    )
    vi.spyOn(db.workflow_freeze, 'findMany').mockResolvedValue(freezes as any)
    const updateFreezeSpy = vi.spyOn(db.workflow_freeze, 'update').mockImplementation((async ({ where, data }: any) => {
      const idx = freezes.findIndex((f) => f.freeze_id === where.freeze_id)
      if (idx >= 0) Object.assign(freezes[idx], data)
      return freezes[idx] as any
    }) as any)

    vi.spyOn(db.application, 'findUnique').mockImplementation((async ({ where }: any) => {
      if (where.application_id === 'app-sweep-blocked') {
        return {
          application_id: 'app-sweep-blocked',
          pool_id: 'pool-blocked',
          publication_expires_ts: BigInt(startTs + 21 * 86400),
          publication_data: {},
          nominee_pool: {
            nominee_pool_contribution: [
              { form_i_claim_id: 'claim-blocked', share_register: null },
            ],
          },
        } as any
      }
      return {
        application_id: 'app-sweep-clear',
        pool_id: 'pool-clear',
        publication_expires_ts: BigInt(startTs + 21 * 86400),
        publication_data: { prior: true },
        nominee_pool: {
          nominee_pool_contribution: [
            { form_i_claim_id: 'claim-clear', share_register: null },
          ],
        },
      } as any
    }) as any)
    const updateAppSpy = vi.spyOn(db.application, 'update').mockResolvedValue({} as any)

    vi.spyOn(db.grievance, 'findMany').mockImplementation((async ({ where }: any) => {
      const ors = where?.OR ?? []
      const isBlocked = ors.some(
        (cond: any) =>
          cond.related_id === 'app-sweep-blocked' ||
          cond.claim_id?.in?.includes('claim-blocked')
      )
      if (isBlocked) {
        return [
          {
            id: 'grv-open-1',
            claim_id: 'claim-blocked',
            capa_status: 'OPEN',
            resolved_at: null,
          },
        ] as any
      }
      return []
    }) as any)

    const sweepRes = await employmentPublicationSweepJob()

    expect(sweepRes.isSuccess).toBe(true)
    expect(sweepRes.value?.swept_count).toBe(1)
    expect(sweepRes.value?.cleared_application_ids).toEqual(['app-sweep-clear'])
    expect(sweepRes.value?.blocked_by_grievance_ids).toEqual(['app-sweep-blocked'])

    expect(updateFreezeSpy).toHaveBeenCalledTimes(1)
    expect(updateFreezeSpy).toHaveBeenCalledWith({
      where: { freeze_id: 'frz-sweep-clear' },
      data: expect.objectContaining({
        status: 'CLEARED',
        cleared_ts: BigInt(startTs + 22 * 86400),
      }),
    })
    expect(updateAppSpy).toHaveBeenCalledTimes(1)
    expect(updateAppSpy).toHaveBeenCalledWith({
      where: { application_id: 'app-sweep-clear' },
      data: expect.objectContaining({
        publication_data: expect.objectContaining({
          prior: true,
          publication_cleared: true,
          window_cleared_ts: startTs + 22 * 86400,
        }),
        updt_ts: BigInt(startTs + 22 * 86400),
      }),
    })
  })
})
