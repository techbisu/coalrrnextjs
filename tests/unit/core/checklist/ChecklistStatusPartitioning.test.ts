import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { GetChecklistStatusUseCase } from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { ChecklistFullySatisfiedGuard } from '@/core/workflow/guards/ChecklistFullySatisfiedGuard'
import { ACQ_LAND_SCHEDULE, MODULE_CODES } from '@/core/config/module-codes.config'

describe('ChecklistStatusPartitioning Unit Tests', () => {
  let mockRepo: IChecklistRepository
  let mockRegistry: ChecklistContextRegistry
  let useCase: GetChecklistStatusUseCase
  const origEnv = process.env.CHECKLIST_BYPASS_GUARDS

  beforeEach(() => {
    delete process.env.CHECKLIST_BYPASS_GUARDS

    mockRepo = {
      findRulesByModule: vi.fn(),
      findSubmissions: vi.fn(),
      findSubmission: vi.fn(),
      upsertSubmission: vi.fn(),
    }

    mockRegistry = new ChecklistContextRegistry()
  })

  afterEach(() => {
    if (origEnv !== undefined) {
      process.env.CHECKLIST_BYPASS_GUARDS = origEnv
    } else {
      delete process.env.CHECKLIST_BYPASS_GUARDS
    }
  })

  it('partitions status when Stage 1 is satisfied and Stage 2 (active) has one unsatisfied mandatory item', async () => {
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1, // CBA Act: 1: INIT, 2: SECTION_4, 3: SECTION_7, 4: SECTION_9, 5: SECTION_11
        current_stage_cd: 'GAZETTE_S4_PENDING', // Maps to SECTION_4 (order 2)
      }),
    })

    useCase = new GetChecklistStatusUseCase(mockRepo, mockRegistry)

    const rules = [
      {
        id: '11111111-1111-1111-1111-111111111111',
        chk_id: '11111111-1111-1111-1111-111111111111',
        chk_code: 'INIT_DOC_01',
        title: 'Project Inception Note',
        is_mandatory: true,
      },
      {
        id: '22222222-2222-2222-2222-222222222222',
        chk_id: '22222222-2222-2222-2222-222222222222',
        chk_code: 'CBA_SECTION_4_FORM_IV',
        title: 'Section 4 Gazette Copy',
        is_mandatory: true,
      },
      {
        id: '33333333-3333-3333-3333-333333333333',
        chk_id: '33333333-3333-3333-3333-333333333333',
        chk_code: 'CBA_SECTION_7_ENQUIRY',
        title: 'Section 7 Enquiry Report',
        is_mandatory: true,
      },
    ]

    // Only Stage 1 rule is submitted/satisfied
    const submissions = [
      {
        chk_id: '11111111-1111-1111-1111-111111111111',
        status: 'SUBMITTED',
      },
    ]

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(rules as any)
    vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue(submissions as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
    })

    expect(result.isSuccess).toBe(true)
    const status = result.value

    expect(status.currentStage.code).toBe('SECTION_4')
    expect(status.currentStage.stepOrder).toBe(2)
    // Active stage (SECTION_4) has rule_02 unsatisfied
    expect(status.isCurrentStageComplete).toBe(false)
    expect(status.isCumulativeComplete).toBe(false)
    expect(status.isComplete).toBe(false)
  })

  it('partitions status when Stage 1 and Stage 2 (active) are satisfied, and future Stage 3 has items', async () => {
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1, // CBA Act
        current_stage_cd: 'GAZETTE_S4_PENDING', // SECTION_4 (order 2)
      }),
    })

    useCase = new GetChecklistStatusUseCase(mockRepo, mockRegistry)

    const rules = [
      {
        id: '11111111-1111-1111-1111-111111111111',
        chk_id: '11111111-1111-1111-1111-111111111111',
        chk_code: 'INIT_DOC_01',
        title: 'Project Inception Note',
        is_mandatory: true,
      },
      {
        id: '22222222-2222-2222-2222-222222222222',
        chk_id: '22222222-2222-2222-2222-222222222222',
        chk_code: 'CBA_SECTION_4_FORM_IV',
        title: 'Section 4 Gazette Copy',
        is_mandatory: true,
      },
      {
        id: '33333333-3333-3333-3333-333333333333',
        chk_id: '33333333-3333-3333-3333-333333333333',
        chk_code: 'CBA_SECTION_7_ENQUIRY',
        title: 'Section 7 Enquiry Report',
        is_mandatory: true,
      },
    ]

    // Stage 1 and Stage 2 are both satisfied; Stage 3 is not satisfied but is in future
    const submissions = [
      {
        chk_id: '11111111-1111-1111-1111-111111111111',
        status: 'SUBMITTED',
      },
      {
        chk_id: '22222222-2222-2222-2222-222222222222',
        status: 'APPROVED',
      },
    ]

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(rules as any)
    vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue(submissions as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
    })

    expect(result.isSuccess).toBe(true)
    const status = result.value

    expect(status.currentStage.code).toBe('SECTION_4')
    // Active stage items are all satisfied
    expect(status.isCurrentStageComplete).toBe(true)
    // Cumulative visible items (Stage 1 + Stage 2) are satisfied
    expect(status.isCumulativeComplete).toBe(true)
    expect(status.isComplete).toBe(true)
  })

  it('marks isCurrentStageComplete true but isCumulativeComplete false when historical stage is unsatisfied', async () => {
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1, // CBA Act
        current_stage_cd: 'GAZETTE_S4_PENDING', // SECTION_4 (order 2)
      }),
    })

    useCase = new GetChecklistStatusUseCase(mockRepo, mockRegistry)

    const rules = [
      {
        id: '11111111-1111-1111-1111-111111111111',
        chk_id: '11111111-1111-1111-1111-111111111111',
        chk_code: 'INIT_DOC_01',
        title: 'Project Inception Note',
        is_mandatory: true,
      },
      {
        id: '22222222-2222-2222-2222-222222222222',
        chk_id: '22222222-2222-2222-2222-222222222222',
        chk_code: 'CBA_SECTION_4_FORM_IV',
        title: 'Section 4 Gazette Copy',
        is_mandatory: true,
      },
    ]

    // Stage 1 is MISSING submission, but Stage 2 is satisfied
    const submissions = [
      {
        chk_id: '22222222-2222-2222-2222-222222222222',
        status: 'SUBMITTED',
      },
    ]

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(rules as any)
    vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue(submissions as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_001',
    })

    expect(result.isSuccess).toBe(true)
    const status = result.value

    expect(status.isCurrentStageComplete).toBe(true)
    expect(status.isCumulativeComplete).toBe(false)
  })

  describe('ChecklistFullySatisfiedGuard integration', () => {
    it('blocks forward transition when active stage is incomplete', async () => {
      const mockGetStatus = {
        execute: vi.fn().mockResolvedValue({
          isSuccess: true,
          value: {
            isCurrentStageComplete: false,
            currentStage: { code: 'SECTION_4' },
            items: [
              {
                ruleId: '22222222-2222-2222-2222-222222222222',
                label: 'Section 4 Gazette Copy',
                stageCode: 'SECTION_4',
                isMandatory: true,
                isSatisfied: false,
              },
            ],
          },
        }),
      } as any

      const guard = new ChecklistFullySatisfiedGuard(mockGetStatus)
      const res = await guard.checkPhaseChecklistRequirement(
        ACQ_LAND_SCHEDULE,
        'prop_123',
        'SECTION_4',
        'SECTION_7'
      )

      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('mandatory checklist items in stage "SECTION_4" are not satisfied')
      expect(res.error).toContain('Section 4 Gazette Copy')
    })

    it('allows forward transition when active stage is complete', async () => {
      const mockGetStatus = {
        execute: vi.fn().mockResolvedValue({
          isSuccess: true,
          value: {
            isCurrentStageComplete: true,
            currentStage: { code: 'SECTION_4' },
            items: [
              {
                ruleId: '22222222-2222-2222-2222-222222222222',
                label: 'Section 4 Gazette Copy',
                stageCode: 'SECTION_4',
                isMandatory: true,
                isSatisfied: true,
              },
            ],
          },
        }),
      } as any

      const guard = new ChecklistFullySatisfiedGuard(mockGetStatus)
      const res = await guard.checkPhaseChecklistRequirement(
        ACQ_LAND_SCHEDULE,
        'prop_123',
        'SECTION_4',
        'SECTION_7'
      )

      expect(res.isSuccess).toBe(true)
      expect(res.value).toBe(true)
    })

    it('exempts return / reject actions even if active stage is incomplete (DEC-18)', async () => {
      const mockGetStatus = {
        execute: vi.fn(), // Should not even be called
      } as any

      const guard = new ChecklistFullySatisfiedGuard(mockGetStatus)
      const res = await guard.checkPhaseChecklistRequirement(
        ACQ_LAND_SCHEDULE,
        'prop_123',
        'SECTION_4',
        'REJECTED'
      )

      expect(res.isSuccess).toBe(true)
      expect(res.value).toBe(true)
      expect(mockGetStatus.execute).not.toHaveBeenCalled()
    })

    it('bypasses checks when CHECKLIST_BYPASS_GUARDS is true', async () => {
      process.env.CHECKLIST_BYPASS_GUARDS = 'true'
      const mockGetStatus = {
        execute: vi.fn(),
      } as any

      const guard = new ChecklistFullySatisfiedGuard(mockGetStatus)
      const res = await guard.checkPhaseChecklistRequirement(
        ACQ_LAND_SCHEDULE,
        'prop_123',
        'SECTION_4',
        'SECTION_7'
      )

      expect(res.isSuccess).toBe(true)
      expect(res.value).toBe(true)
      expect(mockGetStatus.execute).not.toHaveBeenCalled()
    })
  })
})
