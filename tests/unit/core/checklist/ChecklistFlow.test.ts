import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GetChecklistStatusUseCase } from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { ACQ_LAND_SCHEDULE, MODULE_CODES } from '@/core/config/module-codes.config'

describe('Checklist Flow Unit Tests', () => {
  let mockRepo: IChecklistRepository
  let mockRegistry: ChecklistContextRegistry
  let useCase: GetChecklistStatusUseCase

  beforeEach(() => {
    mockRepo = {
      findRulesByModule: vi.fn(),
      findSubmissions: vi.fn(),
      findSubmission: vi.fn(),
      upsertSubmission: vi.fn(),
    }

    mockRegistry = new ChecklistContextRegistry()
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 6, // Direct Purchase
        projectId: 'proj_101',
      })
    })

    useCase = new GetChecklistStatusUseCase(mockRepo, mockRegistry)
  })

  it('should filter checklist rules based on show_if condition (Direct Purchase acq_mode_id = 6)', async () => {
    const rules = [
      {
        id: 'rule_01',
        chk_id: 'rule_01',
        chk_code: 'PROP_CL_001',
        title: 'Title Search Report',
        is_mandatory: true,
        show_if: { acq_mode_id: 6 },
      },
      {
        id: 'rule_02',
        chk_id: 'rule_02',
        chk_code: 'PROP_CL_002',
        title: 'CBA Section 4 Notification',
        is_mandatory: true,
        show_if: { acq_mode_id: 1 }, // CBA Act mode only
      }
    ]

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(rules as any)
    vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue([])

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'proposal_123',
    })

    expect(result.isSuccess).toBe(true)
    const data = result.value
    // Should include rule_01 (acq_mode_id = 6) and exclude rule_02 (acq_mode_id = 1)
    expect(data.items).toHaveLength(1)
    expect(data.items[0].ruleId).toBe('rule_01')
    expect(data.isComplete).toBe(false)
  })

  it('should mark checklist complete when all mandatory items have valid submissions', async () => {
    const rules = [
      {
        id: 'rule_01',
        chk_id: 'rule_01',
        chk_code: 'PROP_CL_001',
        title: 'Title Search Report',
        is_mandatory: true,
        show_if: { acq_mode_id: 6 },
      }
    ]

    const submissions = [
      {
        chk_id: 'rule_01',
        requirement_id: 'rule_01',
        checkable_type: ACQ_LAND_SCHEDULE,
        checkable_id: 'proposal_123',
        status: 'SUBMITTED',
      }
    ]

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(rules as any)
    vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue(submissions as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'proposal_123',
    })

    expect(result.isSuccess).toBe(true)
    const data = result.value
    expect(data.isComplete).toBe(true)
    expect(data.items).toHaveLength(1)
    expect(data.items[0].submission.status).toBe('SUBMITTED')
  })

  it('should support inherit_from parent checklist submissions automatically', async () => {
    const rules = [
      {
        id: 'rule_03',
        chk_id: 'rule_03',
        chk_code: 'PROP_CL_003',
        title: 'Project Feasibility Certificate',
        is_mandatory: true,
        show_if: { acq_mode_id: 6 },
        inherit_from: {
          parent_checkable_type: 'PROJECT',
          parent_rule_id: 'rule_03'
        }
      }
    ]

    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 6,
        parentId: 'project_999'
      })
    })

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(rules as any)
    vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue([])
    vi.spyOn(mockRepo, 'findSubmission').mockResolvedValue({
      chk_id: 'rule_03',
      requirement_id: 'rule_03',
      checkable_type: 'PROJECT',
      checkable_id: 'project_999',
      status: 'APPROVED'
    } as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'proposal_123',
    })

    expect(result.isSuccess).toBe(true)
    const data = result.value
    expect(data.isComplete).toBe(true)
    expect(data.items[0].submission.status).toBe('AUTO_SATISFIED')
  })

  it('should unlock CBA statutory stages progressively based on workflow state', async () => {
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1, // CBA Act
        current_stage_cd: 'CBA_SECTION_4_DRAFTING',
      })
    })

    const rules = [
      { id: 'r1', chk_code: 'INIT_DOCS', title: 'Initial Boundary & Records', is_mandatory: true },
      { id: 'r2', chk_code: 'CBA_SECTION_4_NOTIF', title: 'Section 4 Draft Notice', is_mandatory: true },
      { id: 'r3', chk_code: 'CBA_SECTION_7_REPORT', title: 'Section 7 Report', is_mandatory: true },
      { id: 'r4', chk_code: 'CBA_SECTION_9_DECL', title: 'Section 9 Declaration', is_mandatory: true },
      { id: 'r5', chk_code: 'CBA_SECTION_11_VEST', title: 'Section 11 Vesting Order', is_mandatory: true },
    ]

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(rules as any)
    vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue([])

    // At SECTION 4 state, only INIT (order 1) and SECTION_4 (order 2) should be unlocked
    const resultSec4 = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_cba_1',
    })

    expect(resultSec4.isSuccess).toBe(true)
    const stagesSec4 = resultSec4.value.stages
    expect(stagesSec4.map((s: any) => s.code)).toEqual(['INIT', 'SECTION_4'])
    expect(stagesSec4[0].status).toBe('COMPLETED')
    expect(stagesSec4[1].status).toBe('CURRENT')
    // Section 7, 9, 11 are not in stages and items are hidden
    expect(resultSec4.value.items.map((i: any) => i.chkCode)).toEqual(['INIT_DOCS', 'CBA_SECTION_4_NOTIF'])

    // Progress workflow state to Section 9
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1,
        current_stage_cd: 'CBA_SECTION_9_HEARING',
      })
    })

    const resultSec9 = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_cba_1',
    })

    expect(resultSec9.isSuccess).toBe(true)
    const stagesSec9 = resultSec9.value.stages
    expect(stagesSec9.map((s: any) => s.code)).toEqual(['INIT', 'SECTION_4', 'SECTION_7', 'SECTION_9'])
    expect(stagesSec9.find((s: any) => s.code === 'SECTION_9').status).toBe('CURRENT')
    expect(stagesSec9.find((s: any) => s.code === 'SECTION_4').status).toBe('COMPLETED')
    expect(stagesSec9.find((s: any) => s.code === 'SECTION_4').isReadOnly).toBe(true)
  })

  it('should preserve real workflow state in current_stage_cd and current_state during show_if evaluation', async () => {
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1, // CBA Act
        current_stage_cd: 'Drafting',
      })
    })

    const rules = [
      {
        id: 'r_drafting',
        chk_code: 'INIT_DRAFTING_DOCS',
        title: 'Drafting Phase Checklist',
        is_mandatory: true,
        // Rule checks the real workflow state (Drafting)
        show_if: { current_stage_cd: 'Drafting' },
      },
      {
        id: 'r_approved',
        chk_code: 'INIT_APPROVED_DOCS',
        title: 'Approved Phase Checklist',
        is_mandatory: true,
        show_if: { current_stage_cd: 'Approved' },
      },
      {
        id: 'r_statutory',
        chk_code: 'INIT_STATUTORY_RULE',
        title: 'Statutory Stage Rule',
        is_mandatory: true,
        // Rule can also check statutory_stage explicitly
        show_if: { statutory_stage: 'INIT' },
      }
    ]

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(rules as any)
    vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue([])

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_drafting_1',
    })

    expect(result.isSuccess).toBe(true)
    const itemCodes = result.value.items.map((i: any) => i.chkCode)
    // r_drafting must be shown because current_stage_cd is 'Drafting'
    expect(itemCodes).toContain('INIT_DRAFTING_DOCS')
    // r_statutory must be shown because statutory_stage is 'INIT'
    expect(itemCodes).toContain('INIT_STATUTORY_RULE')
    // r_approved must NOT be shown because current_stage_cd is 'Drafting', not 'Approved'
    expect(itemCodes).not.toContain('INIT_APPROVED_DOCS')
  })

  it('should accurately resolve statutory stage order for canonical workflow states without substring collisions', async () => {
    // 1. CBA Sec7Preparation -> SECTION_7
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1, // CBA Act
        current_stage_cd: 'Sec7Preparation',
      })
    })

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue([])
    vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue([])

    const resultSec7 = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_sec7_1',
    })
    expect(resultSec7.isSuccess).toBe(true)
    const stagesSec7 = resultSec7.value.stages
    expect(stagesSec7.map((s: any) => s.code)).toEqual(['INIT', 'SECTION_4', 'SECTION_7'])
    expect(stagesSec7.find((s: any) => s.code === 'SECTION_7').status).toBe('CURRENT')
    expect(stagesSec7.find((s: any) => s.code === 'SECTION_4').status).toBe('COMPLETED')

    // 2. RFCTLARR Sec19Pending vs StateLaApplicationPending
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 3, // RFCTLARR
        current_stage_cd: 'StateLaApplicationPending',
      })
    })

    const resultStateLa = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_rfctlarr_1',
    })
    expect(resultStateLa.isSuccess).toBe(true)
    const stagesStateLa = resultStateLa.value.stages
    expect(stagesStateLa.map((s: any) => s.code)).toEqual(['INIT', 'STATE_LA'])
    expect(stagesStateLa.find((s: any) => s.code === 'STATE_LA').status).toBe('CURRENT')
  })
})


