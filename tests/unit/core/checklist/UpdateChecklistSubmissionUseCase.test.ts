import { describe, it, expect, vi, beforeEach } from 'vitest'
import { UpdateChecklistSubmissionUseCase } from '@/core/checklist/usecases/UpdateChecklistSubmissionUseCase'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { ACQ_LAND_SCHEDULE, MODULE_CODES } from '@/core/config/module-codes.config'
import { EventBus } from '@/core/notifications/EventBus'
import { KNOWN_EVENTS } from '@/core/events/event-registry'
import { Ok, Fail } from '@/core'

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

describe('UpdateChecklistSubmissionUseCase — Defensive UUID Preflight', () => {
  let mockRepo: IChecklistRepository
  let mockRegistry: ChecklistContextRegistry
  let mockGetStatusUseCase: any
  let useCase: UpdateChecklistSubmissionUseCase

  const canonicalRuleUuid = 'a0000000-0000-0000-0000-000000000001'
  const mockRules = [
    {
      id: canonicalRuleUuid,
      chk_id: canonicalRuleUuid,
      chk_code: 'PROP_CL_001',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      title: 'Title Search Report',
      requirement_type: 'DOCUMENT',
      is_mandatory: true,
    },
    {
      id: 'b0000000-0000-0000-0000-000000000002',
      chk_id: 'b0000000-0000-0000-0000-000000000002',
      chk_code: 'PROP_CL_PARENT',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      title: 'Parent Inherited Rule',
      requirement_type: 'INPUT',
      is_mandatory: true,
      sync_to_parent: { parent_type: 'project' },
    },
  ]

  beforeEach(() => {
    vi.clearAllMocks()

    mockRepo = {
      findRulesByModule: vi.fn().mockResolvedValue(mockRules),
      findSubmissions: vi.fn().mockResolvedValue([]),
      findSubmission: vi.fn().mockResolvedValue(null),
      upsertSubmission: vi.fn().mockImplementation(async (data: any) => ({
        checklist_submission_id: 'sub_001',
        ...data,
      })),
    }

    mockRegistry = new ChecklistContextRegistry()
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        parentId: 'proj_parent_123',
      }),
    })

    mockGetStatusUseCase = {
      execute: vi.fn().mockResolvedValue({
        isSuccess: true,
        value: {
          isComplete: true,
          currentStage: { code: 'INIT', label: 'Initiation Checklist', stepOrder: 1 },
          stages: [
            {
              code: 'INIT',
              items: [
                { isMandatory: true, isSatisfied: true, stageCode: 'INIT' },
              ],
            },
          ],
          items: [
            { isMandatory: true, isSatisfied: true, stageCode: 'INIT' },
          ],
        },
      }),
    }

    useCase = new UpdateChecklistSubmissionUseCase(mockRepo, mockRegistry, mockGetStatusUseCase)
  })

  it('resolves string chk_code to rule UUID before database persistence', async () => {
    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: 'PROP_CL_001',
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
      documentId: 'doc_123',
      userId: 'user_admin',
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.upsertSubmission).toHaveBeenCalledTimes(1)
    expect(mockRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: canonicalRuleUuid,
        requirement_id: canonicalRuleUuid,
        checkable_type: ACQ_LAND_SCHEDULE,
        checkable_id: 'prop_001',
        status: 'SUBMITTED',
        document_id: 'doc_123',
        entry_by: 'user_admin',
      })
    )
  })

  it('resolves direct UUID when chk_id is already a UUID', async () => {
    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: canonicalRuleUuid,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
      userId: 'user_admin',
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: canonicalRuleUuid,
        requirement_id: canonicalRuleUuid,
      })
    )
  })

  it('resolves rule via requirementId alias if chk_id is omitted', async () => {
    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      requirementId: 'PROP_CL_001',
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
      userId: 'user_admin',
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: canonicalRuleUuid,
        requirement_id: canonicalRuleUuid,
      })
    )
  })

  it('fails cleanly when neither chk_id nor requirementId is supplied', async () => {
    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
      userId: 'user_admin',
    })

    expect(result.isSuccess).toBe(false)
    expect(result.error).toContain('chk_id is required')
    expect(mockRepo.upsertSubmission).not.toHaveBeenCalled()
  })

  it('fails cleanly when rule cannot be resolved by code or UUID', async () => {
    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: 'NON_EXISTENT_CODE',
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
      userId: 'user_admin',
    })

    expect(result.isSuccess).toBe(false)
    expect(result.error).toContain('Checklist rule not found')
    expect(mockRepo.upsertSubmission).not.toHaveBeenCalled()
  })

  it('respects sync_to_parent configuration when syncing submission to parent context', async () => {
    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: 'PROP_CL_PARENT',
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
      userId: 'user_admin',
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: 'b0000000-0000-0000-0000-000000000002',
        requirement_id: 'b0000000-0000-0000-0000-000000000002',
        checkable_type: 'project',
        checkable_id: 'proj_parent_123',
      })
    )
  })

  it('publishes CHECKLIST_ITEM_SUBMITTED and CHECKLIST_UPDATED on successful submission', async () => {
    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: 'PROP_CL_001',
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
      documentId: 'doc_123',
      userId: 'user_admin',
    })

    expect(result.isSuccess).toBe(true)
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: 'prop_001',
        user_id: 'user_admin',
        data: expect.objectContaining({
          chk_id: canonicalRuleUuid,
          checkable_type: ACQ_LAND_SCHEDULE,
          checkable_id: 'prop_001',
          status: 'SUBMITTED',
          document_id: 'doc_123',
        }),
      })
    )
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_UPDATED,
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: 'prop_001',
        user_id: 'user_admin',
      })
    )
  })

  it('publishes CHECKLIST_STAGE_SATISFIED when all mandatory items in stage are satisfied', async () => {
    mockGetStatusUseCase.execute.mockResolvedValueOnce({
      isSuccess: true,
      value: {
        isComplete: true,
        currentStage: { code: 'INIT' },
        stages: [
          {
            code: 'INIT',
            items: [
              { isMandatory: true, isSatisfied: true, stageCode: 'INIT' },
            ],
          },
        ],
        items: [
          { isMandatory: true, isSatisfied: true, stageCode: 'INIT' },
        ],
      },
    })

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: 'PROP_CL_001',
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
      userId: 'user_admin',
    })

    expect(result.isSuccess).toBe(true)
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_STAGE_SATISFIED,
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: 'prop_001',
        user_id: 'user_admin',
        data: expect.objectContaining({
          stage_code: 'INIT',
          checkable_type: ACQ_LAND_SCHEDULE,
          checkable_id: 'prop_001',
        }),
      })
    )
  })

  it('does NOT publish CHECKLIST_STAGE_SATISFIED when mandatory items remain unsatisfied', async () => {
    mockGetStatusUseCase.execute.mockResolvedValueOnce({
      isSuccess: true,
      value: {
        isComplete: false,
        currentStage: { code: 'INIT' },
        stages: [
          {
            code: 'INIT',
            items: [
              { isMandatory: true, isSatisfied: false, stageCode: 'INIT' },
            ],
          },
        ],
        items: [
          { isMandatory: true, isSatisfied: false, stageCode: 'INIT' },
        ],
      },
    })

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: 'PROP_CL_001',
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
      userId: 'user_admin',
    })

    expect(result.isSuccess).toBe(true)
    expect(EventBus.publish).not.toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_STAGE_SATISFIED,
      })
    )
  })

  it('does NOT publish CHECKLIST_STAGE_SATISFIED when mandatory generated document is unsatisfied (K14)', async () => {
    mockGetStatusUseCase.execute.mockResolvedValueOnce({
      isSuccess: true,
      value: {
        isComplete: false,
        currentStage: { code: 'INIT' },
        stages: [
          {
            code: 'INIT',
            items: [
              { isMandatory: true, isSatisfied: true, type: 'user_input', stageCode: 'INIT' },
              { isMandatory: true, isSatisfied: false, type: 'generated_document', stageCode: 'INIT' },
            ],
          },
        ],
        items: [
          { isMandatory: true, isSatisfied: true, type: 'user_input', stageCode: 'INIT' },
          { isMandatory: true, isSatisfied: false, type: 'generated_document', stageCode: 'INIT' },
        ],
      },
    })

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: 'PROP_CL_001',
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
      userId: 'user_admin',
    })

    expect(result.isSuccess).toBe(true)
    expect(EventBus.publish).not.toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_STAGE_SATISFIED,
      })
    )
  })

  it('publishes CHECKLIST_STAGE_SATISFIED when all mandatory items including generated documents are satisfied (K14)', async () => {
    mockGetStatusUseCase.execute.mockResolvedValueOnce({
      isSuccess: true,
      value: {
        isComplete: true,
        currentStage: { code: 'INIT' },
        stages: [
          {
            code: 'INIT',
            items: [
              { isMandatory: true, isSatisfied: true, type: 'user_input', stageCode: 'INIT' },
              { isMandatory: true, isSatisfied: true, type: 'generated_document', stageCode: 'INIT' },
            ],
          },
        ],
        items: [
          { isMandatory: true, isSatisfied: true, type: 'user_input', stageCode: 'INIT' },
          { isMandatory: true, isSatisfied: true, type: 'generated_document', stageCode: 'INIT' },
        ],
      },
    })

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: 'PROP_CL_001',
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
      userId: 'user_admin',
    })

    expect(result.isSuccess).toBe(true)
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: KNOWN_EVENTS.CHECKLIST_STAGE_SATISFIED,
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: 'prop_001',
        user_id: 'user_admin',
        data: expect.objectContaining({
          stage_code: 'INIT',
          checkable_type: ACQ_LAND_SCHEDULE,
          checkable_id: 'prop_001',
        }),
      })
    )
  })
})
