/**
 * src/core/workflow/config/routing-scope.config.ts
 *
 * Module-wise workflow routing scope configuration (UPPERCASE tier naming).
 *
 * Drives the "Designated Desk Recipient" dropdown user list in
 * UnifiedRoutingActionDialog without any hardcoded tier if/else in
 * TransitionRouter.ts.
 *
 * Rules:
 *   targetTiers: which organisational tiers appear as desks
 *   scopeBy:     how to scope each target tier:
 *                'MINE'  = filter user_org_scopes by mine_cd (unit-level, same mine)
 *                'AREA'  = filter user_org_scopes by area_cd (area-level)
 *                'NONE'  = no org scope filter (HQ / enterprise-wide)
 *   previousUserOnly: for RETURN, show only the last actor who forwarded into
 *                     this state
 *   includePurchasingSide / includeAdjacentSide: for cross-colliery MULTI_TARGET
 *
 * Add a new module here to make it work automatically — no router edits needed.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'

export type TargetTier = 'UNIT' | 'AREA' | 'HQ'
export type ScopeBy = 'MINE' | 'AREA' | 'NONE'

export interface RoutingScopeRule {
  /** Action type: FORWARD | RETURN | REVIEW | MULTI_TARGET */
  action: string
  /** Actor's organisational tier (UPPERCASE) */
  actorTier: 'UNIT' | 'AREA' | 'HQ' | '*'
  /** Target tiers to display in dropdown */
  targetTiers: TargetTier[]
  /** How to scope each target tier, keyed by tier */
  scopeBy: Partial<Record<TargetTier, ScopeBy>>
  /** Cross-colliery: include purchasing (own) side desks */
  includePurchasingSide?: boolean
  /** Cross-colliery: include adjacent side desks */
  includeAdjacentSide?: boolean
  /** For RETURN: if true, show only the last actor who forwarded into this state */
  previousUserOnly?: boolean
}

/**
 * Per-module routing configs.
 * Keys: `MODULE_CODE:ACTION:ACTOR_TIER` (all UPPERCASE).
 */
