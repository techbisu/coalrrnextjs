/**
 * src/core/config/workflow-mapping.config.ts
 *
 * Single typed source of truth for workflow routing tiers, operational roles,
 * routing patterns, acquisition mode mappings, and document phase relations.
 *
 * Adheres to:
 * - Clean Architecture (DEC-2)
 * - Code-Defined Workflow Spine (DEC-40)
 * - Multi-Tier Scoping & Scope Isolation (BR-23, DEC-41)
 * - Universal Naming (DEC-6)
 */

import { ROLE_NAMES, TIER_PERMISSION_CODES } from './rbac.config'

export const ROUTING_TIERS = {
  UNIT: TIER_PERMISSION_CODES.UNIT_OFFICE,
  AREA: TIER_PERMISSION_CODES.AREA_OFFICE,
  HQ: TIER_PERMISSION_CODES.HQ_OFFICE,
} as const

export type RoutingTier = (typeof ROUTING_TIERS)[keyof typeof ROUTING_TIERS]
export type RoutingLevel = 'UNIT' | 'AREA' | 'HQ'

export const TIER_PERM_TO_LEVEL: Record<RoutingTier, RoutingLevel> = {
  [ROUTING_TIERS.UNIT]: 'UNIT',
  [ROUTING_TIERS.AREA]: 'AREA',
  [ROUTING_TIERS.HQ]: 'HQ',
}

export const LEVEL_TO_TIER_PERM: Record<RoutingLevel, RoutingTier> = {
  UNIT: ROUTING_TIERS.UNIT,
  AREA: ROUTING_TIERS.AREA,
  HQ: ROUTING_TIERS.HQ,
}

export const TIER_HIERARCHY_RANK: Record<RoutingLevel, number> = {
  UNIT: 1,
  AREA: 2,
  HQ: 3,
}

export interface OperationalRoleDefinition {
  canonicalRole: string
  tier: RoutingTier
  level: RoutingLevel
  aliases?: readonly string[]
}

