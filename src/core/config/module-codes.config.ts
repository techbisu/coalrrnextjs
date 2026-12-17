/**
 * Module Codes Configuration (COALRR spec §2.3).
 *
 * Single source of truth for canonical module codes across the application.
 * Eliminates inconsistent strings like 'LAND_ACQ_PROPOSAL' vs 'LAND_SCHEDULE' vs 'land_schedule'.
 */

export const MODULE_CODES = {
  LAND_SCHEDULE: 'LAND_SCHEDULE',
  LAND_SCHEDULE_CBA: 'LAND_SCHEDULE_CBA',
  LAND_SCHEDULE_RFCTLARR: 'LAND_SCHEDULE_RFCTLARR',
  LAND_SCHEDULE_DP: 'LAND_SCHEDULE_DP',
  COMPENSATION_PAYROLL: 'COMPENSATION_PAYROLL',
  COMPENSATION_PAYROLL_DP: 'COMPENSATION_PAYROLL_DP',
  EMPLOYMENT_APP: 'EMPLOYMENT_APP',
  FORM_I_CLAIM: 'FORM_I_CLAIM',
  PROJECT: 'PROJECT',
  PROJECT_MASTER: 'PROJECT_MASTER',
  PAF_CENSUS: 'PAF_CENSUS',
  PAF: 'PAF_CENSUS',
  POSSESSION: 'POSSESSION',
  RNR_PAYROLL: 'RNR_PAYROLL',
  RNR_ALLOTMENT: 'RNR_ALLOTMENT',
  RNR_COLONY: 'RNR_COLONY',
  DISBURSEMENT: 'DISBURSEMENT',
  DOCUMENT_ENGINE: 'DOCUMENT_ENGINE',
  FILE_MANAGEMENT: 'FILE_MANAGEMENT',
} as const

import { DRAFTING_STATES, isDraftingStage } from './workflow-stages'



export type CanonicalModuleCode = Exclude<keyof typeof MODULE_CODES, 'PAF'>

export const CHECKABLE_ENTITY_TYPES = {
  ACQ_LAND_SCHEDULE: 'acq_land_schedule',
  COMPENSATION_PAYROLL: 'compensation_payroll',
  EMPLOYMENT_APPLICATION: 'employment_application',
  NOMINEE_POOL: 'nominee_pool',
  NOMINEE_POOL_CONTRIBUTION: 'nominee_pool_contribution',
  FORM_I_CLAIM: 'form_i_claim',
  PROJECT: 'project',
  PAF_FAMILY: 'paf_family',
  PAF_ASSET: 'paf_asset',
  POSSESSION_RECORD: 'possession_record',
  RNR_PAYROLL: 'rnr_payroll',
  RNR_ALLOTMENT: 'rnr_allotment',
  RNR_COLONY: 'rnr_colony',
  DISBURSEMENT_ORDER: 'disbursement_order',
  FORM_D_LEDGER: 'form_d_ledger',
  ENTITLEMENT_LEDGER: 'entitlement_ledger',
} as const

export const ACQ_LAND_SCHEDULE = CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE

export type CheckableEntityType = typeof CHECKABLE_ENTITY_TYPES[keyof typeof CHECKABLE_ENTITY_TYPES]

/**
 * Canonical count of CBA possession verification checklist rules
 * (POSSESSION_CBA_CHK_01..08 — Appendix C / M101 §4.3).
 */
export const POSSESSION_CBA_CHECKLIST_RULE_COUNT = 8

export const ACQ_MODE_ID = {
  CBA: 1,
  RFCTLARR: 2,
  GOVT_TRANSFER: 3,
  LEASE_GOVT: 4,
  FOREST_DIVERSION: 5,
  DIRECT_PURCHASE: 6,
  INHERITED_LAND: 7,
  LA_ACT_1948: 8,
  LEASE_TENANCY: 9,
} as const;

/**
 * Normalizes raw entity type strings or aliases to canonical CHECKABLE_ENTITY_TYPES values.
 * Example: 'ACQ_PROPOSAL', 'LAND_SCHEDULE', 'acq_land_schedule' -> 'acq_land_schedule'
 */
