/**
 * Step Groups Configuration (COALRR Universal Workflow Platform).
 *
 * Single source of truth for micro-step groups and multi-signature matrices
 * across all COALRR modules (Land Schedule, Employment Apps, Compensation Payroll).
 *
 * Conforms strictly to AGENTS.md rules and config-management.md requirements.
 */
import { ACQ_MODE_ID, MODULE_CODES, type CanonicalModuleCode } from './module-codes.config'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from './rbac.config'

export interface StatutoryStageConfig {
  code: string
  label: string
  order: number
}

/**
 * Canonical statutory checklist stage registry (shared by GetChecklistStatusUseCase
 * and WorkflowSpine boot-time edge declaration validation).
 */
export function getStatutoryStagesForModule(moduleCode: string, acqModeId?: number): StatutoryStageConfig[] {
  if (
    moduleCode === MODULE_CODES.LAND_SCHEDULE ||
    moduleCode === 'LAND_SCHEDULE_CBA' ||
    moduleCode === 'LAND_SCHEDULE_DP' ||
    moduleCode === 'LAND_SCHEDULE_RFCTLARR'
  ) {
    if (acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE) {
      return [
        { code: 'INIT', label: 'Initiation & Title Checklist', order: 1 },
        { code: 'NEGOTIATION', label: 'Price Negotiation Checklist', order: 2 },
        { code: 'DEED_EXECUTION', label: 'Sale Deed Execution Checklist', order: 3 },
        { code: 'MUTATION', label: 'Land Mutation & Handover Checklist', order: 4 },
      ]
    }
    if (acqModeId === ACQ_MODE_ID.RFCTLARR || acqModeId === 3 || acqModeId === 6) {
      return [
        { code: 'INIT', label: 'Initiation Checklist', order: 1 },
        { code: 'STATE_LA', label: 'State LA & Cost Deposit Checklist', order: 2 },
        { code: 'SEC_19', label: 'Section 19 Declaration Checklist', order: 3 },
        { code: 'MUTATION', label: 'Award & Mutation Checklist', order: 4 },
      ]
    }
    // Default to CBA (acq_mode_id === 1 or CBA Act)
    return [
      { code: 'INIT', label: 'Initiation Checklist', order: 1 },
      { code: 'SECTION_4', label: 'Section 4 Checklist', order: 2 },
      { code: 'SECTION_7', label: 'Section 7 Checklist', order: 3 },
      { code: 'SECTION_9', label: 'Section 9 Checklist', order: 4 },
      { code: 'SECTION_11', label: 'Section 11 Checklist', order: 5 },
    ]
  }

  if (moduleCode === MODULE_CODES.EMPLOYMENT_APP) {
    return [
      { code: 'UNIT_VERIFICATION', label: 'Unit Verification & Nominee Pooling', order: 1 },
      { code: 'AREA_VERIFICATION', label: 'Area Verification & Committee Clearances', order: 2 },
      { code: 'HQ_SCREENING', label: 'HQ Screening, Sanction & Appointment', order: 3 },
    ]
  }

  if (moduleCode === MODULE_CODES.COMPENSATION_PAYROLL) {
    return [
      { code: 'UNIT_STAGE', label: 'Unit Roll Preparation & Verification', order: 1 },
      { code: 'AREA_STAGE', label: 'Area Office Vetting & Public Notice', order: 2 },
      { code: 'HQ_DISBURSEMENT', label: 'HQ Consent, Sanction & Disbursement', order: 3 },
    ]
  }

  return [
    { code: 'OPERATIONAL', label: 'Operational Clearances & Requirements', order: 1 },
  ]
}