export const CANONICAL_OPERATIONAL_ROLES: readonly OperationalRoleDefinition[] = [
  // UNIT Tier
  {
    canonicalRole: ROLE_NAMES.UNIT_SURVEYOR,
    tier: ROUTING_TIERS.UNIT,
    level: 'UNIT',
    aliases: [
      ROLE_NAMES.UNIT_SURVEYOR,
      'Surveyor',
      'Unit Surveyor',
      'Colliery Surveyor',
      'UnitSurveyor',
      'CollierySurveyor',
      'Adjacent Colliery Surveyor',
      'AdjacentCollierySurveyor',
      'Adjacent Surveyor',
      'AdjacentSurveyor',
      'Unit Officer',
      'UnitOfficer',
    ],
  },
  {
    canonicalRole: ROLE_NAMES.COLLIERY_MANAGER,
    tier: ROUTING_TIERS.UNIT,
    level: 'UNIT',
    aliases: [ROLE_NAMES.COLLIERY_MANAGER, 'Colliery Manager', 'CollieryManager', 'Mine Manager', 'MineManager'],
  },
  {
    canonicalRole: ROLE_NAMES.PROJECT_AGENT,
    tier: ROUTING_TIERS.UNIT,
    level: 'UNIT',
    aliases: [ROLE_NAMES.PROJECT_AGENT, 'Project Agent', 'ProjectAgent', 'Project Officer', 'ProjectOfficer'],
  },
  {
    canonicalRole: ROLE_NAMES.LAND_CLERK,
    tier: ROUTING_TIERS.UNIT,
    level: 'UNIT',
    aliases: [ROLE_NAMES.LAND_CLERK, 'Land Clerk', 'LandClerk', 'Clerk', 'Unit Clerk', 'Revenue Inspector'],
  },
  {
    canonicalRole: ROLE_NAMES.UNIT_DEO,
    tier: ROUTING_TIERS.UNIT,
    level: 'UNIT',
    aliases: [ROLE_NAMES.UNIT_DEO, 'Unit DEO', 'Deo', 'DEO'],
  },

  // AREA Tier
  {
    canonicalRole: ROLE_NAMES.AREA_LAND_OFFICER,
    tier: ROUTING_TIERS.AREA,
    level: 'AREA',
    aliases: [
      ROLE_NAMES.AREA_LAND_OFFICER,
      'Area Land Officer',
      'AreaLandOfficer',
      'Area Officer',
      'AreaOfficer',
      'Area Revenue Officer',
      'AreaRevenueOfficer',
      'ARO',
    ],
  },
  {
    canonicalRole: ROLE_NAMES.AREA_LAND_CELL_MEMBER,
    tier: ROUTING_TIERS.AREA,
    level: 'AREA',
    aliases: [ROLE_NAMES.AREA_LAND_CELL_MEMBER, 'Area Land Cell Member', 'AreaLandCellMember'],
  },
  {
    canonicalRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
    tier: ROUTING_TIERS.AREA,
    level: 'AREA',
    aliases: [
      ROLE_NAMES.AREA_GENERAL_MANAGER,
      'Area General Manager',
      'AreaGeneralManager',
      'Area GM',
      'AreaGM',
      'Adjacent Area General Manager',
      'AdjacentAreaGeneralManager',
      'Adjacent Area GM',
      'AdjacentAreaGM',
      'General Manager',
      'GeneralManager',
      'GM',
    ],
  },
  {
    canonicalRole: ROLE_NAMES.AREA_FINANCE_MANAGER,
    tier: ROUTING_TIERS.AREA,
    level: 'AREA',
    aliases: [ROLE_NAMES.AREA_FINANCE_MANAGER, 'Area Finance Manager', 'AreaFinanceManager', 'Area FM', 'AreaFM'],
  },

  // HQ L&RE Tier
  {
    canonicalRole: ROLE_NAMES.LAND_OFFICER_LRE,
    tier: ROUTING_TIERS.HQ,
    level: 'HQ',
    aliases: [
      ROLE_NAMES.LAND_OFFICER_LRE,
      'Land Officer LRE',
      'LandOfficerLRE',
      'Land Officer (L&RE)',
      'HQ Land Officer',
      'HQLandOfficer',
    ],
  },
  {
    canonicalRole: ROLE_NAMES.GM_LRE,
    tier: ROUTING_TIERS.HQ,
    level: 'HQ',
    aliases: [
      ROLE_NAMES.GM_LRE,
      'GM LRE',
      'GMLre',
      'GM Lre',
      'General Manager (L&RE)',
    ],
  },

  // System Admin
  {
    canonicalRole: ROLE_NAMES.SUPER_ADMINISTRATOR,
    tier: ROUTING_TIERS.HQ,
    level: 'HQ',
    aliases: [ROLE_NAMES.SUPER_ADMINISTRATOR, 'Super Administrator', 'SuperAdministrator', 'Admin', 'System'],
  },
] as const

export function normalizeRoleKey(role: string): string {
  return role
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toUpperCase()
    .replace(/[\s\-]+/g, '_')
}

const ROLE_LOOKUP_MAP = new Map<string, OperationalRoleDefinition>()

for (const def of CANONICAL_OPERATIONAL_ROLES) {
  ROLE_LOOKUP_MAP.set(normalizeRoleKey(def.canonicalRole), def)
  if (def.aliases) {
    for (const alias of def.aliases) {
      ROLE_LOOKUP_MAP.set(normalizeRoleKey(alias), def)
    }
  }
}

export const OPERATIONAL_ROLES = CANONICAL_OPERATIONAL_ROLES.reduce(
  (acc, def) => {
    acc[def.canonicalRole] = def
    return acc
  },
  {} as Record<string, OperationalRoleDefinition>
)

export const ROUTING_PATTERNS = {
  UNIT_PEER: 'UNIT_PEER',
  UNIT_TO_AREA: 'UNIT_TO_AREA',
  AREA_PEER: 'AREA_PEER',
  AREA_TO_HQ: 'AREA_TO_HQ',
  CROSS_COLLIERY: 'CROSS_COLLIERY',
  RETURN: 'RETURN',
} as const