export function normalizeCheckableEntityType(rawType?: string | null): CheckableEntityType {
  if (!rawType || typeof rawType !== 'string') {
    throw new Error(`Invalid entity_type: '${rawType}'`)
  }

  const trimmed = rawType.trim()
  const lower = trimmed.toLowerCase()

  // 1. Direct match with CHECKABLE_ENTITY_TYPES
  if (Object.values(CHECKABLE_ENTITY_TYPES).includes(lower as any)) {
    return lower as CheckableEntityType
  }

  // 2. Exact match with MODULE_CODES or recognized canonical aliases
  const upper = trimmed.toUpperCase()
  if (
    upper === 'LAND_SCHEDULE' ||
    upper === 'ACQ_LAND_SCHEDULE' ||
    upper === 'ACQ_PROPOSAL' ||
    upper === 'LAND_ACQ_PROPOSAL' ||
    upper === 'LAND_ACQ_SCHEDULE' ||
    upper === 'LAND_ACQUISITION' ||
    upper === 'PROPOSAL'
  ) {
    return CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
  }
  if (upper === 'COMPENSATION_PAYROLL' || upper === 'PAYROLL') {
    return CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL
  }
  if (upper === 'EMPLOYMENT_APP' || upper === 'EMPLOYMENT_APPLICATION' || upper === 'EMPLOYMENT') {
    return CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION
  }
  if (upper === 'NOMINEE_POOL_CONTRIBUTION' || lower === 'nominee_pool_contribution' || upper === 'POOL_CONTRIBUTION' || lower === 'pool_contribution') {
    return CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION
  }
  if (upper === 'NOMINEE_POOL' || lower === 'nominee_pool' || upper === 'POOL') {
    return CHECKABLE_ENTITY_TYPES.NOMINEE_POOL
  }
  if (upper === 'FORM_I_CLAIM' || upper === 'FORM_I') {
    return CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM
  }
  if (
    upper === 'PROJECT' ||
    upper === 'PROJECT_MODULE' ||
    upper === 'PROJECT_MASTER' ||
    upper === 'PROJECT-MASTER' ||
    upper === 'MST_PROJECT' ||
    lower === 'project-master' ||
    lower === 'mst_project' ||
    lower === 'mst-project'
  ) {
    return CHECKABLE_ENTITY_TYPES.PROJECT
  }
  if (upper === 'PAF_FAMILY' || upper === 'PAF' || upper === 'PAF_CENSUS' || lower === 'paf_family' || lower === 'paf_census') {
    return CHECKABLE_ENTITY_TYPES.PAF_FAMILY
  }
  if (upper === 'PAF_ASSET' || lower === 'paf_asset') {
    return CHECKABLE_ENTITY_TYPES.PAF_ASSET
  }
  if (upper === 'POSSESSION' || upper === 'POSSESSION_RECORD' || lower === 'possession_record' || lower === 'possession') {
    return CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD
  }
  if (
    upper === 'RNR_PAYROLL' ||
    upper === 'RNR_ASSET_PAYROLL' ||
    lower === 'rnr_payroll' ||
    lower === 'rnr_asset_payroll'
  ) {
    return CHECKABLE_ENTITY_TYPES.RNR_PAYROLL
  }
  if (
    upper === 'RNR_ALLOTMENT' ||
    upper === 'PLOT_ALLOTMENT' ||
    lower === 'rnr_allotment' ||
    lower === 'plot_allotment'
  ) {
    return CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT
  }
  if (
    upper === 'RNR_COLONY' ||
    upper === 'COLONY' ||
    upper === 'RESETTLEMENT_COLONY' ||
    lower === 'rnr_colony' ||
    lower === 'colony' ||
    lower === 'resettlement_colony'
  ) {
    return CHECKABLE_ENTITY_TYPES.RNR_COLONY
  }
  if (upper === 'DISBURSEMENT' || upper === 'DISBURSEMENT_ORDER' || lower === 'disbursement_order') {
    return CHECKABLE_ENTITY_TYPES.DISBURSEMENT_ORDER
  }
  if (upper === 'FORM_D_LEDGER' || lower === 'form_d_ledger' || upper === 'LEDGER') {
    return CHECKABLE_ENTITY_TYPES.FORM_D_LEDGER
  }
  if (upper === 'ENTITLEMENT_LEDGER' || lower === 'entitlement_ledger') {
    return CHECKABLE_ENTITY_TYPES.ENTITLEMENT_LEDGER
  }

  throw new Error(`Invalid entity_type: '${rawType}'`)
}

/**
 * Normalizes legacy or variant module string aliases to the canonical ModuleCode.
 * Example: 'acq_land_schedule', 'land_schedule', 'LAND_ACQ_PROPOSAL', 'acq_proposal', 'proposal' -> 'LAND_SCHEDULE'
 */
