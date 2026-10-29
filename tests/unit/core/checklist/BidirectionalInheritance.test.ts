import { describe, it, expect, vi, beforeEach } from 'vitest'
import { UpdateChecklistSubmissionUseCase } from '@/core/checklist/usecases/UpdateChecklistSubmissionUseCase'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { ACQ_LAND_SCHEDULE, MODULE_CODES } from '@/core/config/module-codes.config'
import { sealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'
import { EventBus } from '@/core/notifications/EventBus'
import { KNOWN_EVENTS } from '@/core/events/event-registry'

describe('BidirectionalInheritance Unit Tests', () => {
  let mockRepo: IChecklistRepository
  let mockRegistry: ChecklistContextRegistry
  let mockGetStatusUseCase: any
  let useCase: UpdateChecklistSubmissionUseCase

  const syncRuleUuid = 'c3333333-4444-5555-6666-777777777777'
  const rules = [
    {
      id: syncRuleUuid,
      chk_id: syncRuleUuid,
      chk_code: 'ENV_CLEARANCE_DOC',
      title: 'Forest Clearance Letter',
      is_mandatory: true,
      sync_to_parent: {
        parent_type: 'project',
        parent_module: 'project',
      },
    },
  ]

  beforeEach(() => {
    mockRepo = {
      findRulesByModule: vi.fn().mockResolvedValue(rules),
      findSubmissions: vi.fn().mockResolvedValue([]),
      findSubmission: vi.fn().mockResolvedValue(null),
      upsertSubmission: vi.fn().mockImplementation(async (data: any) => ({
        checklist_submission_id: `sub_${data.checkable_type}`,
        ...data,
      })),
    }

    mockRegistry = new ChecklistContextRegistry()
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        parentId: 'proj_parent_456',
        current_stage_cd: 'Drafting',
      }),
    })

    mockGetStatusUseCase = {
      execute: vi.fn().mockResolvedValue({
        isSuccess: true,
        value: {
          isCurrentStageComplete: true,
          currentStage: { code: 'INIT' },
          items: [],
        },
      }),
    }

    vi.spyOn(sealDossierUseCase, 'assertMutationAllowed').mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: true,
      error: null,
    } as any)

    vi.spyOn(EventBus, 'publish').mockResolvedValue(undefined)

    useCase = new UpdateChecklistSubmissionUseCase(mockRepo, mockRegistry, mockGetStatusUseCase)
  })

  it('atomically persists both child and parent submissions when sync_to_parent is configured', async () => {
    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: syncRuleUuid,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_123',
      documentId: 'doc_fc_01',
      userInput: { referenceNo: 'FC-2026-X' },
      userId: 'usr_surveyor_1',
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value.checklist_submission_id).toBe(`sub_${ACQ_LAND_SCHEDULE}`)

    // 1. Verify child entity upsert
    expect(mockRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: syncRuleUuid,
        checkable_type: ACQ_LAND_SCHEDULE,
        checkable_id: 'prop_123',
        status: 'SUBMITTED',
        document_id: 'doc_fc_01',
        user_input: expect.objectContaining({ referenceNo: 'FC-2026-X' }),
        entry_by: 'usr_surveyor_1',
      })
    )

    // 2. Verify parent entity upsert
    expect(mockRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: syncRuleUuid,
        checkable_type: 'project',
        checkable_id: 'proj_parent_456',
        status: 'SUBMITTED',
        document_id: 'doc_fc_01',
        user_input: expect.objectContaining({ referenceNo: 'FC-2026-X' }),
        entry_by: 'usr_surveyor_1',
      })
    )

    // Exactly 2 upsert calls
    expect(mockRepo.upsertSubmission).toHaveBeenCalledTimes(2)

    // 3. Verify event publication for child
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: 'prop_123',
        data: expect.objectContaining({
          chk_id: syncRuleUuid,
          checkable_type: ACQ_LAND_SCHEDULE,
          checkable_id: 'prop_123',
          document_id: 'doc_fc_01',
        }),
      })
    )

    // 4. Verify event publication for parent
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
        module: 'project',
        entity_id: 'proj_parent_456',
        data: expect.objectContaining({
          chk_id: syncRuleUuid,
          checkable_type: 'project',
          checkable_id: 'proj_parent_456',
          document_id: 'doc_fc_01',
          is_inherited: true,
          source_checkable_type: ACQ_LAND_SCHEDULE,
          source_checkable_id: 'prop_123',
        }),
      })
    )
  })

  it('only persists child submission when rule does not have sync_to_parent', async () => {
    const standaloneRuleUuid = 'd4444444-5555-6666-7777-888888888888'
    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValueOnce([
      {
        id: standaloneRuleUuid,
        chk_id: standaloneRuleUuid,
        chk_code: 'LOCAL_RULE',
        title: 'Local Notice',
        is_mandatory: true,
      },
    ])

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: standaloneRuleUuid,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_123',
      userId: 'usr_surveyor_1',
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.upsertSubmission).toHaveBeenCalledTimes(1)
    expect(mockRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: standaloneRuleUuid,
        checkable_type: ACQ_LAND_SCHEDULE,
        checkable_id: 'prop_123',
      })
    )
  })
})
