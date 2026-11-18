import { describe, it, expect } from 'vitest'
import { evaluateConditionNode } from '@/core/rules/ConditionEvaluator'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import * as fs from 'fs'
import * as path from 'path'

// Read the migration file to extract and test the exact 33 seeded rules
describe('ManualChecklistRules33Conformance — 33 Genuine Manual Rules Verification', () => {
  const migrationPath = path.join(__dirname, '../../../../db/migrations/M94_seed_statutory_manual_checklist_rules.sql')
  const migrationContent = fs.readFileSync(migrationPath, 'utf8')

  const expectedRules = [
    // Module 2: Land Acquisition (8)
    'CBA_SEC_7_BOARD_APPROVAL',
    'CBA_SEC_7_PROSPECTING_EXTENSION',
    'CBA_SEC_7_RF_4000_PLAN',
    'CBA_SEC_9_RF_4000_PLAN',
    'CBA_SEC_11_NEWSPAPER_NOTICES',
    'RFCTLARR_TENANCY_RATE_EVIDENCE',
    'RFCTLARR_GOVT_RATE_EVIDENCE',
    'RFCTLARR_FOREST_RATE_EVIDENCE',
    // Module 5: Possession (4)
    'POSSESSION_MOUZA_UTILIZATION_PLAN',
    'POSSESSION_TENANCY_RATE_PROOF',
    'POSSESSION_GOVT_RATE_PROOF',
    'POSSESSION_FOREST_RATE_PROOF',
    // Module 6: PAF Census (5)
    'RNR_SURVEY_AGENCY_ORDER',
    'RNR_REHAB_SITE_PR_COMPLIANCE',
    'RNR_ASSET_SOR_RATE_CHARTS',
    'RNR_VILLAGE_SHIFTING_MOUZA_PLAN',
    'RNR_REHAB_VILLAGERS_CONSENT',
    // Module 4: Compensation Payroll (2)
    'COMP_PAYROLL_POSSESSION_SANCTION',
    'COMP_PAYROLL_CBA_14_1_AGREEMENT',
    // Module 7: Asset R&R (4)
    'ASSET_PAYROLL_POSSESSION_SANCTION',
    'ASSET_PAYROLL_APPROVED_PWD_RATES',
    'ASSET_PAYROLL_NO_PRIOR_COMPENSATION_AFFIDAVIT',
    'ASSET_PAYROLL_SEC_108_CIL_POLICY_AFFIDAVIT',
    // Module 10: Land Loser Employment (10)
    'EMP_NOMINEE_PHYSICAL_BIODATA',
    'EMP_NOMINEE_MAGISTRATE_AFFIDAVIT',
    'EMP_CIRCLE_OFFICER_OWNERSHIP_CERT',
    'EMP_ENCUMBRANCE_FREE_POSSESSION_CERT',
    'EMP_MOUZA_MINE_WORKING_PLAN',
    'EMP_CNT_BILATERAL_AGREEMENT',
    'EMP_STATE_AUTHENTICATED_ROR',
    'EMP_REGISTERED_DEEDS',
    'EMP_SEC_9_DATE_MAGISTRATE_AFFIDAVIT',
    'EMP_LAWYER_LEGAL_TITLE_OPINION',
  ]

  it('contains exactly 33 unique canonical rule codes in migration M94', () => {
    expect(expectedRules).toHaveLength(33)
    const uniqueCodes = new Set(expectedRules)
    expect(uniqueCodes.size).toBe(33)

    for (const code of expectedRules) {
      expect(migrationContent).toContain(`'${code}'`)
    }
  })

  it('all 33 rules have valid MODULE_CODES definitions', () => {
    const validModuleCodes = new Set(Object.values(MODULE_CODES))

    const moduleAssignments: Record<string, string> = {
      CBA_SEC_7_BOARD_APPROVAL: MODULE_CODES.LAND_SCHEDULE,
      CBA_SEC_7_PROSPECTING_EXTENSION: MODULE_CODES.LAND_SCHEDULE,
      CBA_SEC_7_RF_4000_PLAN: MODULE_CODES.LAND_SCHEDULE,
      CBA_SEC_9_RF_4000_PLAN: MODULE_CODES.LAND_SCHEDULE,
      CBA_SEC_11_NEWSPAPER_NOTICES: MODULE_CODES.LAND_SCHEDULE,
      RFCTLARR_TENANCY_RATE_EVIDENCE: MODULE_CODES.LAND_SCHEDULE,
      RFCTLARR_GOVT_RATE_EVIDENCE: MODULE_CODES.LAND_SCHEDULE,
      RFCTLARR_FOREST_RATE_EVIDENCE: MODULE_CODES.LAND_SCHEDULE,

      POSSESSION_MOUZA_UTILIZATION_PLAN: MODULE_CODES.POSSESSION,
      POSSESSION_TENANCY_RATE_PROOF: MODULE_CODES.POSSESSION,
      POSSESSION_GOVT_RATE_PROOF: MODULE_CODES.POSSESSION,
      POSSESSION_FOREST_RATE_PROOF: MODULE_CODES.POSSESSION,

      RNR_SURVEY_AGENCY_ORDER: MODULE_CODES.PAF_CENSUS,
      RNR_REHAB_SITE_PR_COMPLIANCE: MODULE_CODES.PAF_CENSUS,
      RNR_ASSET_SOR_RATE_CHARTS: MODULE_CODES.PAF_CENSUS,
      RNR_VILLAGE_SHIFTING_MOUZA_PLAN: MODULE_CODES.PAF_CENSUS,
      RNR_REHAB_VILLAGERS_CONSENT: MODULE_CODES.PAF_CENSUS,

      COMP_PAYROLL_POSSESSION_SANCTION: MODULE_CODES.COMPENSATION_PAYROLL,
      COMP_PAYROLL_CBA_14_1_AGREEMENT: MODULE_CODES.COMPENSATION_PAYROLL,

      ASSET_PAYROLL_POSSESSION_SANCTION: MODULE_CODES.RNR_PAYROLL,
      ASSET_PAYROLL_APPROVED_PWD_RATES: MODULE_CODES.RNR_PAYROLL,
      ASSET_PAYROLL_NO_PRIOR_COMPENSATION_AFFIDAVIT: MODULE_CODES.RNR_PAYROLL,
      ASSET_PAYROLL_SEC_108_CIL_POLICY_AFFIDAVIT: MODULE_CODES.RNR_PAYROLL,

      EMP_NOMINEE_PHYSICAL_BIODATA: MODULE_CODES.EMPLOYMENT_APP,
      EMP_NOMINEE_MAGISTRATE_AFFIDAVIT: MODULE_CODES.EMPLOYMENT_APP,
      EMP_CIRCLE_OFFICER_OWNERSHIP_CERT: MODULE_CODES.EMPLOYMENT_APP,
      EMP_ENCUMBRANCE_FREE_POSSESSION_CERT: MODULE_CODES.EMPLOYMENT_APP,
      EMP_MOUZA_MINE_WORKING_PLAN: MODULE_CODES.EMPLOYMENT_APP,
      EMP_CNT_BILATERAL_AGREEMENT: MODULE_CODES.EMPLOYMENT_APP,
      EMP_STATE_AUTHENTICATED_ROR: MODULE_CODES.EMPLOYMENT_APP,
      EMP_REGISTERED_DEEDS: MODULE_CODES.EMPLOYMENT_APP,
      EMP_SEC_9_DATE_MAGISTRATE_AFFIDAVIT: MODULE_CODES.EMPLOYMENT_APP,
      EMP_LAWYER_LEGAL_TITLE_OPINION: MODULE_CODES.EMPLOYMENT_APP,
    }

    for (const [ruleCode, modCode] of Object.entries(moduleAssignments)) {
      expect(validModuleCodes.has(modCode as any)).toBe(true)
      expect(migrationContent).toContain(`'${ruleCode}'`)
      expect(migrationContent).toContain(`'${modCode}'`)
    }
  })

  describe('AST Condition Node (show_if) Logic Evaluation', () => {
    it('evaluates CBA Stage 7 conditions correctly', () => {
      const condition = {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 1 },
          { op: 'eq', field: 'current_stage_cd', value: 'SEC_7' },
        ],
      }
      expect(evaluateConditionNode(condition, { acq_mode_id: 1, current_stage_cd: 'SEC_7' })).toBe(true)
      expect(evaluateConditionNode(condition, { acq_mode_id: 1, current_stage_cd: 'SEC_4' })).toBe(false)
      expect(evaluateConditionNode(condition, { acq_mode_id: 2, current_stage_cd: 'SEC_7' })).toBe(false)
    })

    it('evaluates RFCTLARR Tenancy Rate Evidence condition correctly', () => {
      const condition = {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 2 },
          { op: 'eq', field: 'has_tenancy_land', value: true },
        ],
      }
      expect(evaluateConditionNode(condition, { acq_mode_id: 2, has_tenancy_land: true })).toBe(true)
      expect(evaluateConditionNode(condition, { acq_mode_id: 2, has_tenancy_land: false })).toBe(false)
      expect(evaluateConditionNode(condition, { acq_mode_id: 1, has_tenancy_land: true })).toBe(false)
    })

    it('evaluates CNT Bilateral Agreement condition correctly', () => {
      const condition = {
        and: [
          { op: 'eq', field: 'module_code', value: 'EMPLOYMENT_APP' },
          { op: 'eq', field: 'is_cnt_applicable', value: true },
        ],
      }
      expect(evaluateConditionNode(condition, { module_code: 'EMPLOYMENT_APP', is_cnt_applicable: true })).toBe(true)
      expect(evaluateConditionNode(condition, { module_code: 'EMPLOYMENT_APP', is_cnt_applicable: false })).toBe(false)
      expect(evaluateConditionNode(condition, { module_code: 'LAND_SCHEDULE', is_cnt_applicable: true })).toBe(false)
    })

    it('evaluates CIL Policy choice affidavit condition correctly', () => {
      const condition = {
        and: [
          { op: 'eq', field: 'module_code', value: 'RNR_PAYROLL' },
          { op: 'eq', field: 'opted_cil_policy', value: true },
        ],
      }
      expect(evaluateConditionNode(condition, { module_code: 'RNR_PAYROLL', opted_cil_policy: true })).toBe(true)
      expect(evaluateConditionNode(condition, { module_code: 'RNR_PAYROLL', opted_cil_policy: false })).toBe(false)
      expect(evaluateConditionNode(condition, { module_code: 'COMPENSATION_PAYROLL', opted_cil_policy: true })).toBe(false)
    })
  })
})