export function normalizeModuleCode(rawCode?: string | null): CanonicalModuleCode {
  if (!rawCode) return 'LAND_SCHEDULE'

  const upper = rawCode.toUpperCase().trim()

  // Land Acquisition aliases
  if (
    upper === 'LAND_SCHEDULE' ||
    upper === 'ACQ_LAND_SCHEDULE' ||
    upper === 'ACQ_PROPOSAL' ||
    upper === 'LAND_ACQ_PROPOSAL' ||
    upper === 'LAND_ACQ_SCHEDULE' ||
    upper === 'LAND_ACQUISITION' ||
    upper === 'PROPOSAL'
  ) {
    return 'LAND_SCHEDULE'
  }

  // Compensation Payroll aliases
  if (upper === 'COMPENSATION_PAYROLL_DP' || upper === 'PAYROLL_DP') {
    return 'COMPENSATION_PAYROLL_DP'
  }
  if (upper === 'COMPENSATION_PAYROLL' || upper === 'PAYROLL') {
    return 'COMPENSATION_PAYROLL'
  }

  // Employment Application aliases
  if (upper === 'EMPLOYMENT_APP' || upper === 'EMPLOYMENT_APPLICATION' || upper === 'EMPLOYMENT') {
    return 'EMPLOYMENT_APP'
  }

  // Form-I Claim aliases
  if (upper === 'FORM_I_CLAIM' || upper === 'FORM_I') {
    return 'FORM_I_CLAIM'
  }

  // Project aliases
  if (
    upper === 'PROJECT' ||
    upper === 'PROJECT_MODULE' ||
    upper === 'PROJECT_MASTER' ||
    upper === 'PROJECT-MASTER' ||
    upper === 'MST_PROJECT' ||
    upper === 'MST-PROJECT'
  ) {
    return 'PROJECT'
  }

  // PAF Census aliases
  if (upper === 'PAF_CENSUS' || upper === 'PAF' || upper === 'PAF_FAMILY') {
    return 'PAF_CENSUS'
  }

  // Possession aliases
  if (upper === 'POSSESSION' || upper === 'PHYSICAL_POSSESSION' || upper === 'POSSESSION_RECORD') {
    return 'POSSESSION'
  }

  // R&R Payroll aliases
  if (upper === 'RNR_PAYROLL' || upper === 'RNR_ASSET_PAYROLL' || upper === 'RNR') {
    return 'RNR_PAYROLL'
  }

  // R&R Colony Allotment aliases
  if (upper === 'RNR_ALLOTMENT' || upper === 'PLOT_ALLOTMENT') {
    return 'RNR_ALLOTMENT'
  }

  // R&R Resettlement Colony aliases
  if (upper === 'RNR_COLONY' || upper === 'COLONY' || upper === 'RESETTLEMENT_COLONY') {
    return 'RNR_COLONY'
  }

  // Disbursement & Ledger aliases
  if (upper === 'DISBURSEMENT' || upper === 'PAYOUT' || upper === 'DISBURSEMENT_ORDER') {
    return 'DISBURSEMENT'
  }

  // Document Engine aliases
  if (upper === 'DOCUMENT_ENGINE' || upper === 'DOCUMENT' || upper === 'DOC_ENGINE') {
    return 'DOCUMENT_ENGINE'
  }

  // File Management aliases
  if (upper === 'FILE_MANAGEMENT' || upper === 'FILES' || upper === 'FILE') {
    return 'FILE_MANAGEMENT'
  }

  return 'LAND_SCHEDULE' // Default safe fallback
}

const VALID_MODULE_CODE_VALUES = new Set<string>(Object.values(MODULE_CODES))

