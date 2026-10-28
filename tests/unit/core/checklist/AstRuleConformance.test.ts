import { describe, it, expect } from 'vitest'
import {
  evaluateConditionNode,
  getContextFieldValue,
  normalizeString,
  extractTargetStageCode,
} from '@/core/rules/ConditionEvaluator'

describe('AstRuleConformance — AST Condition Node Evaluation Suite', () => {
  // ───────────────────────────────────────────────────────────────────────────
  // 1. Context Resolution & Normalization Helpers
  // ───────────────────────────────────────────────────────────────────────────
  describe('normalizeString and getContextFieldValue helper functions', () => {
    it('normalizes strings by stripping hyphens, underscores, spaces and lowercasing', () => {
      expect(normalizeString('has_forest_land')).toBe('hasforestland')
      expect(normalizeString('hasForestLand')).toBe('hasforestland')
      expect(normalizeString('HAS_FOREST-LAND ')).toBe('hasforestland')
    })

    it('resolves exact match from context', () => {
      const ctx = { acq_mode_id: 2 }
      expect(getContextFieldValue(ctx, 'acq_mode_id')).toBe(2)
    })

    it('resolves normalized case variations (camelCase, snake_case, uppercase)', () => {
      const ctx = {
        hasForestLand: true,
        current_stage_cd: 'Drafting',
        PROPOSAL_ID: 'prop-123',
      }
      expect(getContextFieldValue(ctx, 'has_forest_land')).toBe(true)
      expect(getContextFieldValue(ctx, 'currentStageCd')).toBe('Drafting')
      expect(getContextFieldValue(ctx, 'proposal_id')).toBe('prop-123')
    })

    it('returns undefined when field is absent from context', () => {
      const ctx = { other_key: 123 }
      expect(getContextFieldValue(ctx, 'missing_field')).toBeUndefined()
    })
  })

  // ───────────────────────────────────────────────────────────────────────────
  // 2. Base & Edge Case Evaluation
  // ───────────────────────────────────────────────────────────────────────────
  describe('Empty, Null, and Malformed Node Evaluation', () => {
    const context = { acq_mode: 1, has_forest: true }

    it('evaluates null or undefined condition nodes as true (unconditional rules)', () => {
      expect(evaluateConditionNode(null, context)).toBe(true)
      expect(evaluateConditionNode(undefined, context)).toBe(true)
    })

    it('evaluates primitive types or non-objects as true', () => {
      expect(evaluateConditionNode('true' as any, context)).toBe(true)
      expect(evaluateConditionNode(42 as any, context)).toBe(true)
      expect(evaluateConditionNode(true as any, context)).toBe(true)
    })

    it('evaluates empty object node as true', () => {
      expect(evaluateConditionNode({}, context)).toBe(true)
    })

    it('evaluates unknown operator by defaulting to true', () => {
      const node = { field: 'acq_mode', op: 'unknown_custom_op', value: 999 }
      expect(evaluateConditionNode(node, context)).toBe(true)
    })
  })

  // ───────────────────────────────────────────────────────────────────────────
  // 3. Equality & Inequality ('eq', 'neq') with Type Coercion
  // ───────────────────────────────────────────────────────────────────────────
  describe("Leaf Condition: 'eq' (Equality)", () => {
    const testCases = [
      {
        desc: 'exact number equality',
        node: { field: 'acq_mode', op: 'eq', value: 6 },
        context: { acq_mode: 6 },
        expected: true,
      },
      {
        desc: 'mismatched numbers',
        node: { field: 'acq_mode', op: 'eq', value: 6 },
        context: { acq_mode: 1 },
        expected: false,
      },
      {
        desc: 'type coercion: string number in context vs number expected',
        node: { field: 'acq_mode_id', op: 'eq', value: 2 },
        context: { acq_mode_id: '2' },
        expected: true,
      },
      {
        desc: 'type coercion: number in context vs string expected',
        node: { field: 'acq_mode_id', op: 'eq', value: '2' },
        context: { acq_mode_id: 2 },
        expected: true,
      },
      {
        desc: 'string equality matching workflow stage',
        node: { field: 'current_stage_cd', op: 'eq', value: 'SECTION_4' },
        context: { current_stage_cd: 'SECTION_4' },
        expected: true,
      },
      {
        desc: 'mismatched stage',
        node: { field: 'current_stage_cd', op: 'eq', value: 'SECTION_4' },
        context: { current_stage_cd: 'SECTION_7' },
        expected: false,
      },
      {
        desc: 'boolean flag equality',
        node: { field: 'has_forest_land', op: 'eq', value: true },
        context: { has_forest_land: true },
        expected: true,
      },
      {
        desc: 'boolean flag mismatch',
        node: { field: 'has_forest_land', op: 'eq', value: true },
        context: { has_forest_land: false },
        expected: false,
      },
      {
        desc: 'BigInt in context coerced to number',
        node: { field: 'family_count', op: 'eq', value: 50 },
        context: { family_count: BigInt(50) },
        expected: true,
      },
      {
        desc: 'null matching when value is null and actual is null',
        node: { field: 'aadhaar_hash', op: 'eq', value: null },
        context: { aadhaar_hash: null },
        expected: true,
      },
      {
        desc: 'null matching when field is absent/undefined (coerces to null/undefined equal)',
        node: { field: 'aadhaar_hash', op: 'eq', value: null },
        context: {},
        expected: true,
      },
      {
        desc: 'null mismatch when actual is a non-null string',
        node: { field: 'aadhaar_hash', op: 'eq', value: null },
        context: { aadhaar_hash: 'hash-abc-123' },
        expected: false,
      },
      {
        desc: 'defaults op to eq when op is omitted but field and value exist',
        node: { field: 'acq_mode', value: 6 },
        context: { acq_mode: 6 },
        expected: true,
      },
    ]

    it.each(testCases)('$desc -> expected $expected', ({ node, context, expected }) => {
      expect(evaluateConditionNode(node, context)).toBe(expected)
    })
  })

  describe("Leaf Condition: 'neq' (Inequality)", () => {
    const testCases = [
      {
        desc: 'different category strings',
        node: { field: 'category', op: 'neq', value: 'LANDOWNER' },
        context: { category: 'TENANT' },
        expected: true,
      },
      {
        desc: 'same category string fails neq',
        node: { field: 'category', op: 'neq', value: 'LANDOWNER' },
        context: { category: 'LANDOWNER' },
        expected: false,
      },
      {
        desc: 'type coercion: string 5 and number 5 are equal, so neq is false',
        node: { field: 'structure_count', op: 'neq', value: 5 },
        context: { structure_count: '5' },
        expected: false,
      },
      {
        desc: 'different numbers satisfy neq',
        node: { field: 'structure_count', op: 'neq', value: 0 },
        context: { structure_count: 3 },
        expected: true,
      },
      {
        desc: 'null inequality when actual has non-null value',
        node: { field: 'pan_hash', op: 'neq', value: null },
        context: { pan_hash: 'pan-xyz-987' },
        expected: true,
      },
      {
        desc: 'null inequality when actual is null fails neq',
        node: { field: 'pan_hash', op: 'neq', value: null },
        context: { pan_hash: null },
        expected: false,
      },
    ]

    it.each(testCases)('$desc -> expected $expected', ({ node, context, expected }) => {
      expect(evaluateConditionNode(node, context)).toBe(expected)
    })
  })

  // ───────────────────────────────────────────────────────────────────────────
  // 4. Array Containment ('in', 'notin')
  // ───────────────────────────────────────────────────────────────────────────
  describe("Leaf Condition: 'in' (Array Containment)", () => {
    const rule = { field: 'acq_mode', op: 'in', value: [1, 2, 6] }

    it('matches when context integer is in array', () => {
      expect(evaluateConditionNode(rule, { acq_mode: 1 })).toBe(true)
      expect(evaluateConditionNode(rule, { acq_mode: 2 })).toBe(true)
      expect(evaluateConditionNode(rule, { acq_mode: 6 })).toBe(true)
    })

    it('matches when context numeric string is in array via coercion', () => {
      expect(evaluateConditionNode(rule, { acq_mode: '6' })).toBe(true)
      expect(evaluateConditionNode(rule, { acq_mode: '1' })).toBe(true)
    })

    it('matches when context BigInt is in array', () => {
      expect(evaluateConditionNode(rule, { acq_mode: BigInt(6) })).toBe(true)
    })

    it('fails when context number is not in array', () => {
      expect(evaluateConditionNode(rule, { acq_mode: 3 })).toBe(false)
      expect(evaluateConditionNode(rule, { acq_mode: 0 })).toBe(false)
    })

    it('fails when context value is null or undefined', () => {
      expect(evaluateConditionNode(rule, { acq_mode: null })).toBe(false)
      expect(evaluateConditionNode(rule, {})).toBe(false)
    })

    it('fails when expected value is not an array', () => {
      const malformed = { field: 'acq_mode', op: 'in', value: 'not_an_array' }
      expect(evaluateConditionNode(malformed, { acq_mode: 1 })).toBe(false)
    })

    it('matches string arrays such as workflow states', () => {
      const stateRule = {
        field: 'current_state',
        op: 'in',
        value: ['Section4Area', 'AreaVetting', 'BoardEscalation'],
      }
      expect(evaluateConditionNode(stateRule, { current_state: 'AreaVetting' })).toBe(true)
      expect(evaluateConditionNode(stateRule, { current_state: 'Drafting' })).toBe(false)
    })
  })

  describe("Leaf Condition: 'notin' (Array Non-Containment)", () => {
    const rule = { field: 'status', op: 'notin', value: ['REJECTED', 'CANCELLED', 'ARCHIVED'] }

    it('matches when context string is not in array', () => {
      expect(evaluateConditionNode(rule, { status: 'ACTIVE' })).toBe(true)
      expect(evaluateConditionNode(rule, { status: 'SUBMITTED' })).toBe(true)
    })

    it('fails when context string is in array', () => {
      expect(evaluateConditionNode(rule, { status: 'REJECTED' })).toBe(false)
      expect(evaluateConditionNode(rule, { status: 'CANCELLED' })).toBe(false)
    })

    it('matches when context value is null or undefined (not in excluded set)', () => {
      expect(evaluateConditionNode(rule, { status: null })).toBe(true)
      expect(evaluateConditionNode(rule, {})).toBe(true)
    })

    it('fails when expected value is not an array', () => {
      const malformed = { field: 'status', op: 'notin', value: 'scalar' }
      expect(evaluateConditionNode(malformed, { status: 'ACTIVE' })).toBe(false)
    })
  })

  // ───────────────────────────────────────────────────────────────────────────
  // 5. Numeric Comparisons ('gt', 'gte', 'lt', 'lte')
  // ───────────────────────────────────────────────────────────────────────────
  describe('Numeric Comparisons: gt, gte, lt, lte', () => {
    describe("'gt' (greater than)", () => {
      const rule = { field: 'structure_count', op: 'gt', value: 0 }

      it('evaluates positive when strictly greater', () => {
        expect(evaluateConditionNode(rule, { structure_count: 1 })).toBe(true)
        expect(evaluateConditionNode(rule, { structure_count: 15 })).toBe(true)
        expect(evaluateConditionNode(rule, { structure_count: '2' })).toBe(true)
      })

      it('evaluates false when equal or less', () => {
        expect(evaluateConditionNode(rule, { structure_count: 0 })).toBe(false)
        expect(evaluateConditionNode(rule, { structure_count: -1 })).toBe(false)
      })
    })

    describe("'gte' (greater than or equal)", () => {
      const rule = { field: 'min_acres', op: 'gte', value: 10 }

      it('evaluates true when equal or greater', () => {
        expect(evaluateConditionNode(rule, { min_acres: 10 })).toBe(true)
        expect(evaluateConditionNode(rule, { min_acres: 10.5 })).toBe(true)
        expect(evaluateConditionNode(rule, { min_acres: '10' })).toBe(true)
      })

      it('evaluates false when strictly less', () => {
        expect(evaluateConditionNode(rule, { min_acres: 9.99 })).toBe(false)
      })
    })

    describe("'lt' (less than)", () => {
      const rule = { field: 'budget_cr', op: 'lt', value: 5.0 }

      it('evaluates true when strictly less', () => {
        expect(evaluateConditionNode(rule, { budget_cr: 4.2 })).toBe(true)
        expect(evaluateConditionNode(rule, { budget_cr: '3.5' })).toBe(true)
      })

      it('evaluates false when equal or greater', () => {
        expect(evaluateConditionNode(rule, { budget_cr: 5.0 })).toBe(false)
        expect(evaluateConditionNode(rule, { budget_cr: 6.1 })).toBe(false)
      })
    })

    describe("'lte' (less than or equal)", () => {
      const rule = { field: 'threshold', op: 'lte', value: 100 }

      it('evaluates true when equal or less', () => {
        expect(evaluateConditionNode(rule, { threshold: 100 })).toBe(true)
        expect(evaluateConditionNode(rule, { threshold: 99 })).toBe(true)
        expect(evaluateConditionNode(rule, { threshold: '100' })).toBe(true)
      })

      it('evaluates false when strictly greater', () => {
        expect(evaluateConditionNode(rule, { threshold: 100.1 })).toBe(false)
      })
    })
  })

  // ───────────────────────────────────────────────────────────────────────────
  // 6. Logical Combinations ('and', 'or') with Nested Trees
  // ───────────────────────────────────────────────────────────────────────────
  describe('Logical Combinations: and, or', () => {
    it('evaluates logical AND requiring all children to be true', () => {
      const rule = {
        and: [
          { field: 'acq_mode', op: 'in', value: [1, 2, 6] },
          { field: 'has_forest_land', op: 'eq', value: true },
        ],
      }

      expect(evaluateConditionNode(rule, { acq_mode: 1, has_forest_land: true })).toBe(true)
      expect(evaluateConditionNode(rule, { acq_mode: 6, has_forest_land: true })).toBe(true)
      expect(evaluateConditionNode(rule, { acq_mode: 1, has_forest_land: false })).toBe(false)
      expect(evaluateConditionNode(rule, { acq_mode: 3, has_forest_land: true })).toBe(false)
      expect(evaluateConditionNode(rule, { acq_mode: 3, has_forest_land: false })).toBe(false)
    })

    it('evaluates logical OR requiring at least one child to be true', () => {
      const rule = {
        or: [
          { field: 'has_tenancy_land', op: 'eq', value: true },
          { field: 'has_government_or_patta_land', op: 'eq', value: true },
        ],
      }

      expect(evaluateConditionNode(rule, { has_tenancy_land: true, has_government_or_patta_land: false })).toBe(true)
      expect(evaluateConditionNode(rule, { has_tenancy_land: false, has_government_or_patta_land: true })).toBe(true)
      expect(evaluateConditionNode(rule, { has_tenancy_land: true, has_government_or_patta_land: true })).toBe(true)
      expect(evaluateConditionNode(rule, { has_tenancy_land: false, has_government_or_patta_land: false })).toBe(false)
    })

    it('evaluates nested OR inside AND (complex statutory rule)', () => {
      const rule = {
        and: [
          { field: 'acq_mode_id', op: 'eq', value: 1 },
          {
            or: [
              { field: 'current_stage_cd', op: 'eq', value: 'SECTION_4' },
              { field: 'current_stage_cd', op: 'eq', value: 'SECTION_7' },
            ],
          },
        ],
      }

      expect(evaluateConditionNode(rule, { acq_mode_id: 1, current_stage_cd: 'SECTION_4' })).toBe(true)
      expect(evaluateConditionNode(rule, { acq_mode_id: 1, current_stage_cd: 'SECTION_7' })).toBe(true)
      expect(evaluateConditionNode(rule, { acq_mode_id: 1, current_stage_cd: 'SECTION_9' })).toBe(false)
      expect(evaluateConditionNode(rule, { acq_mode_id: 6, current_stage_cd: 'SECTION_4' })).toBe(false)
    })

    it('evaluates deeply nested 3-level tree (AND -> OR -> AND)', () => {
      const rule = {
        and: [
          { field: 'is_active', op: 'eq', value: true },
          {
            or: [
              { field: 'is_exempt', op: 'eq', value: true },
              {
                and: [
                  { field: 'score', op: 'gte', value: 75 },
                  { field: 'verified', op: 'eq', value: true },
                ],
              },
            ],
          },
        ],
      }

      // Branch 1: exempt
      expect(evaluateConditionNode(rule, { is_active: true, is_exempt: true, score: 50, verified: false })).toBe(true)
      // Branch 2: score >= 75 and verified
      expect(evaluateConditionNode(rule, { is_active: true, is_exempt: false, score: 80, verified: true })).toBe(true)
      // Fail branch: score < 75
      expect(evaluateConditionNode(rule, { is_active: true, is_exempt: false, score: 70, verified: true })).toBe(false)
      // Fail branch: not active
      expect(evaluateConditionNode(rule, { is_active: false, is_exempt: true })).toBe(false)
    })
  })

  // ───────────────────────────────────────────────────────────────────────────
  // 7. Statutory Checklist Regimes Compatibility
  // ───────────────────────────────────────────────────────────────────────────
  describe('Statutory Checklist Regimes Real Payloads', () => {
    describe('Direct Purchase Regime (acq_mode = 6)', () => {
      const titleSearch13YearsRule = { op: 'eq', field: 'acq_mode', value: 6 }
      const tripartiteMinutesRule = { op: 'eq', field: 'acq_mode', value: 6 }

      it('satisfies Direct Purchase specific checklist rules when acq_mode is 6', () => {
        const dpContext = { acq_mode: 6, acq_mode_id: 6, current_stage_cd: 'Drafting' }
        expect(evaluateConditionNode(titleSearch13YearsRule, dpContext)).toBe(true)
        expect(evaluateConditionNode(tripartiteMinutesRule, dpContext)).toBe(true)
      })

      it('hides Direct Purchase rules when proposal is CBA (acq_mode = 1)', () => {
        const cbaContext = { acq_mode: 1, acq_mode_id: 1, current_stage_cd: 'Drafting' }
        expect(evaluateConditionNode(titleSearch13YearsRule, cbaContext)).toBe(false)
        expect(evaluateConditionNode(tripartiteMinutesRule, cbaContext)).toBe(false)
      })
    })

    describe('CBA Act 1957 Regime (acq_mode = 1)', () => {
      const s4NotificationRule = {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 1 },
          { op: 'eq', field: 'current_stage_cd', value: 'SECTION_4' },
        ],
      }
      const s7NotificationRule = {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 1 },
          { op: 'eq', field: 'current_stage_cd', value: 'SECTION_7' },
        ],
      }

      it('shows Section 4 checklist item only when CBA mode and stage is SECTION_4', () => {
        expect(evaluateConditionNode(s4NotificationRule, { acq_mode_id: 1, current_stage_cd: 'SECTION_4' })).toBe(true)
        expect(evaluateConditionNode(s4NotificationRule, { acq_mode_id: 1, current_stage_cd: 'SECTION_7' })).toBe(false)
        expect(evaluateConditionNode(s4NotificationRule, { acq_mode_id: 6, current_stage_cd: 'SECTION_4' })).toBe(false)
      })

      it('shows Section 7 checklist item only when CBA mode and stage is SECTION_7', () => {
        expect(evaluateConditionNode(s7NotificationRule, { acq_mode_id: 1, current_stage_cd: 'SECTION_7' })).toBe(true)
        expect(evaluateConditionNode(s7NotificationRule, { acq_mode_id: 1, current_stage_cd: 'SECTION_4' })).toBe(false)
      })
    })

    describe('Cross-Colliery & Form-VII Reconciliation', () => {
      const formVIIRule = {
        and: [
          { op: 'in', field: 'acq_mode', value: [1, 2, 6] },
          { op: 'eq', field: 'is_cross_colliery', value: true },
        ],
      }

      it('requires Form-VII when acquisition mode is valid and cross-colliery flag is true', () => {
        expect(evaluateConditionNode(formVIIRule, { acq_mode: 1, is_cross_colliery: true })).toBe(true)
        expect(evaluateConditionNode(formVIIRule, { acq_mode: 2, is_cross_colliery: true })).toBe(true)
        expect(evaluateConditionNode(formVIIRule, { acq_mode: 6, is_cross_colliery: true })).toBe(true)
      })

      it('does not require Form-VII when is_cross_colliery is false', () => {
        expect(evaluateConditionNode(formVIIRule, { acq_mode: 1, is_cross_colliery: false })).toBe(false)
      })
    })

    describe('PAF Census Normalized Rules (M80 Conformance)', () => {
      const pafCl002 = { field: 'aadhaar_hash', op: 'eq', value: null }
      const pafCl003 = { field: 'category', op: 'neq', value: 'LANDOWNER' }
      const pafCl004 = { field: 'structure_count', op: 'gt', value: 0 }
      const pafCl006 = { field: 'is_bpl', op: 'eq', value: true }

      it('PAF_CL_002: photo ID required when aadhaar_hash is null/missing', () => {
        expect(evaluateConditionNode(pafCl002, { aadhaar_hash: null })).toBe(true)
        expect(evaluateConditionNode(pafCl002, {})).toBe(true)
        expect(evaluateConditionNode(pafCl002, { aadhaar_hash: '9a8b7c' })).toBe(false)
      })

      it('PAF_CL_003: dependency proof required for non-landowners (category neq LANDOWNER)', () => {
        expect(evaluateConditionNode(pafCl003, { category: 'AGRICULTURAL_LABOUR' })).toBe(true)
        expect(evaluateConditionNode(pafCl003, { category: 'TENANT' })).toBe(true)
        expect(evaluateConditionNode(pafCl003, { category: 'LANDOWNER' })).toBe(false)
      })

      it('PAF_CL_004: structure photos required when structure_count > 0', () => {
        expect(evaluateConditionNode(pafCl004, { structure_count: 2 })).toBe(true)
        expect(evaluateConditionNode(pafCl004, { structure_count: 0 })).toBe(false)
      })

      it('PAF_CL_006: BPL certificate required when is_bpl is true', () => {
        expect(evaluateConditionNode(pafCl006, { is_bpl: true })).toBe(true)
        expect(evaluateConditionNode(pafCl006, { is_bpl: false })).toBe(false)
      })
    })

    describe('R&R Payroll Normalized Rules (M80 Conformance)', () => {
      const rnrRfctlarrFloors = { field: 'acq_mode_id', op: 'eq', value: 2 }

      it('RNR_RFCTLARR_FLOORS: verifies statutory floor only for RFCTLARR (acq_mode_id = 2)', () => {
        expect(evaluateConditionNode(rnrRfctlarrFloors, { acq_mode_id: 2 })).toBe(true)
        expect(evaluateConditionNode(rnrRfctlarrFloors, { acq_mode_id: 1 })).toBe(false)
        expect(evaluateConditionNode(rnrRfctlarrFloors, { acq_mode_id: 6 })).toBe(false)
      })
    })
  })

  // ───────────────────────────────────────────────────────────────────────────
  // 8. Backward Compatibility: Flat Key-Value Objects
  // ───────────────────────────────────────────────────────────────────────────
  describe('Legacy Flat Key-Value Map Fallback Compatibility', () => {
    it('evaluates single key-value flat object with scalar value', () => {
      const flat = { acq_mode_id: 6 }
      expect(evaluateConditionNode(flat, { acq_mode_id: 6 })).toBe(true)
      expect(evaluateConditionNode(flat, { acq_mode_id: 1 })).toBe(false)
    })

    it('evaluates single key-value flat object with array value (implicit in)', () => {
      const flat = { acq_mode_id: [1, 2, 6] }
      expect(evaluateConditionNode(flat, { acq_mode_id: 2 })).toBe(true)
      expect(evaluateConditionNode(flat, { acq_mode_id: 4 })).toBe(false)
    })

    it('evaluates multi-key flat object with implicit AND semantics', () => {
      const flatMulti = { acq_mode_id: 1, current_stage_cd: 'Drafting' }
      expect(evaluateConditionNode(flatMulti, { acq_mode_id: 1, current_stage_cd: 'Drafting' })).toBe(true)
      expect(evaluateConditionNode(flatMulti, { acq_mode_id: 1, current_stage_cd: 'Approved' })).toBe(false)
      expect(evaluateConditionNode(flatMulti, { acq_mode_id: 2, current_stage_cd: 'Drafting' })).toBe(false)
    })
  })

  // ───────────────────────────────────────────────────────────────────────────
  // 9. extractTargetStageCode Helper Conformance
  // ───────────────────────────────────────────────────────────────────────────
  describe('extractTargetStageCode extraction helper', () => {
    it('extracts stage code from explicit field node', () => {
      const node = { field: 'current_stage_cd', op: 'eq', value: 'SECTION_4' }
      expect(extractTargetStageCode(node, 'DRAFTING')).toBe('SECTION_4')
    })

    it('returns current state code if listed in target value array', () => {
      const node = { field: 'stage_code', op: 'in', value: ['INIT', 'SECTION_4', 'SECTION_7'] }
      expect(extractTargetStageCode(node, 'SECTION_4')).toBe('SECTION_4')
    })

    it('returns first array item if current state code not in array', () => {
      const node = { field: 'stage', op: 'in', value: ['INIT', 'SECTION_4'] }
      expect(extractTargetStageCode(node, 'OTHER')).toBe('INIT')
    })

    it('recursively searches inside logical AND node', () => {
      const node = {
        and: [
          { field: 'acq_mode_id', op: 'eq', value: 1 },
          { field: 'current_stage_cd', op: 'eq', value: 'SECTION_7' },
        ],
      }
      expect(extractTargetStageCode(node, 'INIT')).toBe('SECTION_7')
    })

    it('returns null when node contains no stage reference', () => {
      const node = { field: 'has_forest_land', op: 'eq', value: true }
      expect(extractTargetStageCode(node, 'INIT')).toBeNull()
    })
  })
})