export const MODULE_ROUTING_SCOPE: Record<string, RoutingScopeRule> = {
  // ═════════════════════════════════════════════════════════════════════
  // M2 — LAND ACQUISITION (CBA / RFCTLARR / DP)
  // ═════════════════════════════════════════════════════════════════════
  [`${MODULE_CODES.LAND_SCHEDULE_CBA}:FORWARD:UNIT`]: {
    action: 'FORWARD',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_CBA}:FORWARD:AREA`]: {
    action: 'FORWARD',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_CBA}:FORWARD:HQ`]: {
    action: 'FORWARD',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_CBA}:REVIEW:UNIT`]: {
    action: 'REVIEW',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_CBA}:REVIEW:AREA`]: {
    action: 'REVIEW',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_CBA}:REVIEW:HQ`]: {
    action: 'REVIEW',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_CBA}:RETURN:*`]: {
    action: 'RETURN',
    actorTier: '*',
    targetTiers: [],
    scopeBy: {},
    previousUserOnly: true,
  },
  [`${MODULE_CODES.LAND_SCHEDULE_CBA}:MULTI_TARGET:*`]: {
    action: 'MULTI_TARGET',
    actorTier: '*',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
    includePurchasingSide: true,
    includeAdjacentSide: true,
  },

  [`${MODULE_CODES.LAND_SCHEDULE_RFCTLARR}:FORWARD:UNIT`]: {
    action: 'FORWARD',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_RFCTLARR}:FORWARD:AREA`]: {
    action: 'FORWARD',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_RFCTLARR}:FORWARD:HQ`]: {
    action: 'FORWARD',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_RFCTLARR}:REVIEW:UNIT`]: {
    action: 'REVIEW',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_RFCTLARR}:REVIEW:AREA`]: {
    action: 'REVIEW',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_RFCTLARR}:REVIEW:HQ`]: {
    action: 'REVIEW',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_RFCTLARR}:RETURN:*`]: {
    action: 'RETURN',
    actorTier: '*',
    targetTiers: [],
    scopeBy: {},
    previousUserOnly: true,
  },
  [`${MODULE_CODES.LAND_SCHEDULE_RFCTLARR}:MULTI_TARGET:*`]: {
    action: 'MULTI_TARGET',
    actorTier: '*',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
    includePurchasingSide: true,
    includeAdjacentSide: true,
  },

  [`${MODULE_CODES.LAND_SCHEDULE_DP}:FORWARD:UNIT`]: {
    action: 'FORWARD',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_DP}:FORWARD:AREA`]: {
    action: 'FORWARD',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_DP}:FORWARD:HQ`]: {
    action: 'FORWARD',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_DP}:REVIEW:UNIT`]: {
    action: 'REVIEW',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_DP}:REVIEW:AREA`]: {
    action: 'REVIEW',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_DP}:REVIEW:HQ`]: {
    action: 'REVIEW',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.LAND_SCHEDULE_DP}:RETURN:*`]: {
    action: 'RETURN',
    actorTier: '*',
    targetTiers: [],
    scopeBy: {},
    previousUserOnly: true,
  },
  [`${MODULE_CODES.LAND_SCHEDULE_DP}:MULTI_TARGET:*`]: {
    action: 'MULTI_TARGET',
    actorTier: '*',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
    includePurchasingSide: true,
    includeAdjacentSide: true,
  },

  // ═════════════════════════════════════════════════════════════════════
  // M3 — CITIZEN CLAIMS (FORM-I)
  // ═════════════════════════════════════════════════════════════════════
  [`${MODULE_CODES.FORM_I_CLAIM}:FORWARD:UNIT`]: {
    action: 'FORWARD',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.FORM_I_CLAIM}:FORWARD:AREA`]: {
    action: 'FORWARD',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.FORM_I_CLAIM}:FORWARD:HQ`]: {
    action: 'FORWARD',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.FORM_I_CLAIM}:REVIEW:UNIT`]: {
    action: 'REVIEW',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.FORM_I_CLAIM}:REVIEW:AREA`]: {
    action: 'REVIEW',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.FORM_I_CLAIM}:REVIEW:HQ`]: {
    action: 'REVIEW',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.FORM_I_CLAIM}:RETURN:*`]: {
    action: 'RETURN',
    actorTier: '*',
    targetTiers: [],
    scopeBy: {},
    previousUserOnly: true,
  },

  // ═════════════════════════════════════════════════════════════════════
  // M4 — COMPENSATION PAYROLL
  // ═════════════════════════════════════════════════════════════════════
  [`${MODULE_CODES.COMPENSATION_PAYROLL}:FORWARD:UNIT`]: {
    action: 'FORWARD',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.COMPENSATION_PAYROLL}:FORWARD:AREA`]: {
    action: 'FORWARD',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.COMPENSATION_PAYROLL}:FORWARD:HQ`]: {
    action: 'FORWARD',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.COMPENSATION_PAYROLL}:REVIEW:UNIT`]: {
    action: 'REVIEW',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.COMPENSATION_PAYROLL}:REVIEW:AREA`]: {
    action: 'REVIEW',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.COMPENSATION_PAYROLL}:REVIEW:HQ`]: {
    action: 'REVIEW',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.COMPENSATION_PAYROLL}:RETURN:*`]: {
    action: 'RETURN',
    actorTier: '*',
    targetTiers: [],
    scopeBy: {},
    previousUserOnly: true,
  },

  // ═════════════════════════════════════════════════════════════════════
  // M6 — EMPLOYMENT APPLICATION
  // ═════════════════════════════════════════════════════════════════════
  [`${MODULE_CODES.EMPLOYMENT_APP}:FORWARD:UNIT`]: {
    action: 'FORWARD',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.EMPLOYMENT_APP}:FORWARD:AREA`]: {
    action: 'FORWARD',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.EMPLOYMENT_APP}:FORWARD:HQ`]: {
    action: 'FORWARD',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.EMPLOYMENT_APP}:REVIEW:UNIT`]: {
    action: 'REVIEW',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.EMPLOYMENT_APP}:REVIEW:AREA`]: {
    action: 'REVIEW',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.EMPLOYMENT_APP}:REVIEW:HQ`]: {
    action: 'REVIEW',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.EMPLOYMENT_APP}:RETURN:*`]: {
    action: 'RETURN',
    actorTier: '*',
    targetTiers: [],
    scopeBy: {},
    previousUserOnly: true,
  },

  // ═════════════════════════════════════════════════════════════════════
  // M7 — PAF CENSUS
  // ═════════════════════════════════════════════════════════════════════
  [`${MODULE_CODES.PAF_CENSUS}:FORWARD:UNIT`]: {
    action: 'FORWARD',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.PAF_CENSUS}:FORWARD:AREA`]: {
    action: 'FORWARD',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.PAF_CENSUS}:FORWARD:HQ`]: {
    action: 'FORWARD',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.PAF_CENSUS}:REVIEW:UNIT`]: {
    action: 'REVIEW',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.PAF_CENSUS}:REVIEW:AREA`]: {
    action: 'REVIEW',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.PAF_CENSUS}:REVIEW:HQ`]: {
    action: 'REVIEW',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.PAF_CENSUS}:RETURN:*`]: {
    action: 'RETURN',
    actorTier: '*',
    targetTiers: [],
    scopeBy: {},
    previousUserOnly: true,
  },

  // ═════════════════════════════════════════════════════════════════════
  // M8 — DISBURSEMENT
  // ═════════════════════════════════════════════════════════════════════
  [`${MODULE_CODES.DISBURSEMENT}:FORWARD:UNIT`]: {
    action: 'FORWARD',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.DISBURSEMENT}:FORWARD:AREA`]: {
    action: 'FORWARD',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.DISBURSEMENT}:FORWARD:HQ`]: {
    action: 'FORWARD',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.DISBURSEMENT}:REVIEW:UNIT`]: {
    action: 'REVIEW',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.DISBURSEMENT}:REVIEW:AREA`]: {
    action: 'REVIEW',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.DISBURSEMENT}:REVIEW:HQ`]: {
    action: 'REVIEW',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.DISBURSEMENT}:RETURN:*`]: {
    action: 'RETURN',
    actorTier: '*',
    targetTiers: [],
    scopeBy: {},
    previousUserOnly: true,
  },

  // ═════════════════════════════════════════════════════════════════════
  // M10 — RNR PAYROLL / ALLOTMENT / COLONY
  // ═════════════════════════════════════════════════════════════════════
  [`${MODULE_CODES.RNR_PAYROLL}:FORWARD:UNIT`]: {
    action: 'FORWARD',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.RNR_PAYROLL}:FORWARD:AREA`]: {
    action: 'FORWARD',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.RNR_PAYROLL}:FORWARD:HQ`]: {
    action: 'FORWARD',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.RNR_PAYROLL}:REVIEW:UNIT`]: {
    action: 'REVIEW',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.RNR_PAYROLL}:REVIEW:AREA`]: {
    action: 'REVIEW',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  [`${MODULE_CODES.RNR_PAYROLL}:REVIEW:HQ`]: {
    action: 'REVIEW',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  [`${MODULE_CODES.RNR_PAYROLL}:RETURN:*`]: {
    action: 'RETURN',
    actorTier: '*',
    targetTiers: [],
    scopeBy: {},
    previousUserOnly: true,
  },
}

/**
 * Fallback config for any module not explicitly listed above.
 */
export const DEFAULT_MODULE_CONFIG: RoutingScopeRule[] = [
  {
    action: 'FORWARD',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  {
    action: 'FORWARD',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  {
    action: 'FORWARD',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  {
    action: 'REVIEW',
    actorTier: 'UNIT',
    targetTiers: ['UNIT', 'AREA'],
    scopeBy: { UNIT: 'MINE', AREA: 'AREA' },
  },
  {
    action: 'REVIEW',
    actorTier: 'AREA',
    targetTiers: ['AREA', 'HQ'],
    scopeBy: { AREA: 'AREA', HQ: 'NONE' },
  },
  {
    action: 'REVIEW',
    actorTier: 'HQ',
    targetTiers: ['HQ', 'AREA'],
    scopeBy: { HQ: 'NONE', AREA: 'AREA' },
  },
  {
    action: 'RETURN',
    actorTier: '*',
    targetTiers: [],
    scopeBy: {},
    previousUserOnly: true,
  },
]

/**
 * Lookup helper: returns the matching rule(s) for a module + action + actor tier.
 * Falls back to DEFAULT_MODULE_CONFIG when no exact/wildcard rule exists.
 */
export function getRoutingScopeRules(
  moduleCode: string,
  action: string,
  actorTier: 'UNIT' | 'AREA' | 'HQ'
): RoutingScopeRule[] {
  const key = `${moduleCode}:${action}:${actorTier}`
  const exact = MODULE_ROUTING_SCOPE[key]
  if (exact) return [exact]

  // Wildcard actor tier match
  const wildcardKey = `${moduleCode}:${action}:*`
  const wildcard = MODULE_ROUTING_SCOPE[wildcardKey]
  if (wildcard) return [wildcard]

  // Fallback to default config filtered by action + actor tier
  return DEFAULT_MODULE_CONFIG.filter(
    (r) => r.action === action && (r.actorTier === actorTier || r.actorTier === '*')
  )
}