export type RoutingPattern = (typeof ROUTING_PATTERNS)[keyof typeof ROUTING_PATTERNS]

export const WORKFLOW_CODE_TO_MODE = {
  LAND_SCHEDULE_CBA: 'cba',
  LAND_SCHEDULE_DP: 'dp',
  LAND_SCHEDULE_RFCTLARR: 'rfctlarr',
  COMPENSATION_PAYROLL: 'comp_payroll',
  RNR_PAYROLL: 'rnr_payroll',
  POSSESSION: 'poss',
  EMPLOYMENT_APP: 'employment',
} as const

export type AcquisitionModeCode =
  | 'cba'
  | 'dp'
  | 'rfctlarr'
  | 'comp_payroll'
  | 'rnr_payroll'
  | 'poss'
  | 'employment'

export const ACQ_MODE_ID_TO_MODE: Record<number | string, AcquisitionModeCode> = {
  1: 'cba',
  2: 'rfctlarr',
  6: 'dp',
}

export const MULTI_TARGET_STATES = ['CROSS_COLLIERY_VERIFICATION'] as const

export const CANONICAL_MODE_PREFIXES = [
  'comp_payroll_',
  'rnr_payroll_',
  'cba_',
  'dp_',
  'rfctlarr_',
  'poss_',
  'emp_',
] as const

export const WORKFLOW_STATE_TO_DOC_PHASE: Record<string, Record<string, string>> = {
  employment: {
    POOLING: 'emp_pooling',
    THRESHOLD_MET: 'emp_threshold',
    FORM_V_SUBMITTED: 'emp_form_v',
    UNIT_VERIFICATION: 'emp_unit_verification',
    AREA_VERIFICATION: 'emp_area_verification',
    HQ_SCREENING: 'emp_hq_screening',
    WEBSITE_PUBLICATION: 'emp_publication',
    APPOINTED: 'emp_appointed',
    REJECTED: 'emp_rejected',
  },
  cba: {
    DRAFTING: 'cba_preparation',
    UNIT_SUBMITTED: 'cba_unit_verification',
    AREA_VETTING: 'cba_area_verification',
    CROSS_COLLIERY_VERIFICATION: 'cba_cross_colliery',
    HQ_VETTING: 'cba_hq_vetting',
    ADMINISTRATIVE_APPROVAL: 'cba_admin_approval',
    SEC7_PREPARATION: 'cba_sec7_preparation',
  },
  dp: {
    DRAFTING: 'dp_preparation',
    UNIT_SUBMITTED: 'dp_unit_verification',
    AREA_VETTING: 'dp_area_verification',
    CROSS_COLLIERY_VERIFICATION: 'dp_cross_colliery',
    HQ_VETTING: 'dp_hq_vetting',
    CMD_SANCTION_PENDING: 'dp_cmd_sanction',
    BOARD_ESCALATION: 'dp_board_escalation',
  },
  rfctlarr: {
    DRAFTING: 'rfctlarr_preparation',
    UNIT_SUBMITTED: 'rfctlarr_unit_verification',
    AREA_VETTING: 'rfctlarr_area_verification',
    CROSS_COLLIERY_VERIFICATION: 'rfctlarr_cross_colliery',
    HQ_VETTING: 'rfctlarr_hq_vetting',
    CMD_SANCTION_PENDING: 'rfctlarr_cmd_sanction',
  },
  comp_payroll: {
    DRAFTING: 'comp_payroll_drafting',
    UNDER_REVIEW: 'comp_payroll_review',
    APPROVED: 'comp_payroll_approved',
  },
  rnr_payroll: {
    DRAFTING: 'rnr_payroll_drafting',
    UNDER_REVIEW: 'rnr_payroll_review',
    APPROVED: 'rnr_payroll_approved',
  },
  poss: {
    DRAFTING: 'poss_drafting',
    POSSESSION_TAKEN: 'poss_taken',
  },
}

