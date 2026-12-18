import { describe, it, expect, vi, beforeEach } from 'vitest'
import { evaluateConditionNode } from '@/core/rules/ConditionEvaluator'
import { GetChecklistStatusUseCase } from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'

vi.mock('@/lib/db', () => ({
  db: {
    process: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    manual_milestone: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}))

describe('Employment Conditional Checklist Rules (AST Scrutiny Gate)', () => {
  const femaleRuleCondition = {
    or: [
      { op: 'eq', field: 'is_female_nominee', value: true },
      { op: 'eq', field: 'has_female_nominee', value: true },
    ],
  }

  const pattaRuleCondition = {
    or: [
      { op: 'eq', field: 'has_patta_land', value: true },
      { op: 'eq', field: 'pool_has_patta_land', value: true },
    ],
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('AST Condition Evaluation against candidate profiles', () => {
    it('evaluates all 4 conditional rules to FALSE for Rajesh Sahoo (Male, CITIZEN land, no Patta)', () => {
      const rajeshContext = {
        nominee_name: 'Rajesh Sahoo',
        nominee_gender: 'M',
        is_female_nominee: false,
        has_female_nominee: false,
        has_patta_land: false,
        pool_has_patta_land: false,
        current_stage_cd: 'AREA_VERIFICATION',
      }

      expect(evaluateConditionNode(femaleRuleCondition, rajeshContext)).toBe(false)
      expect(evaluateConditionNode(pattaRuleCondition, rajeshContext)).toBe(false)
    })

    it('evaluates Form-XXIII to TRUE and Patta rules to FALSE for a Female candidate without Patta land', () => {
      const femaleCitizenContext = {
        nominee_name: 'Sunita Devi',
        nominee_gender: 'F',
        is_female_nominee: true,
        has_female_nominee: true,
        has_patta_land: false,
        pool_has_patta_land: false,
        current_stage_cd: 'AREA_VERIFICATION',
      }

      expect(evaluateConditionNode(femaleRuleCondition, femaleCitizenContext)).toBe(true)
      expect(evaluateConditionNode(pattaRuleCondition, femaleCitizenContext)).toBe(false)
    })

    it('evaluates Form-XXIII to FALSE and Patta rules to TRUE for a Male candidate with Patta land', () => {
      const malePattaContext = {
        nominee_name: 'Biren Mahato',
        nominee_gender: 'M',
        is_female_nominee: false,
        has_female_nominee: false,
        has_patta_land: true,
        pool_has_patta_land: true,
        current_stage_cd: 'AREA_VERIFICATION',
      }

      expect(evaluateConditionNode(femaleRuleCondition, malePattaContext)).toBe(false)
      expect(evaluateConditionNode(pattaRuleCondition, malePattaContext)).toBe(true)
    })

    it('evaluates all 4 conditional rules to TRUE for a Female candidate with Patta land', () => {
      const femalePattaContext = {
        nominee_name: 'Aarti Soren',
        nominee_gender: 'F',
        is_female_nominee: true,
        has_female_nominee: true,
        has_patta_land: true,
        pool_has_patta_land: true,
        current_stage_cd: 'AREA_VERIFICATION',
      }

      expect(evaluateConditionNode(femaleRuleCondition, femalePattaContext)).toBe(true)
      expect(evaluateConditionNode(pattaRuleCondition, femalePattaContext)).toBe(true)
    })
  })

  describe('GetChecklistStatusUseCase item filtering', () => {
    it('excludes Form-XVIII, Form-XIX, Form-XX, and Form-XXIII from output for male non-patta applicant', async () => {
      const mockRules = [
        {
          chk_id: 'rule-b',
          chk_code: 'FORM_B',
          title: 'Form-B: Certificate of Possession of Land by Unit',
          is_mandatory: true,
          show_if: null,
          input_schema: { stage_code: 'UNIT_VERIFICATION' },
        },
        {
          chk_id: 'rule-xviii',
          chk_code: 'FORM_XVIII',
          title: 'Form-XVIII: Certificate for Government Patta Land Employment',
          is_mandatory: false,
          show_if: pattaRuleCondition,
          input_schema: { stage_code: 'AREA_VERIFICATION' },
        },
        {
          chk_id: 'rule-xix',
          chk_code: 'FORM_XIX',
          title: 'Form-XIX: Affidavit by Patta-Holder',
          is_mandatory: false,
          show_if: pattaRuleCondition,
          input_schema: { stage_code: 'AREA_VERIFICATION' },
        },
        {
          chk_id: 'rule-xx',
          chk_code: 'FORM_XX',
          title: 'Form-XX: Agreement with Patta-Holder',
          is_mandatory: false,
          show_if: pattaRuleCondition,
          input_schema: { stage_code: 'AREA_VERIFICATION' },
        },
        {
          chk_id: 'rule-xxiii',
          chk_code: 'FORM_XXIII',
          title: 'Form-XXIII: Report of Counseling for Female Nominee',
          is_mandatory: false,
          show_if: femaleRuleCondition,
          input_schema: { stage_code: 'AREA_VERIFICATION' },
        },
      ]

      const mockRepo = {
        findRulesByModule: vi.fn().mockResolvedValue(mockRules),
        findSubmissions: vi.fn().mockResolvedValue([]),
        findSubmission: vi.fn().mockResolvedValue(null),
        upsertSubmission: vi.fn(),
      }

      const mockResolver = {
        resolve: vi.fn().mockResolvedValue({
          application_id: 'e1010003-0000-4000-8000-000000000001',
          nominee_name: 'Rajesh Sahoo',
          nominee_gender: 'M',
          is_female_nominee: false,
          has_female_nominee: false,
          has_patta_land: false,
          pool_has_patta_land: false,
          current_stage_cd: 'AREA_VERIFICATION',
          currentStateCode: 'AREA_VERIFICATION',
        }),
      }

      const registry = new ChecklistContextRegistry()
      registry.register('EMPLOYMENT_APP', mockResolver)

      const useCase = new GetChecklistStatusUseCase(
        mockRepo as any,
        registry
      )

      const result = await useCase.execute({
        moduleCode: 'EMPLOYMENT_APP',
        checkableType: 'employment_application',
        checkableId: 'e1010003-0000-4000-8000-000000000001',
      })

      expect(result.isSuccess).toBe(true)
      const items = result.value.items
      const returnedCodes = items.map((i: any) => i.chkCode)

      expect(returnedCodes).toContain('FORM_B')
      expect(returnedCodes).not.toContain('FORM_XVIII')
      expect(returnedCodes).not.toContain('FORM_XIX')
      expect(returnedCodes).not.toContain('FORM_XX')
      expect(returnedCodes).not.toContain('FORM_XXIII')
    })
  })
})
