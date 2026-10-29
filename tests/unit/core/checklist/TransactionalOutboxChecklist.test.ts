import { describe, it, expect, vi, beforeEach } from 'vitest'
import { UpdateChecklistSubmissionUseCase } from '@/core/checklist/usecases/UpdateChecklistSubmissionUseCase'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { ACQ_LAND_SCHEDULE, MODULE_CODES } from '@/core/config/module-codes.config'
import { EventBus } from '@/core/notifications/EventBus'
import { KNOWN_EVENTS } from '@/core/events/event-registry'
import type { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'

vi.mock('@/core/workflow/services/SealDossierUseCase', () => ({
  sealDossierUseCase: {
    assertMutationAllowed: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: true }),
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

class MockTrackingTransactionManager implements ITransactionManager {
  activeTxCount = 0
  committedCount = 0
  rolledBackCount = 0
  private stagedOperations: Array<() => void> = []

  stage(op: () => void) {
    this.stagedOperations.push(op)
  }

  async runInTransaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
    this.activeTxCount++
    const currentTxId = `tx-${this.activeTxCount}`
    const mockTx = { isTx: true, txId: currentTxId } as unknown as TxClient
    this.stagedOperations = []

    try {
      const result = await fn(mockTx)
      // Commit all staged mutations
      for (const op of this.stagedOperations) {
        op()
      }
      this.committedCount++
      return result
    } catch (error) {
      // Discard staged operations on rollback
      this.stagedOperations = []
      this.rolledBackCount++
      throw error
    }
  }
}

describe('Transactional Outbox Enforcement for Checklist Submissions (DEC-22, DEC-17)', () => {
  let mockRepo: IChecklistRepository
  let mockRegistry: ChecklistContextRegistry
  let mockGetStatusUseCase: any
  let txManager: MockTrackingTransactionManager
  let useCase: UpdateChecklistSubmissionUseCase
  let committedDbRows: any[]

  const canonicalRuleUuid = 'c1111111-1111-1111-1111-111111111111'
  const parentRuleUuid = 'c2222222-2222-2222-2222-222222222222'

  const mockRules = [
    {
      id: canonicalRuleUuid,
      chk_id: canonicalRuleUuid,
      chk_code: 'STAT_ENV_001',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      title: 'Environmental Clearance',
      requirement_type: 'DOCUMENT',
      is_mandatory: true,
    },
    {
      id: parentRuleUuid,
      chk_id: parentRuleUuid,
      chk_code: 'PARENT_SYNC_001',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      title: 'Forest Clearance NOC',
      requirement_type: 'DOCUMENT',
      is_mandatory: true,
      sync_to_parent: { parent_type: 'project', parent_module: 'PROJECT' },
    },
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    committedDbRows = []
    txManager = new MockTrackingTransactionManager()

    mockRepo = {
      findRulesByModule: vi.fn().mockResolvedValue(mockRules),
      findSubmissions: vi.fn().mockResolvedValue([]),
      findSubmission: vi.fn().mockResolvedValue(null),
      upsertSubmission: vi.fn().mockImplementation(async (data: any, tx?: any) => {
        const record = {
          checklist_submission_id: `sub_${Date.now()}`,
          ...data,
          _txId: tx?.txId,
        }
        // If within a transaction, stage until commit; otherwise commit immediately
        if (tx?.txId) {
          txManager.stage(() => committedDbRows.push(record))
        } else {
          committedDbRows.push(record)
        }
        return record
      }),
    }

    mockRegistry = new ChecklistContextRegistry()
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        parentId: 'project_super_123',
      }),
    })

    mockGetStatusUseCase = {
      execute: vi.fn().mockResolvedValue({
        isSuccess: true,
        value: {
          isComplete: true,
          currentStage: { code: 'CLEARANCE', label: 'Clearance Phase' },
          stages: [
            {
              code: 'CLEARANCE',
              items: [{ isMandatory: true, isSatisfied: true, stageCode: 'CLEARANCE' }],
            },
          ],
          items: [{ isMandatory: true, isSatisfied: true, stageCode: 'CLEARANCE' }],
        },
      }),
    }

    useCase = new UpdateChecklistSubmissionUseCase(
      mockRepo,
      mockRegistry,
      mockGetStatusUseCase,
      txManager
    )
  })

  it('commits checklist submission and outbox events atomically within the same transaction client (DEC-22, DEC-17)', async () => {
    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: canonicalRuleUuid,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_colliery_001',
      documentId: 'doc_clearance_77',
      userId: 'officer_sharma',
    })

    expect(result.isSuccess).toBe(true)
    expect(txManager.activeTxCount).toBe(1)
    expect(txManager.committedCount).toBe(1)
    expect(txManager.rolledBackCount).toBe(0)

    // Assert repository received ambient transaction client
    expect(mockRepo.upsertSubmission).toHaveBeenCalledTimes(1)
    expect(mockRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: canonicalRuleUuid,
        checkable_type: ACQ_LAND_SCHEDULE,
        checkable_id: 'prop_colliery_001',
        document_id: 'doc_clearance_77',
      }),
      expect.objectContaining({ isTx: true, txId: 'tx-1' })
    )

    // Assert outbox publishing received the exact same transaction client
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: 'prop_colliery_001',
      }),
      expect.objectContaining({ isTx: true, txId: 'tx-1' })
    )

    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_STAGE_SATISFIED,
        module: MODULE_CODES.LAND_SCHEDULE,
      }),
      expect.objectContaining({ isTx: true, txId: 'tx-1' })
    )

    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_UPDATED,
        module: MODULE_CODES.LAND_SCHEDULE,
      }),
      expect.objectContaining({ isTx: true, txId: 'tx-1' })
    )

    // Verify submission row was successfully committed
    expect(committedDbRows.length).toBe(1)
    expect(committedDbRows[0].chk_id).toBe(canonicalRuleUuid)
    expect(committedDbRows[0]._txId).toBe('tx-1')
  })

  it('persists parent submission and parent outbox event inside the same transaction when sync_to_parent is configured', async () => {
    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: parentRuleUuid,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_colliery_001',
      documentId: 'doc_forest_noc',
      userId: 'officer_sharma',
    })

    expect(result.isSuccess).toBe(true)
    expect(txManager.committedCount).toBe(1)

    // Child upsert and Parent upsert called under the same tx
    expect(mockRepo.upsertSubmission).toHaveBeenCalledTimes(2)
    expect(mockRepo.upsertSubmission).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        chk_id: parentRuleUuid,
        checkable_type: ACQ_LAND_SCHEDULE,
        checkable_id: 'prop_colliery_001',
      }),
      expect.objectContaining({ isTx: true, txId: 'tx-1' })
    )
    expect(mockRepo.upsertSubmission).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        chk_id: parentRuleUuid,
        checkable_type: 'project',
        checkable_id: 'project_super_123',
      }),
      expect.objectContaining({ isTx: true, txId: 'tx-1' })
    )

    // Child and Parent EventBus publishes called under the same tx
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
        entity_id: 'prop_colliery_001',
      }),
      expect.objectContaining({ isTx: true, txId: 'tx-1' })
    )
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
        entity_id: 'project_super_123',
      }),
      expect.objectContaining({ isTx: true, txId: 'tx-1' })
    )

    expect(committedDbRows.length).toBe(2)
    expect(committedDbRows[0]._txId).toBe('tx-1')
    expect(committedDbRows[1]._txId).toBe('tx-1')
  })

  it('rolls back checklist submission when outbox event publishing throws an error (atomic rollback)', async () => {
    vi.mocked(EventBus.publish).mockRejectedValueOnce(
      new Error('Outbox PostgreSQL connection timeout')
    )

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: canonicalRuleUuid,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_colliery_001',
      userId: 'officer_sharma',
    })

    expect(result.isSuccess).toBe(false)
    expect(result.error).toContain('Outbox PostgreSQL connection timeout')

    // Assert transaction manager recorded a rollback and no commit
    expect(txManager.activeTxCount).toBe(1)
    expect(txManager.rolledBackCount).toBe(1)
    expect(txManager.committedCount).toBe(0)

    // Assert that the staging buffer was dropped and no rows exist in the DB
    expect(committedDbRows.length).toBe(0)
  })

  it('rolls back parent and child writes when parent outbox event fails', async () => {
    // Make EventBus succeed for the child item, but throw on the parent event
    let publishCount = 0
    vi.mocked(EventBus.publish).mockImplementation(async (payload) => {
      publishCount++
      if (publishCount === 2) {
        throw new Error('Fatal error writing parent outbox event')
      }
    })

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: parentRuleUuid,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_colliery_001',
      userId: 'officer_sharma',
    })

    expect(result.isSuccess).toBe(false)
    expect(result.error).toContain('Fatal error writing parent outbox event')

    expect(txManager.rolledBackCount).toBe(1)
    expect(txManager.committedCount).toBe(0)
    expect(committedDbRows.length).toBe(0)
  })
})

