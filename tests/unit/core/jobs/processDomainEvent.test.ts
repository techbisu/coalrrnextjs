import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  processDomainEventHandler,
  domainEventRegistry,
} from '@/core/jobs/handlers/processDomainEvent.job'
import { OutboxPoller } from '@/core/notifications/OutboxPoller'
import { db } from '@/lib/db'

// Mock dependencies
vi.mock('@/modules/land-acquisition/services/SatelliteFreezeService', () => ({
  satelliteFreezeService: {
    captureFreezeSnapshot: vi.fn().mockResolvedValue({ isSuccess: true, value: { hash: 'test-hash' } }),
  },
}))

vi.mock('@/core/workflow/services/ProcessInstanceService', () => ({
  processInstanceService: {
    getOrCreateInstance: vi.fn().mockResolvedValue({ isSuccess: true, value: { id: 'paf-inst-test' } }),
  },
}))

vi.mock('@/core/workflow/TaskWorkflowEngine', () => ({
  taskWorkflowEngine: {
    spawnPhaseTasks: vi.fn().mockResolvedValue({ isSuccess: true, value: { spawned: 3 } }),
  },
}))

vi.mock('@/core/jobs/handlers/processNotificationEvent.job', () => ({
  processNotificationEvent: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/core/jobs/handlers/invalidateContextualDocuments.job', () => ({
  invalidateContextualDocumentsHandler: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/core/jobs/handlers/onDisbursementCompleted.reaction', () => ({
  onDisbursementCompletedReaction: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/core/jobs/handlers/onClaimPaymentEligible.reaction', () => ({
  onClaimPaymentEligibleReaction: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: vi.fn().mockResolvedValue([]),
    $executeRaw: vi.fn().mockResolvedValue(1),
    manual_milestone: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'milestone-123' }),
    },
    milestone_definition: {
      findFirst: vi.fn().mockResolvedValue({
        milestone_code: 'POSSESSION_TAKEN',
        name: 'Possession Taken',
        is_active: true,
        milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: [],
      }),
    },
    acq_proposal: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    employment_nominee_pool: {
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockResolvedValue({}),
    },
    rnr_payroll: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}))