/**
 * Resolves tier level ('unit' | 'area' | 'hq' | null) for an operational role name.
 */
export function resolveTierForRole(role: string): 'unit' | 'area' | 'hq' | null {
  if (!role) return null
  const key = normalizeRoleKey(role)
  const def = ROLE_LOOKUP_MAP.get(key)
  if (def) {
    return def.level.toLowerCase() as 'unit' | 'area' | 'hq'
  }
  if (
    key.includes('ADJACENT_COLLIERY') ||
    key.includes('ADJACENT_SURVEYOR') ||
    key.includes('COLLIERY') ||
    key.includes('UNIT') ||
    key.includes('CLERK') ||
    key.includes('SURVEYOR')
  ) {
    return 'unit'
  }
  if (key.includes('AREA')) return 'area'
  if (
    key.includes('HQ') ||
    key.includes('LRE') ||
    key === 'SUPER_ADMINISTRATOR' ||
    key === 'SYSTEM'
  ) {
    return 'hq'
  }
  return null
}

/**
 * Resolves tier level enum ('UNIT' | 'AREA' | 'HQ' | null).
 */
export function resolveTierLevelForRole(role: string): RoutingLevel | null {
  const tier = resolveTierForRole(role)
  return tier ? (tier.toUpperCase() as RoutingLevel) : null
}

/**
 * Resolves canonical tier permission string ('tier.unit_office', etc.).
 */
export function resolveTierPermissionForRole(role: string): RoutingTier | null {
  const level = resolveTierLevelForRole(role)
  return level ? LEVEL_TO_TIER_PERM[level] : null
}

/**
 * Resolves the canonical operational role key for a role (e.g. 'UNIT_SURVEYOR' for 'Unit Surveyor').
 */
export function resolveCanonicalRoleTitle(role: string): string {
  if (!role) return role
  const key = normalizeRoleKey(role)
  const def = ROLE_LOOKUP_MAP.get(key)
  return def ? def.canonicalRole : role
}

/**
 * Returns all canonical roles AND their aliases belonging to a tier.
 * Used for batched user fetching in TransitionRouter.
 */
export function getRolesForTier(tier: RoutingTier | RoutingLevel | string): string[] {
  const norm = tier.toLowerCase().replace('tier.', '').replace('_office', '')
  const level = norm.toUpperCase() as RoutingLevel
  const roles = CANONICAL_OPERATIONAL_ROLES.filter(r => r.level === level)
  const allNames: string[] = []
  for (const r of roles) {
    allNames.push(r.canonicalRole)
    if (r.aliases) {
      allNames.push(...r.aliases)
    }
  }
  return Array.from(new Set(allNames))
}

/**
 * Evaluates whether a transition stays within the same tier (peer forward/review).
 */
export function isPeerTransition(
  fromTier: string | null | undefined,
  toTier: string | null | undefined
): boolean {
  if (!fromTier || !toTier) return false
  const normFrom = fromTier.toLowerCase().replace('tier.', '').replace('_office', '')
  const normTo = toTier.toLowerCase().replace('tier.', '').replace('_office', '')
  return normFrom === normTo
}

/**
 * Evaluates whether a transition moves up in organizational tier hierarchy.
 */
export function isLevelUpTransition(
  fromTier: string | null | undefined,
  toTier: string | null | undefined
): boolean {
  if (!fromTier || !toTier) return false
  const rank: Record<string, number> = {
    unit: 1,
    unit_office: 1,
    area: 2,
    area_office: 2,
    hq: 3,
    hq_office: 3,
  }
  const normFrom = fromTier.toLowerCase().replace('tier.', '')
  const normTo = toTier.toLowerCase().replace('tier.', '')
  const fromRank = rank[normFrom] ?? 0
  const toRank = rank[normTo] ?? 0
  return toRank > fromRank && fromRank > 0
}

