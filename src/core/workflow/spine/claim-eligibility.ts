/**
 * src/core/workflow/spine/claim-eligibility.ts
 *
 * Canonical, zero-hardcoding claim eligibility evaluator shared by
 * WorkflowSpineEngine.claim() and WorkflowHeaderService.getHeaderSummary().
 *
 * Enforces:
 * - Wildcard privilege bypass via isPrivileged()
 * - Terminal state rejection (isTerminal / isFinal)
 * - Exact desk assignedRole matching via RoleHierarchyResolver
 * - Same-tier delegation ONLY when an outgoing non-system forward/action edge
 *   explicitly grants that state's tier permission (never cross-tier via TIER_CLOSURE)
 * - CITIZEN-assigned desk isolation
 * - Generic plugin organizational scope enforcement via resolveEntityScope + ScopeEnforcement
 */

import type { FlowDefinition, WorkflowModulePlugin } from './types'
import type { EffectiveScope } from '@/core/authorization/services/UserScopeService'
import { isPrivileged } from '@/core/authorization/privilege'
import { RoleHierarchyResolver } from '@/core/authorization/services/RoleHierarchyResolver'
import { ScopeEnforcement } from '@/core/authorization/services/ScopeEnforcement'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from '@/core/config/rbac.config'
import {
  LEVEL_TO_TIER_PERM,
  TIER_HIERARCHY_RANK,
  normalizeRoleKey,
  resolveTierLevelForRole,
  type RoutingLevel,
} from '@/core/config/workflow-mapping.config'
import { isForwardTransition } from '@/shared/utils/workflow-action.utils'

function resolveHighestTierFromPermissions(
  permissions?: readonly string[] | null
): RoutingLevel | null {
  const perms = permissions ?? []
  if (perms.includes(TIER_PERMISSION_CODES.HQ_OFFICE)) return 'HQ'
  if (perms.includes(TIER_PERMISSION_CODES.AREA_OFFICE)) return 'AREA'
  if (perms.includes(TIER_PERMISSION_CODES.UNIT_OFFICE)) return 'UNIT'
  return null
}

function resolveHighestTierFromRoles(
  roles?: readonly string[] | null
): RoutingLevel | null {
  let highest: RoutingLevel | null = null
  let highestRank = 0
  for (const role of roles ?? []) {
    const level = resolveTierLevelForRole(role)
    if (level) {
      const rank = TIER_HIERARCHY_RANK[level]
      if (rank > highestRank) {
        highestRank = rank
        highest = level
      }
    }
  }
  return highest
}

function resolveActorExactTier(
  actorRoles?: readonly string[] | null,
  actorPermissions?: readonly string[] | null
): RoutingLevel | null {
  const permTier = resolveHighestTierFromPermissions(actorPermissions)
  const roleTier = resolveHighestTierFromRoles(actorRoles)
  if (permTier && roleTier && permTier !== roleTier) {
    return null
  }
  return permTier ?? roleTier
}

/**
 * Evaluates whether an actor holding `actorRoles` and `actorPermissions`
 * is eligible to claim a workflow process currently in `state` of `flow`.
 */