const ENTITY_TYPE_TO_MODULE_CODE: Record<string, string> = {
  // Land Acquisition
  [CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE]: MODULE_CODES.LAND_SCHEDULE,
  land_schedule: MODULE_CODES.LAND_SCHEDULE,
  proposal: MODULE_CODES.LAND_SCHEDULE,
  acq_proposal: MODULE_CODES.LAND_SCHEDULE,
  land_acq_proposal: MODULE_CODES.LAND_SCHEDULE,
  land_acq_schedule: MODULE_CODES.LAND_SCHEDULE,
  land_acquisition: MODULE_CODES.LAND_SCHEDULE,

  // Compensation Payroll
  [CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL]: MODULE_CODES.COMPENSATION_PAYROLL,
  payroll: MODULE_CODES.COMPENSATION_PAYROLL,

  // R&R Payroll / Allotment / Colony
  [CHECKABLE_ENTITY_TYPES.RNR_PAYROLL]: MODULE_CODES.RNR_PAYROLL,
  [CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT]: MODULE_CODES.RNR_ALLOTMENT,
  [CHECKABLE_ENTITY_TYPES.RNR_COLONY]: MODULE_CODES.RNR_COLONY,
  colony: MODULE_CODES.RNR_COLONY,
  resettlement_colony: MODULE_CODES.RNR_COLONY,
  plot_allotment: MODULE_CODES.RNR_ALLOTMENT,
  rnr: MODULE_CODES.RNR_PAYROLL,
  rnr_asset_payroll: MODULE_CODES.RNR_PAYROLL,

  // PAF Census
  [CHECKABLE_ENTITY_TYPES.PAF_FAMILY]: MODULE_CODES.PAF_CENSUS,
  [CHECKABLE_ENTITY_TYPES.PAF_ASSET]: MODULE_CODES.PAF_CENSUS,
  paf_census: MODULE_CODES.PAF_CENSUS,
  paf: MODULE_CODES.PAF_CENSUS,

  // Employment
  [CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION]: MODULE_CODES.EMPLOYMENT_APP,
  employment_app: MODULE_CODES.EMPLOYMENT_APP,
  employment: MODULE_CODES.EMPLOYMENT_APP,

  // Form-I Claim
  [CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM]: MODULE_CODES.FORM_I_CLAIM,
  claims: MODULE_CODES.FORM_I_CLAIM,
  claim: MODULE_CODES.FORM_I_CLAIM,
  form_i: MODULE_CODES.FORM_I_CLAIM,

  // Project Master
  [CHECKABLE_ENTITY_TYPES.PROJECT]: MODULE_CODES.PROJECT_MASTER,
  project_master: MODULE_CODES.PROJECT_MASTER,
  project_module: MODULE_CODES.PROJECT_MASTER,
  mst_project: MODULE_CODES.PROJECT_MASTER,

  // Possession
  [CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD]: MODULE_CODES.POSSESSION,
  possession: MODULE_CODES.POSSESSION,
  record: MODULE_CODES.POSSESSION,
  physical_possession: MODULE_CODES.POSSESSION,

  // Disbursement
  [CHECKABLE_ENTITY_TYPES.DISBURSEMENT_ORDER]: MODULE_CODES.DISBURSEMENT,
  disbursement: MODULE_CODES.DISBURSEMENT,
  payout: MODULE_CODES.DISBURSEMENT,
}

/**
 * Resolves the canonical MODULE_CODES value from an entityType and/or explicitModuleCode.
 *
 * Single source of truth for UI dialogs (ForwardDialog, ReturnDialog,
 * UnifiedRoutingActionDialog) and workflow API routes.
 */
export function resolveModuleCodeForEntityType(
  entityType?: string | null,
  explicitModuleCode?: string | null
): string {
  if (explicitModuleCode && explicitModuleCode.trim()) {
    const trimmedExplicit = explicitModuleCode.trim()
    const upperExplicit = trimmedExplicit.toUpperCase()
    if (upperExplicit === 'PAF') {
      return MODULE_CODES.PAF_CENSUS
    }
    if (VALID_MODULE_CODE_VALUES.has(upperExplicit)) {
      return upperExplicit
    }
    const normalizedExplicitKey = trimmedExplicit.toLowerCase().replace(/-/g, '_')
    const mappedExplicit = ENTITY_TYPE_TO_MODULE_CODE[normalizedExplicitKey]
    if (mappedExplicit) {
      return mappedExplicit
    }
    console.warn('resolveModuleCodeForEntityType: unrecognized explicitModuleCode', {
      explicitModuleCode,
      entityType,
    })
  }

  if (!entityType || !entityType.trim()) {
    return MODULE_CODES.LAND_SCHEDULE
  }

  const trimmedEntity = entityType.trim()
  const normalizedEntityKey = trimmedEntity.toLowerCase().replace(/-/g, '_')
  const mappedEntity = ENTITY_TYPE_TO_MODULE_CODE[normalizedEntityKey]
  if (mappedEntity) {
    return mappedEntity
  }

  const upperEntity = trimmedEntity.toUpperCase()
  if (VALID_MODULE_CODE_VALUES.has(upperEntity)) {
    return upperEntity
  }

  console.warn('resolveModuleCodeForEntityType: unexpected entityType, defaulting to LAND_SCHEDULE', {
    entityType,
    explicitModuleCode,
  })
  return MODULE_CODES.LAND_SCHEDULE
}