export const STATUTORY_CHECKLIST_STAGE_CODES: ReadonlyArray<string> = Array.from(
  new Set([
    ...getStatutoryStagesForModule(MODULE_CODES.LAND_SCHEDULE, ACQ_MODE_ID.CBA).map((s) => s.code),
    ...getStatutoryStagesForModule(MODULE_CODES.LAND_SCHEDULE, ACQ_MODE_ID.RFCTLARR).map((s) => s.code),
    ...getStatutoryStagesForModule(MODULE_CODES.LAND_SCHEDULE, ACQ_MODE_ID.DIRECT_PURCHASE).map((s) => s.code),
    ...getStatutoryStagesForModule(MODULE_CODES.EMPLOYMENT_APP).map((s) => s.code),
    ...getStatutoryStagesForModule(MODULE_CODES.COMPENSATION_PAYROLL).map((s) => s.code),
    ...getStatutoryStagesForModule('OPERATIONAL').map((s) => s.code),
  ])
)

export interface StepDefinitionConfig {
  readonly stepKey: string
  readonly stepLabel: string
  readonly stepOrder: number
  readonly requiredRole: string
  readonly isMandatory: boolean
  readonly requiredPermission?: string
  readonly showIf?: Record<string, unknown>
}

export interface StepGroupConfig {
  readonly groupCode: string
  readonly groupLabel: string
  readonly requiredForTransition: string
  readonly description?: string
  readonly steps: ReadonlyArray<StepDefinitionConfig>
}

