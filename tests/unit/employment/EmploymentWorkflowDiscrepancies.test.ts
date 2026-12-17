/**
 * tests/unit/employment/EmploymentWorkflowDiscrepancies.test.ts
 *
 * Dedicated verification suite for the 3 Employment Workflow Pipeline fixes:
 * 1. onTransition lifecycle hook in employmentPlugin (synchronizes application.state).
 * 2. Entity type consistency in PublishEmploymentApplicationUseCase (CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION).
 * 3. Process table synchronization on ApplyEmploymentUseCase & state preservation during lazy creation in CheckReadinessUseCase.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { employmentPlugin, handleEmploymentTransition } from '@/modules/employment/workflow'
import { PublishEmploymentApplicationUseCase } from '@/application/use-cases/employment/PublishEmploymentApplicationUseCase'
import { ApplyEmploymentUseCase } from '@/application/use-cases/employment/ApplyEmploymentUseCase'
import { CheckReadinessUseCase } from '@/application/use-cases/workflow/spine/CheckReadinessUseCase'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { employmentFlow, EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { employmentConfig } from '@/core/config/employment.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { Ok } from '@/core'

vi.mock('@/core/checklist/services/ChecklistVerificationService', () => ({
  checklistVerificationService: {
    verifyMandatoryItems: vi.fn().mockResolvedValue({ isSatisfied: true, missingRules: [] }),
  },
}))

vi.mock('@/core/workflow/guards/ChecklistFullySatisfiedGuard', () => ({
  checklistFullySatisfiedGuard: {
    checkPhaseChecklistRequirement: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: true }),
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

vi.mock('@/lib/db', () => ({
  db: {
    process: {
      findFirst: vi.fn().mockResolvedValue(null),
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation(async ({ data }: any) => ({
        id: 'proc-mock-id',
        ...data,
        claimed_by: null,
        pending_review: null,
        state_entered_at: new Date(),
        created_at: new Date(),
      })),
      update: vi.fn().mockImplementation(async ({ data }: any) => ({
        id: 'proc-mock-id',
        ...data,
      })),
    },
    workflow_action: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockImplementation(async ({ data }: any) => ({
        id: 'act-mock-id',
        ...data,
        created_at: new Date(),
      })),
    },
    application: {
      findUnique: vi.fn().mockResolvedValue(null),
      update: vi.fn().mockResolvedValue({}),
    },
    manual_milestone: {
      create: vi.fn().mockResolvedValue({ id: 'ms-1' }),
      findMany: vi.fn().mockResolvedValue([]),
    },
    workflow_freeze: {
      create: vi.fn().mockResolvedValue({ freeze_id: 'fr-1' }),
      findMany: vi.fn().mockResolvedValue([]),
    },
    checklist_requirement_rule: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    checklist_submission: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    entity_flag: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    outbox_events: {
      create: vi.fn().mockResolvedValue({ id: 'evt-1' }),
    },
  },
}))

describe('Employment Workflow Pipeline Discrepancy Fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. onTransition Lifecycle Hook in employmentPlugin', () => {
    it('registers onTransition handler on employmentPlugin export', () => {
      expect(employmentPlugin).toBeDefined()
      expect(employmentPlugin.flowCode).toBe('EMPLOYMENT_APP')
      expect(typeof employmentPlugin.onTransition).toBe('function')
    })

    it('handleEmploymentTransition updates client.application with state, updt_ts, and updt_by', async () => {
      const mockClient = {
        application: {
          update: vi.fn().mockResolvedValue({}),
        },
        process: {
          findUnique: vi.fn().mockResolvedValue({ entity_id: 'app-uuid-123' }),
        },
        manual_milestone: {
          create: vi.fn().mockResolvedValue({}),
        },
      }

      const actionDTO = {
        id: 'act-1',
        processId: 'proc-1',
        entityId: 'app-uuid-123',
        action: 'FORWARD',
        fromState: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
        toState: EMPLOYMENT_STATES.ACCEPTED,
        actorId: 42,
        justification: 'Threshold verified by surveyor',
        recommendation: null,
        inReplyTo: null,
        meta: null,
        createdAt: new Date(),
      }

      await handleEmploymentTransition(actionDTO, mockClient)

      expect(mockClient.application.update).toHaveBeenCalledWith({
        where: { application_id: 'app-uuid-123' },
        data: expect.objectContaining({
          state: EMPLOYMENT_STATES.ACCEPTED,
          updt_by: '42',
          updt_ts: expect.any(BigInt),
        }),
      })
    })

    it('handleEmploymentTransition creates manual_milestone on APPOINTED terminal state', async () => {
      const mockClient = {
        application: {
          update: vi.fn().mockResolvedValue({}),
        },
        manual_milestone: {
          create: vi.fn().mockResolvedValue({}),
        },
      }

      const actionDTO = {
        id: 'act-2',
        processId: 'proc-2',
        entityId: 'app-uuid-456',
        action: 'APPOINT',
        fromState: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        toState: EMPLOYMENT_STATES.APPOINTED,
        actorId: 101,
        justification: 'Appointment sanctioned by competent authority',
        recommendation: null,
        inReplyTo: null,
        meta: { job_serial_code: 'JOB/PRJ/0007' },
        createdAt: new Date(),
      }

      await handleEmploymentTransition(actionDTO, mockClient)

      expect(mockClient.application.update).toHaveBeenCalledWith({
        where: { application_id: 'app-uuid-456' },
        data: expect.objectContaining({
          state: EMPLOYMENT_STATES.APPOINTED,
          job_serial_code: 'JOB/PRJ/0007',
          updt_by: '101',
          updt_ts: expect.any(BigInt),
        }),
      })

      expect(mockClient.manual_milestone.create).toHaveBeenCalledWith({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entity_id: 'app-uuid-456',
          milestone_type: 'APPOINTED',
          outcome: 'ACHIEVED',
          reference_no: 'JOB/PRJ/0007',
          entry_by: '101',
        },
      })
    })

    it('triggers employmentPlugin.onTransition automatically when engine.route() routes an EMPLOYMENT_APP process', async () => {
      const mockAppUpdate = vi.fn().mockResolvedValue({})
      const mockTxClient: any = {
        process: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'proc-emp-1',
            entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            entity_id: 'app-target-777',
            flow_code: 'EMPLOYMENT_APP',
            state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
            claimed_by: null,
            pending_review: null,
          }),
          update: vi.fn().mockResolvedValue({
            id: 'proc-emp-1',
            state: EMPLOYMENT_STATES.ACCEPTED,
          }),
        },
        workflow_action: {
          create: vi.fn().mockResolvedValue({
            id: 'act-emp-1',
            process_id: 'proc-emp-1',
            action: 'FORWARD',
            from_state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
            to_state: EMPLOYMENT_STATES.ACCEPTED,
            actor_id: 1,
            justification: 'Surveyor verified minimum 2.0000 acres threshold',
            created_at: new Date(),
          }),
        },
        application: {
          update: mockAppUpdate,
        },
        $queryRaw: vi.fn().mockResolvedValue([]),
      }

      const txManager: any = {
        runInTransaction: vi.fn(async (cb: any) => cb(mockTxClient)),
      }

      const engine = new WorkflowSpineEngine({
        prisma: mockTxClient,
        transactionManager: txManager,
        plugins: [employmentPlugin],
        eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
      })

      const routeResult = await engine.route({
        processId: 'proc-emp-1',
        action: 'FORWARD',
        toState: EMPLOYMENT_STATES.ACCEPTED,
        actorId: 1,
        actorRoles: ['Surveyor'],
        justification: 'Surveyor verified minimum 2.0000 acres threshold',
      })

      expect(routeResult.isSuccess).toBe(true)
      expect(mockAppUpdate).toHaveBeenCalledWith({
        where: { application_id: 'app-target-777' },
        data: expect.objectContaining({
          state: EMPLOYMENT_STATES.ACCEPTED,
          updt_by: '1',
          updt_ts: expect.any(BigInt),
        }),
      })
    })

    it('propagates DB errors from handleEmploymentTransition instead of silently swallowing so spine rolls back cleanly', async () => {
      const dbError = new Error('DB projection update failed')
      const mockTxClient: any = {
        process: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'proc-emp-fail',
            entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            entity_id: 'app-fail-999',
            flow_code: 'EMPLOYMENT_APP',
            state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
            claimed_by: null,
            pending_review: null,
          }),
          update: vi.fn().mockResolvedValue({
            id: 'proc-emp-fail',
            state: EMPLOYMENT_STATES.ACCEPTED,
          }),
        },
        workflow_action: {
          create: vi.fn().mockResolvedValue({
            id: 'act-emp-fail',
            process_id: 'proc-emp-fail',
            action: 'FORWARD',
            from_state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
            to_state: EMPLOYMENT_STATES.ACCEPTED,
            actor_id: 1,
            justification: 'Surveyor verified minimum 2.0000 acres threshold',
            created_at: new Date(),
          }),
        },
        application: {
          update: vi.fn().mockRejectedValue(dbError),
        },
        $queryRaw: vi.fn().mockResolvedValue([]),
      }

      const txManager: any = {
        runInTransaction: vi.fn(async (cb: any) => cb(mockTxClient)),
      }

      const engine = new WorkflowSpineEngine({
        prisma: mockTxClient,
        transactionManager: txManager,
        plugins: [employmentPlugin],
        eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
      })

      await expect(
        handleEmploymentTransition(
          {
            id: 'act-fail',
            processId: 'proc-emp-fail',
            entityId: 'app-fail-999',
            action: 'FORWARD',
            fromState: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
            toState: EMPLOYMENT_STATES.ACCEPTED,
            actorId: 1,
            justification: 'Testing error propagation',
            recommendation: null,
            inReplyTo: null,
            meta: null,
            createdAt: new Date(),
          },
          mockTxClient
        )
      ).rejects.toThrow('DB projection update failed')

      const routeResult = await engine.route({
        processId: 'proc-emp-fail',
        action: 'FORWARD',
        toState: EMPLOYMENT_STATES.ACCEPTED,
        actorId: 1,
        actorRoles: ['Surveyor'],
        justification: 'Surveyor verified minimum 2.0000 acres threshold',
      })

      expect(routeResult.isFailure).toBe(true)
      expect(routeResult.error).toContain('ROUTE_FAILED: DB projection update failed')
    })
  })

  describe('2. Entity Type Consistency in PublishEmploymentApplicationUseCase', () => {
    it('creates workflow_freeze with CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION', async () => {
      const nowSec = 1770000000
      vi.spyOn(Date, 'now').mockReturnValue(nowSec * 1000)

      const mockPrisma = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-freeze-1',
            application_code: 'EMP/PRJ/0099',
            state: EMPLOYMENT_STATES.HQ_SCREENING,
            publication_data: null,
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        workflow_freeze: {
          create: vi.fn().mockResolvedValue({
            freeze_id: 'freeze-xyz',
            entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            entity_id: 'app-freeze-1',
            freeze_type: 'WEBSITE_PUBLICATION',
            reason: '21-Day Statutory Website Publication Notice',
            status: 'ACTIVE',
            created_ts: BigInt(nowSec),
          }),
        },
      }

      const mockAdvanceUseCase = {
        execute: vi.fn().mockResolvedValue(
          Ok({
            actionId: 'act-freeze-1',
            processId: 'proc-freeze-1',
            fromState: EMPLOYMENT_STATES.HQ_SCREENING,
            toState: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
          })
        ),
      }

      const mockTxManager: any = {
        runInTransaction: vi.fn(async (fn: any) => fn(mockPrisma)),
      }

      const useCase = new PublishEmploymentApplicationUseCase({
        txManager: mockTxManager,
        advanceWorkflowUseCase: mockAdvanceUseCase as any,
      })

      const result = await useCase.execute({
        applicationId: 'app-freeze-1',
        actorId: '101',
        user: { id: 101, roles: ['GM_LRE'], permissions: ['employment.edit'] },
      })

      expect(result.isSuccess).toBe(true)
      expect(mockPrisma.workflow_freeze.create).toHaveBeenCalledWith({
        data: {
          freeze_type: employmentConfig.freezeType,
          entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entity_id: 'app-freeze-1',
          reason: '21-Day Statutory Website Publication Notice',
          status: 'ACTIVE',
          created_ts: BigInt(nowSec),
        },
      })
      expect(CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION).toBe('employment_application')
    })
  })

  describe('3. Process Table Synchronization & State Preservation in Lazy Creation', () => {
    it('ApplyEmploymentUseCase synchronizes public.process on Form-V submission with FORM_V_SUBMITTED state', async () => {
      const nomineePan = 'ABCDE1234F'
      const nomineePanHash = IdentityCryptoService.hashPAN(nomineePan)!

      const mockRepo: any = {
        findPoolById: vi.fn().mockResolvedValue({
          pool_id: 'pool-sync-1',
          proj_cd: 'PRJ001',
          nominee_pan_hash: nomineePanHash,
          nominee_name: 'Candidate A',
          status: 'ACCEPTED',
          pooled_acreage: '2.5000',
          apply_button_unlocked: true,
          signed_form_a_doc_id: 'doc-form-a-999',
        }),
        getExistingJobConsumption: vi.fn().mockResolvedValue(null),
        findApplicationsByPanHash: vi.fn().mockResolvedValue([]),
        upsertApplication: vi.fn().mockResolvedValue({
          application_id: 'app-sync-100',
          application_code: 'EMP/PRJ001/0100',
          pool_id: 'pool-sync-1',
          state: 'FORM_V_SUBMITTED',
        }),
        updatePoolStatus: vi.fn().mockResolvedValue(undefined),
      }

      const mockPrismaClient: any = {
        process: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({
            id: 'proc-sync-1',
            entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            entity_id: 'app-sync-100',
            flow_code: 'EMPLOYMENT_APP',
            state: 'FORM_V_SUBMITTED',
          }),
          update: vi.fn().mockResolvedValue({}),
        },
      }

      const useCase = new ApplyEmploymentUseCase(mockRepo, mockPrismaClient)

      const result = await useCase.execute({
        pool_id: 'pool-sync-1',
        actor_id: 'citizen-1',
        citizen_pan: nomineePan,
        is_citizen_submission: true,
        form_v_data: {
          nominee_name: 'Candidate A',
          nominee_father_name: 'Parent A',
          nominee_gender: 'M',
          nominee_dob: '1995-01-01',
          nominee_category: 'General',
          nominee_education: 'Graduate',
          nominee_pan: nomineePan,
          nominee_address: 'Address 1',
          nominee_phone: '9999999999',
          identification_mark_1: 'Mark 1',
          marital_status: 'Single',
          medical_fitness: true,
        },
      })

      expect(result.isSuccess).toBe(true)
      expect(mockPrismaClient.process.create).toHaveBeenCalledWith({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entity_id: 'app-sync-100',
          flow_code: 'EMPLOYMENT_APP',
          state: 'FORM_V_SUBMITTED',
        },
      })
    })

    it('CheckReadinessUseCase uses underlying application.state when lazily creating process instead of POOLING', async () => {
      const mockPrismaClient: any = {
        process: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockImplementation(async ({ data }: any) => ({
            id: 'proc-lazy-1',
            entity_type: data.entity_type,
            entity_id: data.entity_id,
            flow_code: data.flow_code,
            state: data.state,
            claimed_by: null,
            pending_review: null,
            state_entered_at: new Date(),
            created_at: new Date(),
          })),
        },
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-ready-555',
            state: EMPLOYMENT_STATES.HQ_SCREENING,
          }),
        },
      }

      const engine = new WorkflowSpineEngine({
        prisma: mockPrismaClient,
        plugins: [employmentPlugin],
        guards: {
          checklistComplete: vi.fn().mockResolvedValue({ passed: true }),
        },
      })

      const readinessUseCase = new CheckReadinessUseCase(engine)

      const result = await readinessUseCase.execute({
        entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entityId: 'app-ready-555',
        flowCode: 'EMPLOYMENT_APP',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value!.state).toBe(EMPLOYMENT_STATES.HQ_SCREENING)
      expect(result.value!.state).not.toBe(EMPLOYMENT_STATES.FORM_V_SUBMITTED)
      expect(mockPrismaClient.process.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entity_id: 'app-ready-555',
          flow_code: 'EMPLOYMENT_APP',
          state: EMPLOYMENT_STATES.HQ_SCREENING,
        }),
      })
    })
  })
})