describe('processDomainEvent & Outbox Subscriber Resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. Registry Completeness & Route Verification', () => {
    const publishedEvents = [
      // Acquisition & Milestones
      'ACQUISITION_NOTIFIED',
      'POSSESSION_VERIFIED',
      'MOUZA_ADDED_TO_PROJECT',
      'FORM_XXII_APPROVED',

      // Compensation & Claims
      'COMPENSATION_AWARD_PUBLISHED',
      'AWARD_PUBLISHED',
      'RNR_PAYROLL_APPROVED',
      'RNR_AWARD_PUBLISHED',
      'COMPENSATION_WINDOW_EXPIRED',
      'CLAIM_WINDOW_CLEARED',
      'CLAIM_PAYMENT_ELIGIBLE',
      'CLAIM_STATE_CHANGED',

      // Disbursement
      'DISBURSEMENT_ORDER_APPROVED',
      'DISBURSEMENT_COMPLETED',
      'DISBURSEMENT_TRIBUNAL_TRANSFORMED',

      // PAF & R&R
      'PafCensusLockedEvent',
      'CENSUS_LOCKED',
      'PAF_CENSUS_LOCKED',
      'PafRegistered',
      'PafSubmitted',
      'PafVerified',
      'PafLocked',

      // Nominee Pool & Employment
      'POOL_THRESHOLD_MET',
      'EMPLOYMENT_APPOINTED',
      'employmentAppointed',

      // Proposal Lifecycle
      'PROPOSAL_CREATED',
      'PROPOSAL_SUBMITTED',
      'PROPOSAL_STATE_TRANSITIONED',
      'PROPOSAL_RETURNED',
      'PROPOSAL_APPROVED',
      'PROPOSAL_REJECTED',
      'PROPOSAL_CANCELLED',
      'PROPOSAL_BOARD_APPROVED',
      'PROJECT_LIMIT_REVISED',
      'PROPOSAL_LIMIT_BREACHED',

      // Project Lifecycle
      'PROJECT_CREATED',
      'PROJECT_UPDATED',
      'PROJECT_DELETED',
      'PROJECT_BASELINE_LOCKED',
      'PROJECT_LOCKED',

      // Workflow & Sections
      'WORKFLOW_ROUTE_CHANGED',
      'SECTION_COMPLETED',
      'WORKFLOW_UPDATED',
      'DOCUMENT_REVIEWED',
      'DOCUMENT_REVISION_REQUESTED',
      'DOCUMENT_GENERATED',
      'STEP_GROUP_COMPLETED',
      'FILE_UPLOADED',
      'FILE_ASSIGNED',

      // Admin & Security
      'MASTER_DATA_UPDATED',
      'SETTINGS_CHANGED',
      'USER_LOGIN_OTP',
      'USER_LOGIN_OTP_EMAIL_FALLBACK',
      'USER_ROLE_ASSIGNED',
      'GENERIC_OTP_REQUESTED',
      'ADMIN_ROLE_CREATED',
      'ADMIN_ROLE_UPDATED',
      'ADMIN_USER_CREATED',
      'ADMIN_USER_UPDATED',
    ]

    beforeEach(() => {
      vi.setConfig({ testTimeout: 25000 })
    })

    it('has a registered handler for every published domain event name', () => {
      for (const eventName of publishedEvents) {
        const handler = domainEventRegistry[eventName]
        expect(
          handler,
          `Expected domainEventRegistry to contain handler for ${eventName}`
        ).toBeDefined()
      }
    })

    it(
      'routes every published event name through processDomainEventHandler returning Result.ok()',
      async () => {
      for (const eventName of publishedEvents) {
        const payload = {
          event_name: eventName,
          entity_id: 'test-entity-uuid',
          user_id: 'user-456',
          data: {
            proposalId: 'prop-123',
            payroll_id: 'payroll-123',
            state: 'Paid',
          },
        }

        const result = await processDomainEventHandler(payload)
        expect(result.isSuccess, `Failed for event ${eventName}: ${result.error}`).toBe(true)
        if (result.isSuccess) {
          expect(result.value.handled).toBe(true)
          expect(result.value.action).toBeDefined()
        }
      }
    }, 30000)
  })

  describe('2. Validation & Error Handling', () => {
    it('returns Result.fail when payload is missing event_name', async () => {
      const result = await processDomainEventHandler({})
      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('Payload missing valid event_name')
    })

    it('returns Result.fail when domain event is unregistered', async () => {
      const result = await processDomainEventHandler({ event_name: 'NON_EXISTENT_SUPER_EVENT' })
      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('No subscriber registered')
    })
  })

  describe('3. Specific Reaction Handlers', () => {
    it('executes ACQUISITION_NOTIFIED and initializes fork tracks', async () => {
      vi.mocked(db.$queryRaw).mockResolvedValue([] as any)

      const result = await processDomainEventHandler({
        event_name: 'ACQUISITION_NOTIFIED',
        entity_id: 'prop-acq-001',
        user_id: 'user-admin',
        data: {
          proposalId: 'prop-acq-001',
          trigger_event: 'CBA_SEC_9',
        },
      })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.action).toBe('FORK_TRACKS_INITIALIZED')
      }
    })

    it('executes POSSESSION_VERIFIED and synchronizes milestone', async () => {
      const result = await processDomainEventHandler({
        event_name: 'POSSESSION_VERIFIED',
        entity_id: 'possession-rec-001',
        user_id: 'manager-1',
        data: {
          possessionId: 'possession-rec-001',
          proposal_id: 'prop-pos-001',
        },
      })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.action).toBe('POSSESSION_MILESTONE_SYNCED')
      }
      expect(db.manual_milestone.create).toHaveBeenCalled()
    })

    it('executes COMPENSATION_AWARD_PUBLISHED and invalidates contextual documents', async () => {
      const { invalidateContextualDocumentsHandler } = await import(
        '@/core/jobs/handlers/invalidateContextualDocuments.job'
      )

      const result = await processDomainEventHandler({
        event_name: 'COMPENSATION_AWARD_PUBLISHED',
        entity_id: 'award-payroll-001',
        user_id: 'agm-user',
        data: {
          payroll_id: 'award-payroll-001',
          project_id: 'proj-001',
        },
      })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.action).toBe('AWARD_REACTIONS_COMPLETED')
      }
      expect(invalidateContextualDocumentsHandler).toHaveBeenCalled()
    })

    it('executes DISBURSEMENT_COMPLETED and triggers XOR revocation', async () => {
      const { onDisbursementCompletedReaction } = await import(
        '@/core/jobs/handlers/onDisbursementCompleted.reaction'
      )

      const result = await processDomainEventHandler({
        event_name: 'DISBURSEMENT_COMPLETED',
        entity_id: 'disb-order-001',
        user_id: 'finance-officer',
        data: {
          order_id: 'disb-order-001',
          lines: [{ claim_id: 'claim-1', share_reg_id: 'share-1', monetary_in_lieu: true }],
        },
      })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.action).toBe('XOR_REVOCATION_AND_CLAIMS_PAID')
      }
      expect(onDisbursementCompletedReaction).toHaveBeenCalled()
    })

    it('executes PROPOSAL_RETURNED and invalidates draft contextual documents', async () => {
      const { invalidateContextualDocumentsHandler } = await import(
        '@/core/jobs/handlers/invalidateContextualDocuments.job'
      )

      const result = await processDomainEventHandler({
        event_name: 'PROPOSAL_RETURNED',
        entity_id: 'prop-return-001',
        user_id: 'reviewer-user',
      })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.action).toBe('DOCUMENTS_VOIDED_AND_CHECKLIST_SYNCED')
      }
      expect(invalidateContextualDocumentsHandler).toHaveBeenCalled()
    })

    it('executes CENSUS_LOCKED and primes drafting R&R payroll lines', async () => {
      const result = await processDomainEventHandler({
        event_name: 'CENSUS_LOCKED',
        entity_id: '4101847293051647',
        user_id: 'surveyor-1',
        data: {
          proposal_id: 'prop-001',
          paf_id: '4101847293051647',
        },
      })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.action).toBe('CENSUS_LOCKED_RNR_PRIMED')
      }
    })

    it('executes POOL_THRESHOLD_MET and synchronizes pool status with notification', async () => {
      const result = await processDomainEventHandler({
        event_name: 'POOL_THRESHOLD_MET',
        entity_id: 'pool-001',
        user_id: 'nominee-1',
        data: {
          pool_id: 'pool-001',
        },
      })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.action).toBe('POOL_THRESHOLD_MET_DISPATCHED')
      }
    })

    it('executes purely informational events cleanly via typed audit logger', async () => {
      const result = await processDomainEventHandler({
        event_name: 'MASTER_DATA_UPDATED',
        entity_id: 'table-mine-type',
        user_id: 'admin-1',
      })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.action).toBe('MASTER_DATA_AUDITED')
      }
    })
  })

  describe('4. OutboxPoller End-to-End Processing & Status Transition', () => {
    it('fetches PENDING outbox events, dispatches them, and marks them as PROCESSED', async () => {
      const fakeEvents = [
        {
          id: 'outbox-uuid-1',
          event_name: 'DISBURSEMENT_COMPLETED',
          module: 'disbursement',
          payload: {
            event_name: 'DISBURSEMENT_COMPLETED',
            entity_id: 'order-123',
            user_id: 'fo-1',
          },
          status: 'PROCESSING',
          attempts: 0,
          max_attempts: 5,
        },
        {
          id: 'outbox-uuid-2',
          event_name: 'PROJECT_CREATED',
          module: 'project',
          payload: {
            event_name: 'PROJECT_CREATED',
            entity_id: 'proj-456',
            user_id: 'planner-1',
          },
          status: 'PROCESSING',
          attempts: 0,
          max_attempts: 5,
        },
      ]

      const mockRepo: any = {
        claimPendingBatch: vi.fn().mockResolvedValue(fakeEvents),
        markProcessed: vi.fn().mockResolvedValue(undefined),
      }
      const dispatchMock = vi.fn().mockImplementation((jobName: string, payload: any) => {
        return processDomainEventHandler(payload)
      })

      const poller = new OutboxPoller(mockRepo)
      const delivered = await poller.poll(dispatchMock, 10)

      expect(delivered).toBe(2)
      expect(dispatchMock).toHaveBeenCalledTimes(2)
      expect(mockRepo.markProcessed).toHaveBeenCalledTimes(2)
    })

    it('handles dispatch failure by recording retry attempt', async () => {
      const fakeFailedEvent = [
        {
          id: 'outbox-uuid-fail',
          event_name: 'FAIL_EVENT',
          module: 'test',
          payload: {
            event_name: 'FAIL_EVENT',
          },
          status: 'PROCESSING',
          attempts: 1,
          max_attempts: 5,
        },
      ]

      const mockRepo: any = {
        claimPendingBatch: vi.fn().mockResolvedValue(fakeFailedEvent),
        markProcessed: vi.fn().mockResolvedValue(undefined),
      }
      const dispatchMock = vi.fn().mockRejectedValue(new Error('Dispatch connection timeout'))

      const poller = new OutboxPoller(mockRepo)
      const delivered = await poller.poll(dispatchMock, 10)

      expect(delivered).toBe(0)
      expect(mockRepo.markProcessed).toHaveBeenCalled()
    })
  })
})