/**
 * Returns the canonical module code string used for entity_type, workflow_code, and module_code in DB queries.
 */
export function getEntityTypeForModule(moduleCode: CanonicalModuleCode): string {
  return MODULE_CODES[moduleCode] ?? moduleCode
}

/**
 * Canonical workflow-code namespace (single source of truth).
 *
 * The LAND_SCHEDULE state machines are seeded per acquisition MODE NAME
 * (db/migrations/M32_FINAL_m2_land_acquisition.sql), not per numeric mode id:
 *   - LAND_SCHEDULE_CBA        — gazette staircase (Sec 4/7/9/11)          [mode 1]
 *   - LAND_SCHEDULE_RFCTLARR   — RFCTLARR Act 2013 notification machine   [mode 2]
 *   - LAND_SCHEDULE_DP         — negotiated deed machine (modes 3–6: govt
 *     transfer, lease, forest diversion, direct purchase all conclude by a
 *     registered deed, not a gazette notification)
 */
export const WORKFLOW_CODES = {
  LAND_SCHEDULE_CBA: 'LAND_SCHEDULE_CBA',
  LAND_SCHEDULE_DP: 'LAND_SCHEDULE_DP',
  LAND_SCHEDULE_RFCTLARR: 'LAND_SCHEDULE_RFCTLARR',
  COMPENSATION_PAYROLL: 'COMPENSATION_PAYROLL',
  COMPENSATION_PAYROLL_DP: 'COMPENSATION_PAYROLL_DP',
  PAF_CENSUS: 'PAF_CENSUS',
  PAF_FAMILY: 'PAF_FAMILY',
  POSSESSION: 'POSSESSION',
  RNR_PAYROLL: 'RNR_PAYROLL',
  RNR_ALLOTMENT: 'RNR_ALLOTMENT',
  RNR_COLONY: 'RNR_COLONY',
  DISBURSEMENT: 'DISBURSEMENT',
  EMPLOYMENT_APP: 'EMPLOYMENT_APP',
} as const

export type WorkflowCode = (typeof WORKFLOW_CODES)[keyof typeof WORKFLOW_CODES]

/** acq_mode_id → canonical workflow machine (no entry = no machine seeded). */
const WORKFLOW_MACHINE_BY_MODE: Record<number, WorkflowCode> = {
  [ACQ_MODE_ID.CBA]: WORKFLOW_CODES.LAND_SCHEDULE_CBA,
  [ACQ_MODE_ID.RFCTLARR]: WORKFLOW_CODES.LAND_SCHEDULE_RFCTLARR,
  [ACQ_MODE_ID.GOVT_TRANSFER]: WORKFLOW_CODES.LAND_SCHEDULE_DP,
  [ACQ_MODE_ID.LEASE_GOVT]: WORKFLOW_CODES.LAND_SCHEDULE_DP,
  [ACQ_MODE_ID.FOREST_DIVERSION]: WORKFLOW_CODES.LAND_SCHEDULE_DP,
  [ACQ_MODE_ID.DIRECT_PURCHASE]: WORKFLOW_CODES.LAND_SCHEDULE_DP,
}

/** Mode-name alias (sanitized) → canonical workflow machine. */
const WORKFLOW_MACHINE_BY_ALIAS: Record<string, WorkflowCode> = {
  CBA: WORKFLOW_CODES.LAND_SCHEDULE_CBA,
  CBA_ACT: WORKFLOW_CODES.LAND_SCHEDULE_CBA,
  RFCTLARR: WORKFLOW_CODES.LAND_SCHEDULE_RFCTLARR,
  DP: WORKFLOW_CODES.LAND_SCHEDULE_DP,
  DIRECT_PURCHASE: WORKFLOW_CODES.LAND_SCHEDULE_DP,
  GOVT_TRANSFER: WORKFLOW_CODES.LAND_SCHEDULE_DP,
  LEASE_GOVT: WORKFLOW_CODES.LAND_SCHEDULE_DP,
  FOREST_DIVERSION: WORKFLOW_CODES.LAND_SCHEDULE_DP,
}

const LAND_SCHEDULE_MACHINE_CODES: readonly string[] = [
  WORKFLOW_CODES.LAND_SCHEDULE_CBA,
  WORKFLOW_CODES.LAND_SCHEDULE_DP,
  WORKFLOW_CODES.LAND_SCHEDULE_RFCTLARR,
]

