import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Audit } from '@/core/audit/services/AuditService'

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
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

vi.mock('@/infrastructure/di/modules/workflow.di', () => ({
  workflowSpineEngine: {
    getFlow: vi.fn().mockReturnValue(undefined),
    route: vi.fn().mockResolvedValue({ isSuccess: true }),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    process: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}))

describe('processDomainEvent Checklist Event Handlers', () => {
  let processDomainEventHandler: typeof import('@/core/jobs/handlers/processDomainEvent.job').processDomainEventHandler

  beforeEach(async () => {
    vi.clearAllMocks()
    const mod = await import('@/core/jobs/handlers/processDomainEvent.job')
    processDomainEventHandler = mod.processDomainEventHandler
  })

  it('has handlers registered for all checklist events in domainEventRegistry', async () => {
    const { domainEventRegistry } = await import('@/core/jobs/handlers/processDomainEvent.job')
    expect(domainEventRegistry.CHECKLIST_ITEM_SUBMITTED).toBeDefined()
    expect(domainEventRegistry.CHECKLIST_STAGE_SATISFIED).toBeDefined()
    expect(domainEventRegistry.CHECKLIST_UPDATED).toBeDefined()
  })

  it('processes CHECKLIST_ITEM_SUBMITTED domain event successfully and audits', async () => {
    const payload = {
      event_name: 'CHECKLIST_ITEM_SUBMITTED',
      module: 'checklist',
      entity_id: 'sched-1',
      user_id: 'user-42',
      data: {
        chk_id: 'chk-uuid-1',
        checkable_type: 'acq_land_schedule',
        checkable_id: 'sched-1',
        status: 'SUBMITTED',
        document_id: 'doc-uuid-1',
      },
    }

    const result = await processDomainEventHandler(payload)
    expect(result.isSuccess).toBe(true)
    if (result.isSuccess) {
      expect(result.value.handled).toBe(true)
      expect(result.value.action).toBe('CHECKLIST_ITEM_SUBMITTED_LOGGED')
    }
    expect(Audit.logCustomAction).toHaveBeenCalledWith(
      expect.objectContaining({
        activity: expect.stringContaining('CHECKLIST_ITEM_SUBMITTED for item chk-uuid-1'),
        userId: 'user-42',
      })
    )
  })

  it('auto-advances an opted-in workflow only through its checklist guard transition', async () => {
    const { workflowSpineEngine } = await import('@/infrastructure/di/modules/workflow.di')
    const { db } = await import('@/lib/db')
    vi.mocked(db.process.findFirst).mockResolvedValueOnce({
      id: 'process-1',
      entity_type: 'acq_land_schedule',
      entity_id: 'sched-1',
      flow_code: 'ACQ_FLOW',
      state: 'CHECKLIST',
    } as any)
    vi.mocked(workflowSpineEngine.getFlow).mockReturnValueOnce({
      flowCode: 'ACQ_FLOW',
      moduleCode: 'ACQ',
      initialState: 'CHECKLIST',
      metadata: { autoAdvanceOnChecklist: true },
      states: {},
      transitions: [{
        action: 'FORWARD',
        from: 'CHECKLIST',
        to: 'READY',
        guards: ['ChecklistFullySatisfiedGuard'],
      }],
    } as any)

    const result = await processDomainEventHandler({
      event_name: 'CHECKLIST_ITEM_SUBMITTED',
      module: 'checklist',
      entity_id: 'sched-1',
      user_id: '42',
      data: { chk_id: 'chk-1', checkable_type: 'acq_land_schedule', checkable_id: 'sched-1' },
    })

    expect(result.isSuccess).toBe(true)
    expect(workflowSpineEngine.route).toHaveBeenCalledWith(expect.objectContaining({
      processId: 'process-1',
      action: 'FORWARD',
      toState: 'READY',
    }))
    if (result.isSuccess) expect(result.value.action).toBe('WORKFLOW_AUTO_ADVANCED:READY')
  })
  it('processes CHECKLIST_STAGE_SATISFIED domain event successfully and audits', async () => {
    const payload = {
      event_name: 'CHECKLIST_STAGE_SATISFIED',
      module: 'checklist',
      entity_id: 'sched-1',
      user_id: 'user-42',
      data: {
        stage_code: 'STAGE_1',
        checkable_type: 'acq_land_schedule',
        checkable_id: 'sched-1',
      },
    }

    const result = await processDomainEventHandler(payload)
    expect(result.isSuccess).toBe(true)
    if (result.isSuccess) {
      expect(result.value.handled).toBe(true)
      expect(result.value.action).toBe('CHECKLIST_STAGE_SATISFIED_LOGGED')
    }
    expect(Audit.logCustomAction).toHaveBeenCalledWith(
      expect.objectContaining({
        activity: expect.stringContaining('CHECKLIST_STAGE_SATISFIED for stage STAGE_1'),
        userId: 'user-42',
      })
    )
  })

  it('processes CHECKLIST_UPDATED domain event successfully', async () => {
    const payload = {
      event_name: 'CHECKLIST_UPDATED',
      module: 'checklist',
      entity_id: 'sched-1',
      user_id: 'user-42',
      data: {
        checkable_type: 'acq_land_schedule',
        checkable_id: 'sched-1',
        timestamp: Date.now(),
      },
    }

    const result = await processDomainEventHandler(payload)
    expect(result.isSuccess).toBe(true)
    if (result.isSuccess) {
      expect(result.value.handled).toBe(true)
      expect(result.value.action).toBe('CHECKLIST_UPDATED')
    }
  })
})

