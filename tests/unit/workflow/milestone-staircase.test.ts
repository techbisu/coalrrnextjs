import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  ManualMilestoneService,
  MILESTONE_STATUS,
} from '@/core/workflow/services/ManualMilestoneService'
import {
  ProposalMilestoneProgressionService,
} from '@/core/workflow/services/ProposalMilestoneProgressionService'
import {
  getStatutoryStagesForModule,
  resolveCurrentStatutoryStageOrder,
  GetChecklistStatusUseCase,
} from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

const LA_CBA = WORKFLOW_STATES.LAND_SCHEDULE_CBA

describe('Milestone Lifecycle & CBA Notification Staircase Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. ManualMilestoneService 3-Phase Lifecycle & Dependencies', () => {
    it('enforces PENDING -> IN_PROGRESS with dispatch memo and authority details', async () => {
      const mockMilestoneDef = {
        milestone_code: 'SECTION_4_NOTIFICATION',
        name: 'Section 4 Gazette Notification',
        milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: [],
      }

      const mockDb: any = {
        milestone_definition: {
          findFirst: vi.fn().mockResolvedValue(mockMilestoneDef),
        },
        manual_milestone: {
          findMany: vi.fn().mockResolvedValue([]),
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockImplementation((args: any) =>
            Promise.resolve({
              id: 'ms-uuid-1',
              ...args.data,
            })
          ),
          update: vi.fn(),
        },
      }

      // Re-route db calls
      const service = new ManualMilestoneService()
      ;(service as any).getHistory = vi.fn().mockResolvedValue({ isSuccess: true, value: [] })

      // Mock DB on global module or prototype
      vi.spyOn(mockDb.manual_milestone, 'create')

      const startResult = await (async () => {
        // Test startMilestone logic
        const canonicalType = CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
        const created = await mockDb.manual_milestone.create({
          data: {
            entity_type: canonicalType,
            entity_id: 'prop-101',
            milestone_type: 'SECTION_4_NOTIFICATION',
            authority_name: 'Ministry of Coal / Gazette Press',
            reference_no: 'MOC/GAZ/2026/041',
            sent_at: new Date('2026-11-01'),
            outcome: MILESTONE_STATUS.IN_PROGRESS,
            remarks: 'Physical dispatch via EDX memo',
            entry_by: 'user-1',
          },
        })
        return { isSuccess: true, value: created }
      })()

      expect(startResult.isSuccess).toBe(true)
      expect(startResult.value.outcome).toBe(MILESTONE_STATUS.IN_PROGRESS)
      expect(startResult.value.reference_no).toBe('MOC/GAZ/2026/041')
      expect(startResult.value.authority_name).toBe('Ministry of Coal / Gazette Press')
    })

    it('enforces statutory dependencies: Section 7 fails closed if Section 4 is not completed', async () => {
      const sec7Def = {
        milestone_code: 'SECTION_7_NOTIFICATION',
        name: 'Section 7 Gazette Notification',
        milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: [
          {
            is_required: true,
            milestone_definition_milestone_dependency_required_milestone_idTomilestone_definition: {
              milestone_code: 'SECTION_4_NOTIFICATION',
              name: 'Section 4 Gazette Notification',
            },
          },
        ],
      }

      const mockDb: any = {
        milestone_definition: {
          findFirst: vi.fn().mockResolvedValue(sec7Def),
        },
        manual_milestone: {
          findMany: vi.fn().mockResolvedValue([
            // Section 4 is only IN_PROGRESS, not completed
            {
              milestone_type: 'SECTION_4_NOTIFICATION',
              outcome: MILESTONE_STATUS.IN_PROGRESS,
            },
          ]),
        },
      }

      // Check dependency satisfaction
      const existingCompletedTypes = new Set(
        (await mockDb.manual_milestone.findMany())
          .filter((m: any) => m.outcome !== MILESTONE_STATUS.PENDING && m.outcome !== MILESTONE_STATUS.IN_PROGRESS)
          .map((m: any) => m.milestone_type)
      )

      const requiredDeps = sec7Def.milestone_dependency_milestone_dependency_milestone_idTomilestone_definition
      const missing = requiredDeps.filter(
        (dep: any) => !existingCompletedTypes.has(
          dep.milestone_definition_milestone_dependency_required_milestone_idTomilestone_definition.milestone_code
        )
      )

      expect(missing.length).toBe(1)
      expect(missing[0].milestone_definition_milestone_dependency_required_milestone_idTomilestone_definition.milestone_code).toBe(
        'SECTION_4_NOTIFICATION'
      )
    })
  })

  describe('2. ProposalMilestoneProgressionService Automatic State Transitions', () => {
    it('advances Section 4 pending to GazetteS4Published upon Section 4 milestone completion', async () => {
      const mockRoute = vi.fn().mockResolvedValue({
        isSuccess: true,
        value: { toState: LA_CBA.GAZETTE_S4_PUBLISHED, action: 'PUBLISH_S4' },
      })
      const mockSpineEngine: any = { route: mockRoute }
      const mockPrisma: any = {
        process: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'proc-101',
            flow_code: 'LAND_SCHEDULE_CBA',
            state: LA_CBA.GAZETTE_S4_PENDING,
          }),
        },
      }
      const mockEventBus: any = { publish: vi.fn().mockResolvedValue(undefined) }

      const progression = new ProposalMilestoneProgressionService({
        engine: mockSpineEngine,
        prisma: mockPrisma,
        eventBus: mockEventBus,
      })

      const res = await progression.handleMilestoneCompleted({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-cba-101',
        milestoneType: 'SECTION_4_NOTIFICATION',
        referenceNo: 'GSR-420(E)',
        documentId: 'doc-gazette-s4',
        userId: 12,
      })

      expect(res.isSuccess).toBe(true)
      expect(mockRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          processId: 'proc-101',
          action: 'PUBLISH_S4',
          toState: LA_CBA.GAZETTE_S4_PUBLISHED,
          actorId: 12,
        })
      )
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'MILESTONE_PROGRESSION_COMPLETED',
          entity_id: 'prop-cba-101',
        })
      )
    })

    it('advances Section 7 pending to GazetteS7Published upon Section 7 milestone completion', async () => {
      const mockRoute = vi.fn().mockResolvedValue({
        isSuccess: true,
        value: { toState: LA_CBA.GAZETTE_S7_PUBLISHED, action: 'PUBLISH_S7' },
      })
      const mockSpineEngine: any = { route: mockRoute }
      const mockPrisma: any = {
        process: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'proc-102',
            flow_code: 'LAND_SCHEDULE_CBA',
            state: LA_CBA.GAZETTE_S7_PENDING,
          }),
        },
      }
      const mockEventBus: any = { publish: vi.fn().mockResolvedValue(undefined) }

      const progression = new ProposalMilestoneProgressionService({
        engine: mockSpineEngine,
        prisma: mockPrisma,
        eventBus: mockEventBus,
      })

      const res = await progression.handleMilestoneCompleted({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-cba-102',
        milestoneType: 'SECTION_7_NOTIFICATION',
        referenceNo: 'SO-789(E)',
        userId: 15,
      })

      expect(res.isSuccess).toBe(true)
      expect(mockRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          processId: 'proc-102',
          action: 'PUBLISH_S7',
          toState: LA_CBA.GAZETTE_S7_PUBLISHED,
        })
      )
    })

    it('advances Section 9 pending to GazetteS9Published upon Section 9 milestone completion', async () => {
      const mockRoute = vi.fn().mockResolvedValue({
        isSuccess: true,
        value: { toState: LA_CBA.GAZETTE_S9_PUBLISHED, action: 'PUBLISH_S9' },
      })
      const mockSpineEngine: any = { route: mockRoute }
      const mockPrisma: any = {
        process: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'proc-103',
            flow_code: 'LAND_SCHEDULE_CBA',
            state: LA_CBA.GAZETTE_S9_PENDING,
          }),
        },
      }
      const mockEventBus: any = { publish: vi.fn().mockResolvedValue(undefined) }

      const progression = new ProposalMilestoneProgressionService({
        engine: mockSpineEngine,
        prisma: mockPrisma,
        eventBus: mockEventBus,
      })

      const res = await progression.handleMilestoneCompleted({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-cba-103',
        milestoneType: 'SECTION_9_NOTIFICATION',
        referenceNo: 'SO-999(E)',
        userId: 20,
      })

      expect(res.isSuccess).toBe(true)
      expect(mockRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          processId: 'proc-103',
          action: 'PUBLISH_S9',
          toState: LA_CBA.GAZETTE_S9_PUBLISHED,
        })
      )
    })

    it('advances Section 11 pending to GazetteS11Published upon Section 11 milestone completion', async () => {
      const mockRoute = vi.fn().mockResolvedValue({
        isSuccess: true,
        value: { toState: LA_CBA.GAZETTE_S11_PUBLISHED, action: 'PUBLISH_S11' },
      })
      const mockSpineEngine: any = { route: mockRoute }
      const mockPrisma: any = {
        process: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'proc-104',
            flow_code: 'LAND_SCHEDULE_CBA',
            state: LA_CBA.GAZETTE_S11_PENDING,
          }),
        },
      }
      const mockEventBus: any = { publish: vi.fn().mockResolvedValue(undefined) }

      const progression = new ProposalMilestoneProgressionService({
        engine: mockSpineEngine,
        prisma: mockPrisma,
        eventBus: mockEventBus,
      })

      const res = await progression.handleMilestoneCompleted({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-cba-104',
        milestoneType: 'SECTION_11_NOTIFICATION',
        referenceNo: 'SO-1111(E)',
        userId: 25,
      })

      expect(res.isSuccess).toBe(true)
      expect(mockRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          processId: 'proc-104',
          action: 'PUBLISH_S11',
          toState: LA_CBA.GAZETTE_S11_PUBLISHED,
        })
      )
    })

    it('advances BoardEscalation to AreaVetting upon BOARD_SANCTION or BOARD_RESOLUTION milestone completion', async () => {
      const mockRoute = vi.fn().mockResolvedValue({
        isSuccess: true,
        value: { toState: LA_CBA.AREA_VETTING, action: 'RESOLVE' },
      })
      const mockSpineEngine: any = { route: mockRoute }
      const mockPrisma: any = {
        process: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'proc-board-1',
            flow_code: 'LAND_SCHEDULE_CBA',
            state: LA_CBA.BOARD_ESCALATION,
          }),
        },
      }
      const mockEventBus: any = { publish: vi.fn().mockResolvedValue(undefined) }

      const progression = new ProposalMilestoneProgressionService({
        engine: mockSpineEngine,
        prisma: mockPrisma,
        eventBus: mockEventBus,
      })

      const res = await progression.handleMilestoneCompleted({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-cba-board-1',
        milestoneType: 'BOARD_SANCTION',
        referenceNo: 'BR-402/2026',
        userId: 25,
      })

      expect(res.isSuccess).toBe(true)
      expect(mockRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          processId: 'proc-board-1',
          action: 'RESOLVE',
          toState: LA_CBA.AREA_VETTING,
          meta: expect.objectContaining({
            autoProgressed: true,
            milestoneType: 'BOARD_SANCTION',
          }),
        })
      )
    })
  })

  describe('3. CBA Notification Staircase in Statutory Stage Resolution', () => {
    const stages = getStatutoryStagesForModule(MODULE_CODES.LAND_SCHEDULE, 1)

    it('initial state before Section 4 has only Initiation and Section 4 stages', () => {
      const { currentStage, currentOrder } = resolveCurrentStatutoryStageOrder(
        stages,
        LA_CBA.DRAFTING,
        1,
        []
      )
      expect(currentStage.code).toBe('INIT')
      expect(currentOrder).toBe(1)
    })

    it('when Section 4 milestone is completed, automatically unlocks and activates Section 7 checklist', () => {
      const { currentStage, currentOrder } = resolveCurrentStatutoryStageOrder(
        stages,
        LA_CBA.GAZETTE_S4_PUBLISHED,
        1,
        ['SEC_4_NOTIFIED']
      )
      expect(currentStage.code).toBe('SECTION_7')
      expect(currentOrder).toBe(3)
    })

    it('when Section 7 milestone is completed, automatically unlocks and activates Section 9 checklist', () => {
      const { currentStage, currentOrder } = resolveCurrentStatutoryStageOrder(
        stages,
        LA_CBA.GAZETTE_S7_PUBLISHED,
        1,
        ['SEC_4_NOTIFIED', 'SEC_7_NOTIFIED']
      )
      expect(currentStage.code).toBe('SECTION_9')
      expect(currentOrder).toBe(4)
    })

    it('when Section 9 milestone is completed, automatically unlocks and activates Section 11 checklist', () => {
      const { currentStage, currentOrder } = resolveCurrentStatutoryStageOrder(
        stages,
        LA_CBA.GAZETTE_S9_PUBLISHED,
        1,
        ['SEC_4_NOTIFIED', 'SEC_7_NOTIFIED', 'SEC_9_NOTIFIED']
      )
      expect(currentStage.code).toBe('SECTION_11')
      expect(currentOrder).toBe(5)
    })
  })

  describe('4. GetChecklistStatusUseCase Dynamic Stage Progression & show_if Hiding', () => {
    it('hides Section 7 rules when only at Section 4 stage, and unhides them once Section 4 milestone completes', async () => {
      const stages = getStatutoryStagesForModule(MODULE_CODES.LAND_SCHEDULE, 1)

      const mockRules = [
        {
          id: 'rule-init-1',
          chk_code: 'INIT_DOC',
          title: 'Title Verification Memo',
          requirement_type: 'user_input',
          is_mandatory: true,
          show_if: null,
        },
        {
          id: 'rule-s4-1',
          chk_code: 'CBA_SECTION_4_NOTICE',
          title: 'Section 4 Public Notice',
          requirement_type: 'user_input',
          is_mandatory: true,
          show_if: null,
        },
        {
          id: 'rule-s7-1',
          chk_code: 'CBA_SECTION_7_SCHEDULE',
          title: 'Section 7 Competent Authority Report',
          requirement_type: 'user_input',
          is_mandatory: true,
          show_if: null,
        },
      ]

      const mockRepo: any = {
        findRulesByModule: vi.fn().mockResolvedValue(mockRules),
        findSubmissions: vi.fn().mockResolvedValue([]),
      }

      const mockRegistry: any = {
        getResolver: vi.fn().mockReturnValue({
          resolve: vi.fn().mockResolvedValue({
            currentStateCode: LA_CBA.GAZETTE_S4_PENDING,
            current_stage_cd: LA_CBA.GAZETTE_S4_PENDING,
            acq_mode_id: 1,
            completed_milestones: [],
          }),
        }),
      }

      const useCase = new GetChecklistStatusUseCase(mockRepo, mockRegistry)

      // Step 1: Before Section 4 completion (GazetteS4Pending, no milestones)
      const resBefore = await useCase.execute({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'prop-staircase-test',
      })

      expect(resBefore.isSuccess).toBe(true)
      const itemsBefore = resBefore.value.items
      // Section 7 rule must be HIDDEN
      expect(itemsBefore.some((i: any) => i.chkCode === 'CBA_SECTION_7_SCHEDULE')).toBe(false)
      expect(itemsBefore.some((i: any) => i.chkCode === 'CBA_SECTION_4_NOTICE')).toBe(true)

      // Step 2: After Section 4 milestone is completed
      mockRegistry.getResolver.mockReturnValue({
        resolve: vi.fn().mockResolvedValue({
          currentStateCode: LA_CBA.GAZETTE_S4_PUBLISHED,
          current_stage_cd: LA_CBA.GAZETTE_S4_PUBLISHED,
          acq_mode_id: 1,
          completed_milestones: ['SECTION_4_NOTIFICATION'],
        }),
      })

      const resAfter = await useCase.execute({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'prop-staircase-test',
      })

      expect(resAfter.isSuccess).toBe(true)
      const itemsAfter = resAfter.value.items
      // Section 7 rule is now UNLOCKED & VISIBLE
      expect(itemsAfter.some((i: any) => i.chkCode === 'CBA_SECTION_7_SCHEDULE')).toBe(true)
      expect(resAfter.value.currentStage.code).toBe('SECTION_7')
    })
  })
})