/**
 * Resolves the canonical workflow_code for a module + acquisition mode.
 *
 * SINGLE source of truth for mode → machine resolution. For LAND_SCHEDULE
 * this maps numeric acq_mode_id (or mode-name alias) to one of the three
 * seeded machines in WORKFLOW_CODES; unknown modes FAIL LOUD — a silent
 * fallback would return a workflow_code with no seeded states, breaking
 * steppers, terminal detection, and freeze gating downstream.
 *
 * Other modules pass through unchanged (workflow_code === module code).
 */
export function resolveWorkflowCode(moduleCode: string, acqModeIdOrCode?: string | number | bigint): string {
  const canonicalModule = normalizeModuleCode(moduleCode)
  if (acqModeIdOrCode == null || acqModeIdOrCode === '') return canonicalModule

  const sanitized = String(acqModeIdOrCode).toUpperCase().trim().replace(/[^A-Z0-9]/g, '_')

  if (canonicalModule === 'COMPENSATION_PAYROLL') {
    if (
      sanitized === String(ACQ_MODE_ID.DIRECT_PURCHASE) ||
      sanitized === 'DP' ||
      sanitized === 'DIRECT_PURCHASE' ||
      sanitized === 'COMPENSATION_PAYROLL_DP'
    ) {
      return WORKFLOW_CODES.COMPENSATION_PAYROLL_DP
    }
    return WORKFLOW_CODES.COMPENSATION_PAYROLL
  }

  if (canonicalModule !== 'LAND_SCHEDULE') {
    return `${canonicalModule}_${sanitized}`
  }

  // Numeric mode id (also accepts numeric strings like '6')
  if (/^\d+$/.test(sanitized)) {
    const machine = WORKFLOW_MACHINE_BY_MODE[Number(sanitized)]
    if (machine) return machine
    throw new Error(
      `WORKFLOW_CODE_UNRESOLVED: LAND_SCHEDULE has no state machine for acq_mode_id=${sanitized}. ` +
      `Seeded machines: ${LAND_SCHEDULE_MACHINE_CODES.join(', ')}. ` +
      `Extend WORKFLOW_MACHINE_BY_MODE in module-codes.config.ts when a machine is seeded.`
    )
  }

  // Mode-name alias; also accept a fully-qualified machine code
  const alias = sanitized.replace(/^LAND_SCHEDULE_/, '')
  const byAlias = WORKFLOW_MACHINE_BY_ALIAS[alias]
  if (byAlias) return byAlias
  if ((LAND_SCHEDULE_MACHINE_CODES as readonly string[]).includes(sanitized)) return sanitized

  throw new Error(
    `WORKFLOW_CODE_UNRESOLVED: '${acqModeIdOrCode}' is not a LAND_SCHEDULE acquisition mode. ` +
    `Accepted: numeric acq_mode_id (1–6) or mode alias (${Object.keys(WORKFLOW_MACHINE_BY_ALIAS).join(', ')}).`
  )
}

export { WORKFLOW_STATES, isKnownWorkflowState } from '@/core/workflow/config/workflow-states.config'

/**
 * Phase 2 Mutability Purge (DEC-4 / M73).
 * Do NOT use for production mutation gating or authorization checks.
 * Mutation gating MUST use the canonical 2-line authority:
 *   const state = await resolveCurrentState(proposal);
 *   const isEditable = await workflowStateService.allowsEdit(wfCode, state);
 * Or synchronously in UI:
 *   workflowStateService.allowsEditSync(state)
 *
 * Retained strictly as a backward-compatible synchronous fallback for legacy tests or offline UI components.
 * Delegates to `isDraftingStage()` from `src/core/config/workflow-stages`.
 *
 * @deprecated Use `isDraftingStage()` from `src/core/config/workflow-stages` directly.
 */
export const DRAFTING_PHASES: ReadonlySet<string> = DRAFTING_STATES as unknown as ReadonlySet<string>;

/**
 * Phase 2 Mutability Purge (DEC-4 / M73).
 * Use `workflowStateService.allowsEdit(workflowCode, state)` or `workflowStateService.allowsEditSync(state)`.
 *
 * Returns true if the given workflow state, phase, or overall status corresponds
 * to an editable drafting or preparation phase.
 *
 * @deprecated Use `isDraftingStage()` from `src/core/config/workflow-stages` directly.
 */
export function isDraftingState(stateOrPhase?: string | null): boolean {
  return isDraftingStage(stateOrPhase);
}


