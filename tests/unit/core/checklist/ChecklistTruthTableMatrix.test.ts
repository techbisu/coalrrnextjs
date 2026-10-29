import { describe, it, test, expect, vi, beforeEach } from 'vitest'
import { GetChecklistStatusUseCase } from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import type { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { ACQ_MODE_ID, MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

/**
 * Task 1: Parameterized Cross-Regime Truth-Table Test Matrix (T1)
 *
 * Verifies statutory rule evaluation across:
 * - Regime 1: CBA Act 1957 (acq_mode_id = 1) across stages INIT, SECTION_4, SECTION_7, SECTION_9, SECTION_11
 * - Regime 2: Direct Purchase (acq_mode_id = 6) across stages INIT, NEGOTIATION, DEED_EXECUTION, MUTATION
 * - Regime 3: RFCTLARR Act 2013 (acq_mode_id = 2) across stages INIT, STATE_LA, SEC_19, MUTATION
 *
 * Dimension 2 Condition Facts:
 * - has_tribal_land (Gram Sabha / CNT Sec 46 clearance)
 * - has_forest_land (Forest clearance Stage-I/II)
 * - has_debottar_land (Endowment / Wakf clearance)
 * - adjacent_mine_cds (Form-VII multi-target cross-colliery clearances)
 * - has_disputed_land (Title dispute reference clearances)
 */

describe('ChecklistTruthTableMatrix — Parameterized Cross-Regime Evaluation', () => {
  let mockRepo: IChecklistRepository
  let registry: ChecklistContextRegistry
  let useCase: GetChecklistStatusUseCase

  // Canonical rule UUIDs
  const RULES = {
    // Universal Initiation Rules
    REVENUE_PLAN: {
      id: '10000000-0000-0000-0000-000000000001',
      chk_id: '10000000-0000-0000-0000-000000000001',
      chk_code: 'REVENUE_PLAN',
      title: 'Revenue Plan',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'in', field: 'acq_mode', value: [1, 2, 6] },
    },
    APPROVED_PR_SCHEME: {
      id: '10000000-0000-0000-0000-000000000002',
      chk_id: '10000000-0000-0000-0000-000000000002',
      chk_code: 'APPROVED_PR_SCHEME',
      title: 'Approved PR Scheme',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'in', field: 'acq_mode', value: [1, 2, 6] },
    },
    FOREST_CLEARANCE: {
      id: '10000000-0000-0000-0000-000000000003',
      chk_id: '10000000-0000-0000-0000-000000000003',
      chk_code: 'FOREST_CLEARANCE',
      title: 'Forest Clearance Certificate',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: {
        and: [
          { op: 'in', field: 'acq_mode', value: [1, 2, 6] },
          { op: 'eq', field: 'has_forest_land', value: true },
        ],
      },
    },
    TRIBAL_LAND_APPROVAL: {
      id: '10000000-0000-0000-0000-000000000004',
      chk_id: '10000000-0000-0000-0000-000000000004',
      chk_code: 'TRIBAL_LAND_APPROVAL',
      title: 'District Authority Approval for Tribal Land',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: {
        and: [
          { op: 'in', field: 'acq_mode', value: [1, 2, 6] },
          { op: 'eq', field: 'has_tribal_land', value: true },
        ],
      },
    },
    DEBOTTAR_LAND_APPROVAL: {
      id: '10000000-0000-0000-0000-000000000005',
      chk_id: '10000000-0000-0000-0000-000000000005',
      chk_code: 'DEBOTTAR_LAND_APPROVAL',
      title: 'District Judge / State Approval for Debottar Land',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: {
        and: [
          { op: 'in', field: 'acq_mode', value: [1, 2, 6] },
          { op: 'eq', field: 'has_debottar_land', value: true },
        ],
      },
    },
    DISPUTED_LAND_APPROVAL: {
      id: '10000000-0000-0000-0000-000000000006',
      chk_id: '10000000-0000-0000-0000-000000000006',
      chk_code: 'DISPUTED_LAND_APPROVAL',
      title: 'AGM Approval for Disputed Land Tribunal Deposition',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: {
        and: [
          { op: 'in', field: 'acq_mode', value: [1, 2, 6] },
          { op: 'eq', field: 'has_disputed_land', value: true },
        ],
      },
    },
    FORM_VII: {
      id: '10000000-0000-0000-0000-000000000007',
      chk_id: '10000000-0000-0000-0000-000000000007',
      chk_code: 'FORM_VII',
      title: 'Form-VII — Cross-Colliery Reconciliation',
      is_mandatory: true,
      requirement_type: 'generated_document',
      input_schema: {
        context_source: 'adjacent_mine_cds',
        document_code: 'FORM_VII',
        template_code: 'FORM_VII',
      },
      show_if: {
        and: [
          { op: 'in', field: 'acq_mode', value: [1, 2, 6] },
          { op: 'eq', field: 'is_cross_colliery', value: true },
        ],
      },
    },

    // CBA Specific Stage Rules
    CBA_SECTION_4_APP: {
      id: '20000000-0000-0000-0000-000000000001',
      chk_id: '20000000-0000-0000-0000-000000000001',
      chk_code: 'CBA_SECTION_4_APPLICATION',
      title: 'Application for Section 4 Gazette Notification',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
    },
    CBA_SECTION_7_APP: {
      id: '20000000-0000-0000-0000-000000000002',
      chk_id: '20000000-0000-0000-0000-000000000002',
      chk_code: 'CBA_SECTION_7_APPLICATION',
      title: 'Application for Section 7 Gazette Notification',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
    },
    CBA_SECTION_9_APP: {
      id: '20000000-0000-0000-0000-000000000003',
      chk_id: '20000000-0000-0000-0000-000000000003',
      chk_code: 'CBA_SECTION_9_APPLICATION',
      title: 'Application for Section 9 Gazette Notification',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
    },
    CBA_SECTION_11_APP: {
      id: '20000000-0000-0000-0000-000000000004',
      chk_id: '20000000-0000-0000-0000-000000000004',
      chk_code: 'CBA_SECTION_11_APPLICATION',
      title: 'Application for Section 11 Gazette Notification',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
    },

    // Direct Purchase Specific Stage Rules
    DP_TITLE_SEARCH: {
      id: '30000000-0000-0000-0000-000000000001',
      chk_id: '30000000-0000-0000-0000-000000000001',
      chk_code: 'LANDOWNER_TITLE_SEARCH_13_YEARS',
      title: 'Landowner Title Search Report — 13 Years',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'eq', field: 'acq_mode', value: 6 },
    },
    DP_FORM_XVI: {
      id: '30000000-0000-0000-0000-000000000002',
      chk_id: '30000000-0000-0000-0000-000000000002',
      chk_code: 'FORM_XVI',
      title: 'Form-XVI — Five-Point Certificate',
      is_mandatory: true,
      requirement_type: 'generated_document',
      input_schema: { template_code: 'FORM_XVI', document_code: 'FORM_XVI' },
      show_if: { op: 'in', field: 'acq_mode', value: [1, 2, 6] },
    },
    DP_NEGOTIATION: {
      id: '30000000-0000-0000-0000-000000000003',
      chk_id: '30000000-0000-0000-0000-000000000003',
      chk_code: 'DP_NEGOTIATION_MINUTES',
      title: 'Tripartite Negotiation Committee Minutes',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'eq', field: 'acq_mode', value: 6 },
    },
    DP_DEED_EXECUTION: {
      id: '30000000-0000-0000-0000-000000000004',
      chk_id: '30000000-0000-0000-0000-000000000004',
      chk_code: 'DP_DEED_EXECUTION_CERT',
      title: 'Registered Sale Deed Execution Copy',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'eq', field: 'acq_mode', value: 6 },
    },
    DP_MUTATION: {
      id: '30000000-0000-0000-0000-000000000005',
      chk_id: '30000000-0000-0000-0000-000000000005',
      chk_code: 'DP_MUTATION_HANDOVER',
      title: 'Land Mutation & Physical Handover Certificate',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'eq', field: 'acq_mode', value: 6 },
    },

    // RFCTLARR Specific Stage Rules
    RFCTLARR_STATE_LA: {
      id: '40000000-0000-0000-0000-000000000001',
      chk_id: '40000000-0000-0000-0000-000000000001',
      chk_code: 'RFCTLARR_STATE_LA_APPLICATION',
      title: 'State Land Acquisition Application',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'eq', field: 'acq_mode', value: 2 },
    },
    RFCTLARR_COST_DEPOSIT: {
      id: '40000000-0000-0000-0000-000000000002',
      chk_id: '40000000-0000-0000-0000-000000000002',
      chk_code: 'RFCTLARR_COST_DEPOSIT_CHALLAN',
      title: 'Administrative Cost Deposit Challan',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'eq', field: 'acq_mode', value: 2 },
    },
    RFCTLARR_SEC19: {
      id: '40000000-0000-0000-0000-000000000003',
      chk_id: '40000000-0000-0000-0000-000000000003',
      chk_code: 'RFCTLARR_SEC19_DECLARATION',
      title: 'Section 19 Gazette Declaration',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'eq', field: 'acq_mode', value: 2 },
    },
    RFCTLARR_MUTATION: {
      id: '40000000-0000-0000-0000-000000000004',
      chk_id: '40000000-0000-0000-0000-000000000004',
      chk_code: 'RFCTLARR_MUTATION_AWARD',
      title: 'Final Award & Mutation Copy',
      is_mandatory: true,
      requirement_type: 'document',
      show_if: { op: 'eq', field: 'acq_mode', value: 2 },
    },
  }

  const allRulesList = Object.values(RULES)

  beforeEach(() => {
    mockRepo = {
      findRulesByModule: vi.fn().mockResolvedValue(allRulesList),
      findSubmissions: vi.fn().mockResolvedValue([]),
      findSubmission: vi.fn().mockResolvedValue(null),
      upsertSubmission: vi.fn(),
    }

    registry = new ChecklistContextRegistry()
    useCase = new GetChecklistStatusUseCase(mockRepo, registry)
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // Section 1: CBA Act 1957 Statutory Stage Progression Matrix (5 Stages)
  // ═══════════════════════════════════════════════════════════════════════════
  describe('CBA Act 1957 (acq_mode_id = 1) Statutory Progression Matrix', () => {
    const cbaProgressionTable = [
      {
        stageDesc: 'Stage 1: INIT (Drafting)',
        workflowState: 'Drafting',
        expectedStageCode: 'INIT',
        expectedStepOrder: 1,
        expectedVisibleStages: 1,
      },
      {
        stageDesc: 'Stage 2: SECTION_4 (Gazette S4 Pending)',
        workflowState: 'GAZETTE_S4_PENDING',
        expectedStageCode: 'SECTION_4',
        expectedStepOrder: 2,
        expectedVisibleStages: 2,
      },
      {
        stageDesc: 'Stage 3: SECTION_7 (Gazette S7 Pending)',
        workflowState: 'GAZETTE_S7_PENDING',
        expectedStageCode: 'SECTION_7',
        expectedStepOrder: 3,
        expectedVisibleStages: 3,
      },
      {
        stageDesc: 'Stage 4: SECTION_9 (Gazette S9 Pending)',
        workflowState: 'GAZETTE_S9_PENDING',
        expectedStageCode: 'SECTION_9',
        expectedStepOrder: 4,
        expectedVisibleStages: 4,
      },
      {
        stageDesc: 'Stage 5: SECTION_11 (Gazette S11 Pending)',
        workflowState: 'GAZETTE_S11_PENDING',
        expectedStageCode: 'SECTION_11',
        expectedStepOrder: 5,
        expectedVisibleStages: 5,
      },
    ]

    test.each(cbaProgressionTable)(
      'evaluates CBA progression for $stageDesc without submissions (incomplete)',
      async ({ workflowState, expectedStageCode, expectedStepOrder, expectedVisibleStages }) => {
        registry.register(MODULE_CODES.LAND_SCHEDULE, {
          resolve: vi.fn().mockResolvedValue({
            acq_mode: 1,
            acq_mode_id: 1,
            current_stage_cd: workflowState,
          }),
        })

        const res = await useCase.execute({
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          checkableId: 'cba_prop_001',
        })

        expect(res.isSuccess).toBe(true)
        const status = res.value
        expect(status.currentStage.code).toBe(expectedStageCode)
        expect(status.currentStage.stepOrder).toBe(expectedStepOrder)
        expect(status.stages.length).toBe(expectedVisibleStages)
        expect(status.isCurrentStageComplete).toBe(false)
        expect(status.isCumulativeComplete).toBe(false)
      }
    )

    it('asserts CBA Stage 1 complete when INIT items submitted, but cumulative incomplete in Stage 2', async () => {
      registry.register(MODULE_CODES.LAND_SCHEDULE, {
        resolve: vi.fn().mockResolvedValue({
          acq_mode: 1,
          acq_mode_id: 1,
          current_stage_cd: 'GAZETTE_S4_PENDING', // Stage 2
        }),
      })

      // Stage 1 mandatory items satisfied: REVENUE_PLAN, APPROVED_PR_SCHEME, FORM_XVI
      const submissions = [
        { chk_id: RULES.REVENUE_PLAN.id, status: 'SUBMITTED' },
        { chk_id: RULES.APPROVED_PR_SCHEME.id, status: 'SUBMITTED' },
        { chk_id: RULES.DP_FORM_XVI.id, status: 'SUBMITTED' },
      ]
      vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue(submissions as any)

      const res = await useCase.execute({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'cba_prop_001',
      })

      expect(res.isSuccess).toBe(true)
      const status = res.value
      expect(status.currentStage.code).toBe('SECTION_4')
      expect(status.isCurrentStageComplete).toBe(false) // CBA_SECTION_4_APP still pending
      expect(status.isCumulativeComplete).toBe(false)
    })

    it('asserts cumulative complete when both Stage 1 and Stage 2 mandatory items are satisfied', async () => {
      registry.register(MODULE_CODES.LAND_SCHEDULE, {
        resolve: vi.fn().mockResolvedValue({
          acq_mode: 1,
          acq_mode_id: 1,
          current_stage_cd: 'GAZETTE_S4_PENDING',
        }),
      })

      const submissions = [
        { chk_id: RULES.REVENUE_PLAN.id, status: 'SUBMITTED' },
        { chk_id: RULES.APPROVED_PR_SCHEME.id, status: 'SUBMITTED' },
        { chk_id: RULES.DP_FORM_XVI.id, status: 'SUBMITTED' },
        { chk_id: RULES.CBA_SECTION_4_APP.id, status: 'SUBMITTED' },
      ]
      vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue(submissions as any)

      const res = await useCase.execute({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'cba_prop_001',
      })

      expect(res.isSuccess).toBe(true)
      const status = res.value
      expect(status.isCurrentStageComplete).toBe(true)
      expect(status.isCumulativeComplete).toBe(true)
    })

    it('asserts CBA Stage 3 (SECTION_7) complete when all Stage 1, 2, and 3 mandatory items satisfied', async () => {
      registry.register(MODULE_CODES.LAND_SCHEDULE, {
        resolve: vi.fn().mockResolvedValue({
          acq_mode: 1,
          acq_mode_id: 1,
          current_stage_cd: 'GAZETTE_S7_PENDING',
        }),
      })

      const submissions = [
        { chk_id: RULES.REVENUE_PLAN.id, status: 'SUBMITTED' },
        { chk_id: RULES.APPROVED_PR_SCHEME.id, status: 'SUBMITTED' },
        { chk_id: RULES.DP_FORM_XVI.id, status: 'SUBMITTED' },
        { chk_id: RULES.CBA_SECTION_4_APP.id, status: 'SUBMITTED' },
        { chk_id: RULES.CBA_SECTION_7_APP.id, status: 'SUBMITTED' },
      ]
      vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue(submissions as any)

      const res = await useCase.execute({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'cba_prop_001',
      })

      expect(res.isSuccess).toBe(true)
      const status = res.value
      expect(status.currentStage.code).toBe('SECTION_7')
      expect(status.isCurrentStageComplete).toBe(true)
      expect(status.isCumulativeComplete).toBe(true)
    })

    it('asserts CBA Stage 5 (SECTION_11) terminal stage evaluation with full compliance chain', async () => {
      registry.register(MODULE_CODES.LAND_SCHEDULE, {
        resolve: vi.fn().mockResolvedValue({
          acq_mode: 1,
          acq_mode_id: 1,
          current_stage_cd: 'GAZETTE_S11_PENDING',
        }),
      })

      const submissions = [
        { chk_id: RULES.REVENUE_PLAN.id, status: 'SUBMITTED' },
        { chk_id: RULES.APPROVED_PR_SCHEME.id, status: 'SUBMITTED' },
        { chk_id: RULES.DP_FORM_XVI.id, status: 'SUBMITTED' },
        { chk_id: RULES.CBA_SECTION_4_APP.id, status: 'SUBMITTED' },
        { chk_id: RULES.CBA_SECTION_7_APP.id, status: 'SUBMITTED' },
        { chk_id: RULES.CBA_SECTION_9_APP.id, status: 'SUBMITTED' },
        { chk_id: RULES.CBA_SECTION_11_APP.id, status: 'SUBMITTED' },
      ]
      vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue(submissions as any)

      const res = await useCase.execute({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'cba_prop_001',
      })

      expect(res.isSuccess).toBe(true)
      const status = res.value
      expect(status.currentStage.code).toBe('SECTION_11')
      expect(status.currentStage.stepOrder).toBe(5)
      expect(status.stages.length).toBe(5)
      expect(status.isCurrentStageComplete).toBe(true)
      expect(status.isCumulativeComplete).toBe(true)
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // Section 2: Direct Purchase Statutory Stage Progression Matrix (4 Stages)
  // ═══════════════════════════════════════════════════════════════════════════
  describe('Direct Purchase (acq_mode_id = 6) Statutory Progression Matrix', () => {
    const dpProgressionTable = [
      {
        stageDesc: 'Stage 1: INIT (Title & Initiation)',
        workflowState: 'Drafting',
        expectedStageCode: 'INIT',
        expectedStepOrder: 1,
        expectedVisibleStages: 1,
      },
      {
        stageDesc: 'Stage 2: NEGOTIATION (Price Negotiation)',
        workflowState: 'NEGOTIATION_IN_PROGRESS',
        expectedStageCode: 'NEGOTIATION',
        expectedStepOrder: 2,
        expectedVisibleStages: 2,
      },
      {
        stageDesc: 'Stage 3: DEED_EXECUTION (Sale Deed Execution)',
        workflowState: 'DEED_EXECUTION_PENDING',
        expectedStageCode: 'DEED_EXECUTION',
        expectedStepOrder: 3,
        expectedVisibleStages: 3,
      },
      {
        stageDesc: 'Stage 4: MUTATION (Land Mutation & Handover)',
        workflowState: 'MUTATION_PENDING',
        expectedStageCode: 'MUTATION',
        expectedStepOrder: 4,
        expectedVisibleStages: 4,
      },
    ]

    test.each(dpProgressionTable)(
      'evaluates Direct Purchase progression for $stageDesc without submissions (incomplete)',
      async ({ workflowState, expectedStageCode, expectedStepOrder, expectedVisibleStages }) => {
        registry.register(MODULE_CODES.LAND_SCHEDULE, {
          resolve: vi.fn().mockResolvedValue({
            acq_mode: 6,
            acq_mode_id: 6,
            current_stage_cd: workflowState,
          }),
        })

        const res = await useCase.execute({
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          checkableId: 'dp_prop_001',
        })

        expect(res.isSuccess).toBe(true)
        const status = res.value
        expect(status.currentStage.code).toBe(expectedStageCode)
        expect(status.currentStage.stepOrder).toBe(expectedStepOrder)
        expect(status.stages.length).toBe(expectedVisibleStages)
        expect(status.isCurrentStageComplete).toBe(false)
        expect(status.isCumulativeComplete).toBe(false)
      }
    )

    it('asserts Direct Purchase Stage 2 (NEGOTIATION) complete when negotiation minutes satisfied', async () => {
      registry.register(MODULE_CODES.LAND_SCHEDULE, {
        resolve: vi.fn().mockResolvedValue({
          acq_mode: 6,
          acq_mode_id: 6,
          current_stage_cd: 'NEGOTIATION_IN_PROGRESS',
        }),
      })

      // Satisfy INIT (REVENUE_PLAN, APPROVED_PR_SCHEME, DP_TITLE_SEARCH, DP_FORM_XVI) + NEGOTIATION (DP_NEGOTIATION)
      const submissions = [
        { chk_id: RULES.REVENUE_PLAN.id, status: 'SUBMITTED' },
        { chk_id: RULES.APPROVED_PR_SCHEME.id, status: 'SUBMITTED' },
        { chk_id: RULES.DP_TITLE_SEARCH.id, status: 'SUBMITTED' },
        { chk_id: RULES.DP_FORM_XVI.id, status: 'SUBMITTED' },
        { chk_id: RULES.DP_NEGOTIATION.id, status: 'SUBMITTED' },
      ]
      vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue(submissions as any)

      const res = await useCase.execute({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'dp_prop_001',
      })

      expect(res.isSuccess).toBe(true)
      const status = res.value
      expect(status.currentStage.code).toBe('NEGOTIATION')
      expect(status.isCurrentStageComplete).toBe(true)
      expect(status.isCumulativeComplete).toBe(true)
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // Section 3: RFCTLARR Act 2013 Statutory Stage Progression Matrix (4 Stages)
  // ═══════════════════════════════════════════════════════════════════════════
  describe('RFCTLARR Act 2013 (acq_mode_id = 2) Statutory Progression Matrix', () => {
    const rfctlarrProgressionTable = [
      {
        stageDesc: 'Stage 1: INIT (Initiation)',
        workflowState: 'Drafting',
        expectedStageCode: 'INIT',
        expectedStepOrder: 1,
        expectedVisibleStages: 1,
      },
      {
        stageDesc: 'Stage 2: STATE_LA (State LA & Cost Deposit)',
        workflowState: 'STATE_LA_APPLICATION_PENDING',
        expectedStageCode: 'STATE_LA',
        expectedStepOrder: 2,
        expectedVisibleStages: 2,
      },
      {
        stageDesc: 'Stage 3: SEC_19 (Section 19 Declaration)',
        workflowState: 'SEC19_PENDING',
        expectedStageCode: 'SEC_19',
        expectedStepOrder: 3,
        expectedVisibleStages: 3,
      },
      {
        stageDesc: 'Stage 4: MUTATION (Award & Mutation)',
        workflowState: 'MUTATION_PENDING',
        expectedStageCode: 'MUTATION',
        expectedStepOrder: 4,
        expectedVisibleStages: 4,
      },
    ]

    test.each(rfctlarrProgressionTable)(
      'evaluates RFCTLARR progression for $stageDesc without submissions (incomplete)',
      async ({ workflowState, expectedStageCode, expectedStepOrder, expectedVisibleStages }) => {
        registry.register(MODULE_CODES.LAND_SCHEDULE, {
          resolve: vi.fn().mockResolvedValue({
            acq_mode: 2,
            acq_mode_id: 2,
            current_stage_cd: workflowState,
          }),
        })

        const res = await useCase.execute({
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          checkableId: 'rfctlarr_prop_001',
        })

        expect(res.isSuccess).toBe(true)
        const status = res.value
        expect(status.currentStage.code).toBe(expectedStageCode)
        expect(status.currentStage.stepOrder).toBe(expectedStepOrder)
        expect(status.stages.length).toBe(expectedVisibleStages)
        expect(status.isCurrentStageComplete).toBe(false)
        expect(status.isCumulativeComplete).toBe(false)
      }
    )

    it('asserts RFCTLARR Stage 2 (STATE_LA) complete when State LA App and Cost Deposit Challan satisfied', async () => {
      registry.register(MODULE_CODES.LAND_SCHEDULE, {
        resolve: vi.fn().mockResolvedValue({
          acq_mode: 2,
          acq_mode_id: 2,
          current_stage_cd: 'STATE_LA_APPLICATION_PENDING',
        }),
      })

      // Satisfy INIT (REVENUE_PLAN, APPROVED_PR_SCHEME, DP_FORM_XVI) + STATE_LA (RFCTLARR_STATE_LA, RFCTLARR_COST_DEPOSIT)
      const submissions = [
        { chk_id: RULES.REVENUE_PLAN.id, status: 'SUBMITTED' },
        { chk_id: RULES.APPROVED_PR_SCHEME.id, status: 'SUBMITTED' },
        { chk_id: RULES.DP_FORM_XVI.id, status: 'SUBMITTED' },
        { chk_id: RULES.RFCTLARR_STATE_LA.id, status: 'SUBMITTED' },
        { chk_id: RULES.RFCTLARR_COST_DEPOSIT.id, status: 'SUBMITTED' },
      ]
      vi.spyOn(mockRepo, 'findSubmissions').mockResolvedValue(submissions as any)

      const res = await useCase.execute({
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: 'rfctlarr_prop_001',
      })

      expect(res.isSuccess).toBe(true)
      const status = res.value
      expect(status.currentStage.code).toBe('STATE_LA')
      expect(status.isCurrentStageComplete).toBe(true)
      expect(status.isCumulativeComplete).toBe(true)
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // Section 4: Dimension 2 Condition Facts Truth-Table Matrix across Regimes
  // ═══════════════════════════════════════════════════════════════════════════
  describe('Dimension 2: Statutory Condition Facts & Flags Truth-Table Matrix', () => {
    interface ConditionFactScenario {
      id: string;
      acqModeId: number;
      facts: Record<string, any>;
      expectedMandatoryRuleCodes: string[];
      excludedRuleCodes: string[];
    }

    const truthTableScenarios: ConditionFactScenario[] = [
      // CBA Regime (acq_mode_id = 1) in INIT stage
      {
        id: 'CBA-FACT-01: All negative flags',
        acqModeId: 1,
        facts: {
          has_tribal_land: false,
          has_forest_land: false,
          has_debottar_land: false,
          has_disputed_land: false,
          is_cross_colliery: false,
        },
        expectedMandatoryRuleCodes: ['REVENUE_PLAN', 'APPROVED_PR_SCHEME', 'FORM_XVI'],
        excludedRuleCodes: [
          'TRIBAL_LAND_APPROVAL',
          'FOREST_CLEARANCE',
          'DEBOTTAR_LAND_APPROVAL',
          'DISPUTED_LAND_APPROVAL',
          'FORM_VII',
        ],
      },
      {
        id: 'CBA-FACT-02: Tribal land active',
        acqModeId: 1,
        facts: {
          has_tribal_land: true,
          has_forest_land: false,
          has_debottar_land: false,
          has_disputed_land: false,
          is_cross_colliery: false,
        },
        expectedMandatoryRuleCodes: ['REVENUE_PLAN', 'APPROVED_PR_SCHEME', 'FORM_XVI', 'TRIBAL_LAND_APPROVAL'],
        excludedRuleCodes: ['FOREST_CLEARANCE', 'DEBOTTAR_LAND_APPROVAL', 'DISPUTED_LAND_APPROVAL', 'FORM_VII'],
      },
      {
        id: 'CBA-FACT-03: Forest land active',
        acqModeId: 1,
        facts: {
          has_tribal_land: false,
          has_forest_land: true,
          has_debottar_land: false,
          has_disputed_land: false,
          is_cross_colliery: false,
        },
        expectedMandatoryRuleCodes: ['REVENUE_PLAN', 'APPROVED_PR_SCHEME', 'FORM_XVI', 'FOREST_CLEARANCE'],
        excludedRuleCodes: ['TRIBAL_LAND_APPROVAL', 'DEBOTTAR_LAND_APPROVAL', 'DISPUTED_LAND_APPROVAL', 'FORM_VII'],
      },
      {
        id: 'CBA-FACT-04: Debottar land active',
        acqModeId: 1,
        facts: {
          has_tribal_land: false,
          has_forest_land: false,
          has_debottar_land: true,
          has_disputed_land: false,
          is_cross_colliery: false,
        },
        expectedMandatoryRuleCodes: ['REVENUE_PLAN', 'APPROVED_PR_SCHEME', 'FORM_XVI', 'DEBOTTAR_LAND_APPROVAL'],
        excludedRuleCodes: ['TRIBAL_LAND_APPROVAL', 'FOREST_CLEARANCE', 'DISPUTED_LAND_APPROVAL', 'FORM_VII'],
      },
      {
        id: 'CBA-FACT-05: Disputed land active',
        acqModeId: 1,
        facts: {
          has_tribal_land: false,
          has_forest_land: false,
          has_debottar_land: false,
          has_disputed_land: true,
          is_cross_colliery: false,
        },
        expectedMandatoryRuleCodes: ['REVENUE_PLAN', 'APPROVED_PR_SCHEME', 'FORM_XVI', 'DISPUTED_LAND_APPROVAL'],
        excludedRuleCodes: ['TRIBAL_LAND_APPROVAL', 'FOREST_CLEARANCE', 'DEBOTTAR_LAND_APPROVAL', 'FORM_VII'],
      },
      {
        id: 'CBA-FACT-06: All condition flags active concurrently',
        acqModeId: 1,
        facts: {
          has_tribal_land: true,
          has_forest_land: true,
          has_debottar_land: true,
          has_disputed_land: true,
          is_cross_colliery: false,
        },
        expectedMandatoryRuleCodes: [
          'REVENUE_PLAN',
          'APPROVED_PR_SCHEME',
          'FORM_XVI',
          'TRIBAL_LAND_APPROVAL',
          'FOREST_CLEARANCE',
          'DEBOTTAR_LAND_APPROVAL',
          'DISPUTED_LAND_APPROVAL',
        ],
        excludedRuleCodes: ['FORM_VII'],
      },

      // Direct Purchase Regime (acq_mode_id = 6) in INIT stage
      {
        id: 'DP-FACT-01: Baseline Direct Purchase requirements',
        acqModeId: 6,
        facts: {
          has_tribal_land: false,
          has_forest_land: false,
          has_debottar_land: false,
          has_disputed_land: false,
          is_cross_colliery: false,
        },
        expectedMandatoryRuleCodes: [
          'REVENUE_PLAN',
          'APPROVED_PR_SCHEME',
          'FORM_XVI',
          'LANDOWNER_TITLE_SEARCH_13_YEARS',
        ],
        excludedRuleCodes: [
          'TRIBAL_LAND_APPROVAL',
          'FOREST_CLEARANCE',
          'DEBOTTAR_LAND_APPROVAL',
          'DISPUTED_LAND_APPROVAL',
          'FORM_VII',
        ],
      },
      {
        id: 'DP-FACT-02: Direct Purchase with tribal land clearance',
        acqModeId: 6,
        facts: {
          has_tribal_land: true,
          has_forest_land: false,
          has_debottar_land: false,
          has_disputed_land: false,
          is_cross_colliery: false,
        },
        expectedMandatoryRuleCodes: [
          'REVENUE_PLAN',
          'APPROVED_PR_SCHEME',
          'FORM_XVI',
          'LANDOWNER_TITLE_SEARCH_13_YEARS',
          'TRIBAL_LAND_APPROVAL',
        ],
        excludedRuleCodes: ['FOREST_CLEARANCE', 'DEBOTTAR_LAND_APPROVAL', 'DISPUTED_LAND_APPROVAL'],
      },
      {
        id: 'DP-FACT-03: Direct Purchase with debottar trust clearance',
        acqModeId: 6,
        facts: {
          has_tribal_land: false,
          has_forest_land: false,
          has_debottar_land: true,
          has_disputed_land: false,
          is_cross_colliery: false,
        },
        expectedMandatoryRuleCodes: [
          'REVENUE_PLAN',
          'APPROVED_PR_SCHEME',
          'FORM_XVI',
          'LANDOWNER_TITLE_SEARCH_13_YEARS',
          'DEBOTTAR_LAND_APPROVAL',
        ],
        excludedRuleCodes: ['TRIBAL_LAND_APPROVAL', 'FOREST_CLEARANCE', 'DISPUTED_LAND_APPROVAL'],
      },

      // RFCTLARR Regime (acq_mode_id = 2) in INIT stage
      {
        id: 'RFCTLARR-FACT-01: Baseline RFCTLARR requirements',
        acqModeId: 2,
        facts: {
          has_tribal_land: false,
          has_forest_land: false,
          has_debottar_land: false,
          has_disputed_land: false,
          is_cross_colliery: false,
        },
        expectedMandatoryRuleCodes: ['REVENUE_PLAN', 'APPROVED_PR_SCHEME', 'FORM_XVI'],
        excludedRuleCodes: [
          'TRIBAL_LAND_APPROVAL',
          'FOREST_CLEARANCE',
          'DEBOTTAR_LAND_APPROVAL',
          'DISPUTED_LAND_APPROVAL',
          'LANDOWNER_TITLE_SEARCH_13_YEARS',
        ],
      },
      {
        id: 'RFCTLARR-FACT-02: RFCTLARR with forest and dispute facts',
        acqModeId: 2,
        facts: {
          has_tribal_land: false,
          has_forest_land: true,
          has_debottar_land: false,
          has_disputed_land: true,
          is_cross_colliery: false,
        },
        expectedMandatoryRuleCodes: [
          'REVENUE_PLAN',
          'APPROVED_PR_SCHEME',
          'FORM_XVI',
          'FOREST_CLEARANCE',
          'DISPUTED_LAND_APPROVAL',
        ],
        excludedRuleCodes: ['TRIBAL_LAND_APPROVAL', 'DEBOTTAR_LAND_APPROVAL'],
      },
    ]

    test.each(truthTableScenarios)(
      'evaluates scenario $id',
      async ({ acqModeId, facts, expectedMandatoryRuleCodes, excludedRuleCodes }) => {
        registry.register(MODULE_CODES.LAND_SCHEDULE, {
          resolve: vi.fn().mockResolvedValue({
            acq_mode: acqModeId,
            acq_mode_id: acqModeId,
            current_stage_cd: 'Drafting',
            ...facts,
          }),
        })

        const res = await useCase.execute({
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          checkableId: 'truth_table_prop',
        })

        expect(res.isSuccess).toBe(true)
        const activeItemCodes = res.value.items.map((i: any) => i.chkCode)

        for (const expectedCode of expectedMandatoryRuleCodes) {
          expect(activeItemCodes).toContain(expectedCode)
        }

        for (const excludedCode of excludedRuleCodes) {
          expect(activeItemCodes).not.toContain(excludedCode)
        }
      }
    )
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // Section 5: Form-VII Multi-Target Adjacent Colliery Permutations
  // ═══════════════════════════════════════════════════════════════════════════
  describe('Form-VII Cross-Colliery Boundary Multi-Target Clones', () => {
    const multiTargetScenarios = [
      {
        desc: 'Zero adjacent mines (cross colliery false) -> 0 Form-VII items',
        adjacentMines: [],
        isCrossColliery: false,
        expectedFormVIICount: 0,
      },
      {
        desc: 'Single adjacent mine [MINE_A] -> 1 Form-VII item',
        adjacentMines: ['MINE_A'],
        isCrossColliery: true,
        expectedFormVIICount: 1,
      },
      {
        desc: 'Two adjacent mines [MINE_A, MINE_B] -> 2 Form-VII virtual items without collision',
        adjacentMines: ['MINE_A', 'MINE_B'],
        isCrossColliery: true,
        expectedFormVIICount: 2,
      },
      {
        desc: 'Three adjacent mines [MINE_A, MINE_B, MINE_C] -> 3 Form-VII virtual items',
        adjacentMines: ['MINE_A', 'MINE_B', 'MINE_C'],
        isCrossColliery: true,
        expectedFormVIICount: 3,
      },
    ]

    test.each(multiTargetScenarios)(
      '$desc',
      async ({ adjacentMines, isCrossColliery, expectedFormVIICount }) => {
        registry.register(MODULE_CODES.LAND_SCHEDULE, {
          resolve: vi.fn().mockResolvedValue({
            acq_mode: 1,
            acq_mode_id: 1,
            current_stage_cd: 'Drafting',
            is_cross_colliery: isCrossColliery,
            adjacent_mine_cds: adjacentMines,
          }),
        })

        const res = await useCase.execute({
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          checkableId: 'cross_colliery_prop',
        })

        expect(res.isSuccess).toBe(true)
        const formVIIItems = res.value.items.filter((i: any) => i.chkCode === 'FORM_VII')
        expect(formVIIItems.length).toBe(expectedFormVIICount)

        if (expectedFormVIICount > 1) {
          const virtualKeys = formVIIItems.map((i: any) => i.virtualKey)
          const uniqueKeys = new Set(virtualKeys)
          // Verifies zero virtual key collision
          expect(uniqueKeys.size).toBe(expectedFormVIICount)
          for (const cd of adjacentMines) {
            const match = formVIIItems.find((i: any) => i.contextId === cd)
            expect(match).toBeDefined()
            expect(match?.label).toContain(cd)
          }
        }
      }
    )
  })
})
