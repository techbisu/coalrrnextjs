import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GetChecklistStatusUseCase } from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import { UpdateChecklistSubmissionUseCase } from '@/core/checklist/usecases/UpdateChecklistSubmissionUseCase'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { ACQ_LAND_SCHEDULE, MODULE_CODES } from '@/core/config/module-codes.config'
import { sealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'
import { EventBus } from '@/core/notifications/EventBus'

describe('AdjacentMineVirtualRules Unit Tests', () => {
  let mockRepo: IChecklistRepository
  let mockRegistry: ChecklistContextRegistry
  const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

  beforeEach(() => {
    mockRepo = {
      findRulesByModule: vi.fn(),
      findSubmissions: vi.fn(),
      findSubmission: vi.fn(),
      upsertSubmission: vi.fn(),
    }

    mockRegistry = new ChecklistContextRegistry()

    vi.spyOn(sealDossierUseCase, 'assertMutationAllowed').mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: true,
      error: null,
    } as any)

    vi.spyOn(EventBus, 'publish').mockResolvedValue(undefined)
  })

  it('clones adjacent mine virtual rules preserving authentic UUID chk_id without string suffixes', async () => {
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1,
        current_stage_cd: 'GAZETTE_S4_PENDING',
        adjacent_mine_cds: ['MIN01', 'MIN02'],
      }),
    })

    const baseRuleUuid = 'a1111111-2222-3333-4444-555555555555'
    const rules = [
      {
        id: baseRuleUuid,
        chk_id: baseRuleUuid,
        chk_code: 'CBA_SECTION_4_FORM_IV',
        title: 'Section 4 Cross-Colliery NOC',
        requirement_type: 'generated_document',
        input_schema: {
          type: 'generated_document',
          context_source: 'adjacent_mine_cds',
          document_code: 'DOC_NOC',
        },
        is_mandatory: true,
      },
    ]

    // Only MIN01 has a submission
    const submissions = [
      {
        chk_id: baseRuleUuid,
        status: 'SUBMITTED',
        respondent_context: { context_id: 'MIN01' },
      },
    ]

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(rules as any)
    vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue(submissions as any)

    const getStatusUseCase = new GetChecklistStatusUseCase(mockRepo, mockRegistry)
    const result = await getStatusUseCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_999',
    })

    expect(result.isSuccess).toBe(true)
    const items = result.value.items

    // Expect 2 virtual items cloned for MIN01 and MIN02
    expect(items).toHaveLength(2)

    const min01Item = items.find((i: any) => i.contextId === 'MIN01')
    const min02Item = items.find((i: any) => i.contextId === 'MIN02')

    expect(min01Item).toBeDefined()
    expect(min02Item).toBeDefined()

    // DEC-6: Rule UUID must remain pure UUID without "_MIN01" suffix
    expect(min01Item.ruleId).toBe(baseRuleUuid)
    expect(min02Item.ruleId).toBe(baseRuleUuid)
    expect(UUID_PATTERN.test(min01Item.ruleId)).toBe(true)
    expect(UUID_PATTERN.test(min02Item.ruleId)).toBe(true)

    // Virtual keys provide distinct UI identity
    expect(min01Item.virtualKey).toBe(`${baseRuleUuid}_MIN01`)
    expect(min02Item.virtualKey).toBe(`${baseRuleUuid}_MIN02`)

    // Isolation: Submitting for MIN01 must NOT mark MIN02 as satisfied
    expect(min01Item.isSatisfied).toBe(true)
    expect(min02Item.isSatisfied).toBe(false)
  })

  it('persists submissions with respondent_context.context_id and validates UUID chk_id', async () => {
    const baseRuleUuid = 'b2222222-3333-4444-5555-666666666666'
    const rules = [
      {
        id: baseRuleUuid,
        chk_id: baseRuleUuid,
        chk_code: 'CBA_SECTION_4_FORM_IV',
        title: 'Section 4 Cross-Colliery NOC',
        is_mandatory: true,
      },
    ]

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(rules as any)
    vi.spyOn(mockRepo, 'upsertSubmission').mockImplementation(async (data: any) => ({
      checklist_submission_id: 'sub_123',
      ...data,
    }))

    const mockGetStatusUseCase = {
      execute: vi.fn().mockResolvedValue({
        isSuccess: true,
        value: {
          isCurrentStageComplete: true,
          currentStage: { code: 'INIT' },
          items: [],
        },
      }),
    }

    const updateUseCase = new UpdateChecklistSubmissionUseCase(mockRepo, mockRegistry, mockGetStatusUseCase as any)

    const res = await updateUseCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: baseRuleUuid,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_999',
      contextId: 'MIN01',
      userId: 'usr_abc',
    })

    expect(res.isSuccess).toBe(true)
    expect(mockRepo.upsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        chk_id: baseRuleUuid,
        respondent_context: expect.objectContaining({
          context_id: 'MIN01',
        }),
      })
    )

    // Confirm EventBus published with context_id
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          chk_id: baseRuleUuid,
          context_id: 'MIN01',
        }),
      })
    )
  })

  it('rejects submissions when rule has an invalid non-UUID chk_id', async () => {
    const nonUuidRuleId = 'non-uuid-mangled-string'
    const rules = [
      {
        id: nonUuidRuleId,
        chk_id: nonUuidRuleId,
        chk_code: 'INVALID_RULE',
        is_mandatory: true,
      },
    ]

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(rules as any)

    const updateUseCase = new UpdateChecklistSubmissionUseCase(mockRepo, mockRegistry)

    const res = await updateUseCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      chk_id: nonUuidRuleId,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_999',
      userId: 'usr_abc',
    })

    expect(res.isSuccess).toBe(false)
    expect(res.error).toContain('Invalid UUID for chk_id')
    expect(mockRepo.upsertSubmission).not.toHaveBeenCalled()
  })
})