export const STEP_GROUPS_CONFIG: Record<CanonicalModuleCode, Record<string, StepGroupConfig>> = {
  [MODULE_CODES.LAND_SCHEDULE]: {
    FORM_VII_SIGNATURES: {
      groupCode: 'FORM_VII_SIGNATURES',
      groupLabel: 'Form-VII Reconciliation Certificate (12 Signatures)',
      requiredForTransition: 'AREA_VETTING',
      description: 'Reconciliation signatures from Purchasing Colliery and Adjacent Colliery management teams.',
      steps: [
        { stepKey: 'pur_land_clerk', stepLabel: 'Purchasing Land Clerk', stepOrder: 1, requiredRole: ROLE_NAMES.LAND_CLERK, isMandatory: true },
        { stepKey: 'pur_surveyor', stepLabel: 'Purchasing Survey Officer', stepOrder: 2, requiredRole: ROLE_NAMES.UNIT_SURVEYOR, isMandatory: true },
        { stepKey: 'pur_manager', stepLabel: 'Purchasing Colliery Manager', stepOrder: 3, requiredRole: ROLE_NAMES.COLLIERY_MANAGER, isMandatory: true },
        { stepKey: 'pur_agent', stepLabel: 'Purchasing Project Agent', stepOrder: 4, requiredRole: ROLE_NAMES.PROJECT_AGENT, isMandatory: true },
        { stepKey: 'pur_area_officer', stepLabel: 'Purchasing Area Land Officer', stepOrder: 5, requiredRole: ROLE_NAMES.AREA_LAND_OFFICER, isMandatory: true },
        { stepKey: 'pur_area_gm', stepLabel: 'Purchasing Area GM', stepOrder: 6, requiredRole: ROLE_NAMES.AREA_GENERAL_MANAGER, isMandatory: true },
        { stepKey: 'adj_land_clerk', stepLabel: 'Adjacent Land Clerk', stepOrder: 7, requiredRole: ROLE_NAMES.LAND_CLERK, isMandatory: true },
        { stepKey: 'adj_surveyor', stepLabel: 'Adjacent Survey Officer', stepOrder: 8, requiredRole: ROLE_NAMES.UNIT_SURVEYOR, isMandatory: true },
        { stepKey: 'adj_manager', stepLabel: 'Adjacent Colliery Manager', stepOrder: 9, requiredRole: ROLE_NAMES.COLLIERY_MANAGER, isMandatory: true },
        { stepKey: 'adj_agent', stepLabel: 'Adjacent Project Agent', stepOrder: 10, requiredRole: ROLE_NAMES.PROJECT_AGENT, isMandatory: true },
        { stepKey: 'adj_area_officer', stepLabel: 'Adjacent Area Land Officer', stepOrder: 11, requiredRole: ROLE_NAMES.AREA_LAND_OFFICER, isMandatory: true },
        { stepKey: 'adj_area_gm', stepLabel: 'Adjacent Area GM', stepOrder: 12, requiredRole: ROLE_NAMES.AREA_GENERAL_MANAGER, isMandatory: true },
      ],
    },
    FORM_XXII_SIGNATURES: {
      groupCode: 'FORM_XXII_SIGNATURES',
      groupLabel: 'Form-XXII Area Land Cell Scrutiny (3 Signatures)',
      requiredForTransition: 'HQ_PARALLEL_VETTING',
      description: 'Scrutiny and vetting signatures from Area Land Cell for forwarding to Headquarter.',
      steps: [
        { stepKey: 'area_cell_member', stepLabel: 'Area Land Cell Member', stepOrder: 1, requiredRole: ROLE_NAMES.AREA_LAND_CELL_MEMBER, isMandatory: true },
        { stepKey: 'area_land_officer', stepLabel: 'Area Land Officer', stepOrder: 2, requiredRole: ROLE_NAMES.AREA_LAND_OFFICER, isMandatory: true },
        { stepKey: 'area_gm', stepLabel: 'Area General Manager', stepOrder: 3, requiredRole: ROLE_NAMES.AREA_GENERAL_MANAGER, isMandatory: true },
      ],
    },
  },
  [MODULE_CODES.EMPLOYMENT_APP]: {
    DOCUMENT_VERIFICATION: {
      groupCode: 'DOCUMENT_VERIFICATION',
      groupLabel: 'Applicant Document Verification',
      requiredForTransition: 'UNIT_SCRUTINY',
      description: 'Verification of Aadhaar, Educational Certificates, and Relationship Proofs.',
      steps: [
        { stepKey: 'identity_verified', stepLabel: 'Aadhaar & Identity Verified', stepOrder: 1, requiredRole: ROLE_NAMES.LAND_CLERK, isMandatory: true },
        { stepKey: 'education_verified', stepLabel: 'Educational Certificate Verified', stepOrder: 2, requiredRole: TIER_PERMISSION_CODES.UNIT_OFFICE, isMandatory: true },
        { stepKey: 'land_title_verified', stepLabel: 'Land Ownership Link Verified', stepOrder: 3, requiredRole: ROLE_NAMES.UNIT_SURVEYOR, isMandatory: true },
      ],
    },
    COMMITTEE_APPROVAL: {
      groupCode: 'COMMITTEE_APPROVAL',
      groupLabel: 'Employment Screening Committee Approval',
      requiredForTransition: 'SCREENING_PASSED',
      description: 'Signatures from 3-member Area Screening Committee.',
      steps: [
        { stepKey: 'member_1_sign', stepLabel: 'Screening Officer Signature', stepOrder: 1, requiredRole: ROLE_NAMES.AREA_LAND_OFFICER, isMandatory: true },
        { stepKey: 'member_2_sign', stepLabel: 'Personnel Manager Signature', stepOrder: 2, requiredRole: TIER_PERMISSION_CODES.AREA_OFFICE, isMandatory: true },
        { stepKey: 'chairman_sign', stepLabel: 'Area GM Approval Signature', stepOrder: 3, requiredRole: ROLE_NAMES.AREA_GENERAL_MANAGER, isMandatory: true },
      ],
    },
  },
  [MODULE_CODES.COMPENSATION_PAYROLL]: {
    PAYROLL_VERIFICATION: {
      groupCode: 'PAYROLL_VERIFICATION',
      groupLabel: 'Compensation Payroll Pre-Audit Verification',
      requiredForTransition: 'APPROVAL_PENDING',
      description: 'Pre-audit calculations, land rate verification, and finance budget check.',
      steps: [
        { stepKey: 'calc_verified', stepLabel: 'Valuation & Calculation Audit', stepOrder: 1, requiredRole: ROLE_NAMES.AREA_LAND_OFFICER, isMandatory: true },
        { stepKey: 'beneficiary_verified', stepLabel: 'Bank & Beneficiary Account Audit', stepOrder: 2, requiredRole: TIER_PERMISSION_CODES.AREA_OFFICE, isMandatory: true },
        { stepKey: 'budget_verified', stepLabel: 'Finance Budget Concurrence', stepOrder: 3, requiredRole: ROLE_NAMES.AREA_FINANCE_MANAGER, isMandatory: true },
      ],
    },
  },
  [MODULE_CODES.COMPENSATION_PAYROLL_DP]: {},
  [MODULE_CODES.FORM_I_CLAIM]: {},
  [MODULE_CODES.PROJECT]: {},
  [MODULE_CODES.PAF_CENSUS]: {
    PAF_REGISTRATION: {
      groupCode: 'PAF_DATA_ENTRY',
      groupLabel: 'Family Data Entry (5 Steps)',
      requiredForTransition: 'PAF_FIELDSURVEY',
      description: 'Stepper form completion by field surveyor.',
      steps: [
        { stepKey: 'family_head_entry',   stepLabel: 'Family Head Details Entry',           stepOrder: 1, requiredRole: ROLE_NAMES.UNIT_SURVEYOR, isMandatory: true },
        { stepKey: 'pan_capture',         stepLabel: 'PAN Card Capture & Upload',           stepOrder: 2, requiredRole: ROLE_NAMES.UNIT_SURVEYOR, isMandatory: true },
        { stepKey: 'members_entry',       stepLabel: 'Family Members Entry',                stepOrder: 3, requiredRole: ROLE_NAMES.UNIT_SURVEYOR, isMandatory: true },
        { stepKey: 'assets_entry',        stepLabel: 'Assets Entry (Structures/Trees/Crops)', stepOrder: 4, requiredRole: ROLE_NAMES.UNIT_SURVEYOR, isMandatory: true },
        { stepKey: 'socioeconomic_entry', stepLabel: 'CL-3 Socio-Economic Survey',          stepOrder: 5, requiredRole: ROLE_NAMES.UNIT_SURVEYOR, isMandatory: true },
      ],
    },
    PAF_AREA_VERIFICATION: {
      groupCode: 'PAF_VERIFICATION',
      groupLabel: 'Area Officer Verification',
      requiredForTransition: 'PAF_VERIFICATION',
      description: 'PAN visual verification and asset spot check by Area Land Dealing Officer.',
      steps: [
        { stepKey: 'pan_visual_verify', stepLabel: 'PAN Card Visual Verification', stepOrder: 1, requiredRole: ROLE_NAMES.AREA_LAND_OFFICER, isMandatory: true },
        { stepKey: 'asset_spot_check',  stepLabel: 'Asset Spot Check',             stepOrder: 2, requiredRole: ROLE_NAMES.AREA_LAND_OFFICER, isMandatory: false },
      ],
    },
    PAF_LOCK: {
      groupCode: 'PAF_LOCK_REVIEW',
      groupLabel: 'GM Lock Review',
      requiredForTransition: 'PAF_LOCKED',
      description: 'Final census lock by Area GM.',
      steps: [
        { stepKey: 'gm_final_lock', stepLabel: 'Area GM Final Lock Approval', stepOrder: 1, requiredRole: ROLE_NAMES.AREA_GENERAL_MANAGER, isMandatory: true },
      ],
    },
  },
  [MODULE_CODES.POSSESSION]: {},
  [MODULE_CODES.RNR_PAYROLL]: {},
  [MODULE_CODES.RNR_ALLOTMENT]: {},
  [MODULE_CODES.RNR_COLONY]: {},
  [MODULE_CODES.DISBURSEMENT]: {},
  [MODULE_CODES.DOCUMENT_ENGINE]: {},
  [MODULE_CODES.FILE_MANAGEMENT]: {},
  [MODULE_CODES.PROJECT_MASTER]: {},
  [MODULE_CODES.LAND_SCHEDULE_CBA]: {},
  [MODULE_CODES.LAND_SCHEDULE_RFCTLARR]: {},
  [MODULE_CODES.LAND_SCHEDULE_DP]: {},
}


/**
 * Utility helper to retrieve a specific step group configuration safely.
 */
export function getStepGroupConfig(moduleCode: string, groupCode: string): StepGroupConfig | undefined {
  const normModule = moduleCode.toUpperCase() as CanonicalModuleCode
  const moduleConfig = STEP_GROUPS_CONFIG[normModule]
  if (!moduleConfig) return undefined
  return moduleConfig[groupCode]
}