export function canActorClaimState(
  flow: FlowDefinition | undefined,
  state: string,
  actorRoles: readonly string[] = [],
  actorPermissions: readonly string[] = []
): boolean {
  if (isPrivileged({ roles: [...actorRoles], permissions: [...actorPermissions] })) {
    return true
  }

  if (!flow) {
    return false
  }

  const stateDef = flow.states?.[state]
  if (!stateDef || stateDef.isTerminal || stateDef.isFinal) {
    return false
  }

  const assignedRole = stateDef.assignedRole?.trim()
  if (!assignedRole) {
    return true
  }

  // CITIZEN-assigned stages require explicit CITIZEN role unless privileged
  if (normalizeRoleKey(assignedRole) === ROLE_NAMES.CITIZEN) {
    return RoleHierarchyResolver.satisfiesAnyRole(
      actorRoles,
      [ROLE_NAMES.CITIZEN],
      [...actorPermissions]
    )
  }

  // 1. Direct match against the state's assigned desk role
  if (
    RoleHierarchyResolver.satisfiesAnyRole(
      actorRoles,
      [assignedRole],
      [...actorPermissions]
    )
  ) {
    return true
  }

  // 2. Same-tier delegation if an outgoing non-system forward/action edge explicitly lists the state's tier permission
  const stateTierLevel = resolveTierLevelForRole(assignedRole)
  if (!stateTierLevel) {
    return false
  }

  const actorExactTier = resolveActorExactTier(actorRoles, actorPermissions)
  if (actorExactTier !== stateTierLevel) {
    return false
  }

  const stateTierPerm = LEVEL_TO_TIER_PERM[stateTierLevel]
  const tierTokens = new Set([
    stateTierPerm.toLowerCase(),
    stateTierLevel.toLowerCase(),
    `${stateTierLevel.toLowerCase()}_office`,
    `${stateTierLevel.toLowerCase()}office`,
  ])

  const outgoingForwardEdges = (flow.transitions ?? []).filter(
    (edge) => edge.from === state && isForwardTransition(edge)
  )

  return outgoingForwardEdges.some((edge) => {
    const reqRoles = edge.requiredRoles ?? []
    const reqPerms = edge.requiredPermissions ?? []
    const edgeAllowsSameTier =
      reqRoles.some((r) => tierTokens.has(r.trim().toLowerCase().replace(/[\s-]+/g, '_'))) ||
      reqPerms.some((p) => p === stateTierPerm)

    if (!edgeAllowsSameTier) {
      return false
    }

    return (
      RoleHierarchyResolver.matches(actorRoles[0] ?? null, stateTierPerm, [...actorPermissions]) ||
      actorRoles.some((r) =>
        RoleHierarchyResolver.matches(r, stateTierPerm, [...actorPermissions])
      )
    )
  })
}

export interface ClaimEligibilityParams {
  flow?: FlowDefinition
  state: string
  entityId: string
  actorRoles?: string[]
  actorPermissions?: string[]
  actorScope?: EffectiveScope | null
  plugin?: WorkflowModulePlugin
  tx?: any
}

export interface ClaimEligibilityResult {
  allowed: boolean
  reason?: 'TERMINAL_STATE' | 'UNAUTHORIZED_ROLE' | 'UNAUTHORIZED_SCOPE'
}

/**
 * Full claim eligibility check combining terminal-state guard, role/tier desk eligibility,
 * and plugin-driven organizational scope enforcement.
 */
export async function canActorClaimProcess(
  params: ClaimEligibilityParams
): Promise<ClaimEligibilityResult> {
  const {
    flow,
    state,
    entityId,
    actorRoles = [],
    actorPermissions = [],
    actorScope,
    plugin,
    tx,
  } = params

  const stateDef = flow?.states?.[state]
  if (stateDef?.isTerminal || stateDef?.isFinal) {
    return { allowed: false, reason: 'TERMINAL_STATE' }
  }

  const privileged = isPrivileged({ roles: actorRoles, permissions: actorPermissions })
  if (privileged) {
    return { allowed: true }
  }

  if (!canActorClaimState(flow, state, actorRoles, actorPermissions)) {
    return { allowed: false, reason: 'UNAUTHORIZED_ROLE' }
  }

  if (actorScope !== undefined && typeof plugin?.resolveEntityScope === 'function') {
    const entityScope = await plugin.resolveEntityScope(entityId, tx)
    if (
      entityScope &&
      (actorScope === null ||
        actorScope.level === 'DENY' ||
        entityScope.area_cd ||
        entityScope.mine_cd ||
        (entityScope.cross_colliery_cds?.length ?? 0) > 0)
    ) {
      const scopeRecord: Record<string, unknown> = {
        area_cd: entityScope.area_cd ?? null,
        mine_cd: entityScope.mine_cd ?? null,
        cross_colliery_cds: entityScope.cross_colliery_cds ?? [],
      }
      if (!ScopeEnforcement.assertEntityInScope(actorScope, scopeRecord)) {
        return { allowed: false, reason: 'UNAUTHORIZED_SCOPE' }
      }
    }
  }

  return { allowed: true }
}