/**
 * Checks if a state requires MULTI_TARGET fan-out routing across adjacent mines.
 */
export function isMultiTargetState(state: string | null | undefined): boolean {
  if (!state) return false
  return (MULTI_TARGET_STATES as readonly string[]).includes(state)
}

/**
 * Resolves canonical acquisition mode from workflow code string.
 */
export function resolveModeFromWorkflowCode(code: string | null | undefined): AcquisitionModeCode | null {
  if (!code) return null
  const upper = code.trim().toUpperCase()
  if (upper in WORKFLOW_CODE_TO_MODE) {
    return WORKFLOW_CODE_TO_MODE[upper as keyof typeof WORKFLOW_CODE_TO_MODE]
  }
  if (upper.endsWith('_DP') || upper.includes('_DP') || upper === 'DP') return 'dp'
  if (upper.endsWith('_CBA') || upper.includes('_CBA') || upper === 'CBA') return 'cba'
  if (upper.endsWith('_RFCTLARR') || upper.includes('_RFCTLARR') || upper === 'RFCTLARR') return 'rfctlarr'
  if (upper.includes('COMP_PAYROLL') || upper.includes('COMPENSATION_PAYROLL')) return 'comp_payroll'
  if (upper.includes('RNR_PAYROLL')) return 'rnr_payroll'
  if (upper.includes('POSSESSION')) return 'poss'
  if (upper.includes('EMPLOYMENT')) return 'employment'
  return null
}

/**
 * Resolves canonical acquisition mode from integer/string acq_mode_id.
 */
export function resolveModeFromAcqModeId(modeId: number | string | null | undefined): AcquisitionModeCode | null {
  if (modeId === null || modeId === undefined) return null
  return ACQ_MODE_ID_TO_MODE[modeId] ?? null
}

/**
 * Extracts mode prefix from a mode-scoped phase string (e.g. 'cba_' from 'cba_preparation').
 * Returns null for canonical UPPER_SNAKE_CASE workflow states (e.g. 'UNIT_SUBMITTED', 'AREA_VETTING').
 */
export function extractModePrefix(state: string | null | undefined): string | null {
  if (!state) return null
  const normalized = state.trim().toLowerCase()
  for (const prefix of CANONICAL_MODE_PREFIXES) {
    if (normalized.startsWith(prefix)) {
      return prefix
    }
  }
  return null
}

/**
 * Resolves the document phase code for a workflow state and mode.
 */
export function resolveDocumentPhase(state: string, mode?: string | null): string {
  if (!state) return ''
  const trimmed = state.trim()
  const lower = trimmed.toLowerCase()

  // If already a phase code (e.g. 'cba_preparation')
  for (const prefix of CANONICAL_MODE_PREFIXES) {
    if (lower.startsWith(prefix)) {
      return lower
    }
  }

  const cleanMode = (mode || extractModePrefix(trimmed) || '').toLowerCase().replace(/[-_]/g, '')
  if (cleanMode && WORKFLOW_STATE_TO_DOC_PHASE[cleanMode]?.[trimmed]) {
    return WORKFLOW_STATE_TO_DOC_PHASE[cleanMode][trimmed]
  }

  if (cleanMode && lower === 'drafting') {
    return `${cleanMode}_preparation`
  }

  return trimmed
}

/**
 * Configurable Signature Sequence Policy:
 * - 'SUPERIOR_SUPREMACY': Not blocked. Higher level officer can sign anytime,
 *   and preceding lower level signatures become optional.
 * - 'STRICT_SEQUENTIAL': Blocked. Step 1 must be signed before step 2.
 */
export const SIGNATURE_SEQUENCE_POLICY = {
  mode: (process.env.SIGNATURE_SEQUENCE_MODE || 'STRICT_SEQUENTIAL') as 'SUPERIOR_SUPREMACY' | 'STRICT_SEQUENTIAL',
  allowSuperiorBypassByDefault: false,
} as const

export type SignatureSequenceMode = typeof SIGNATURE_SEQUENCE_POLICY.mode

