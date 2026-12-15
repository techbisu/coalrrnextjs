import 'server-only'
import { db } from '@/lib/db'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES, TIER_PERMISSION_CODES, WILDCARD_PERMISSION } from '@/core/config/rbac.config'
import { PAF_FAMILY_FLOW_CODE } from '@/core/workflow/flows/paf.flow'
import {
  ROUTING_TIERS,
  CANONICAL_OPERATIONAL_ROLES,
  TIER_PERM_TO_LEVEL,
  resolveTierForRole,
  resolveTierLevelForRole,
  resolveCanonicalRoleTitle,
  normalizeRoleKey,
  isPeerTransition,
  isLevelUpTransition,
  isMultiTargetState,
  ROUTING_PATTERNS,
  type RoutingTier,
} from '@/core/config/workflow-mapping.config'
import { getRoutingScopeRules } from '@/core/workflow/config/routing-scope.config'
import { getCurrentUser } from '@/lib/auth'

/**
 * TransitionRouter — Optimized, Config-Driven (UPPERCASE tier naming).
 *
 * Pure DB-derived route computation for a transition target state:
 *   desks      = assigned role of the target state (and parallel desks).
 *   scopeMode  = SAME_TIER | LEVEL_UP | MULTI_TARGET | RETURN | REVIEW
 *   assignees  = users holding the desk role within the desk's scope, joined
 *                through user_org_scopes (BR-23).
 *   suggestions= ranked assignee list (UI pre-population; display parity).
 *
 * Scope derivation (config-driven via routing-scope.config.ts):
 *   same-tier   → entity's own mine/area (from the entity row or peer forward).
 *   level-up    → desk's tier permission defines the scope: area desks scope to
 *                 the entity's area; HQ desks are unscoped.
 *   MULTI_TARGET→ cross_colliery: all mines in the entity's cross_colliery_cds —
 *                 a desk per mine scoped to adjacent mine_cd and area_cd.
 *   RETURN      → target desk of the returned-to phase, scoped from the
 *                 timeline's last forward-INTO actor when upstream, else entity scope.
 *   REVIEW      → unit (mine) + area (area) from entity scope (no state advance).
 *   VACANT desk → no users hold the role in scope: the desk ships with zero
 *                 assignees and `vacant: true` — task lands on the desk itself,
 *                 surfaced as WAITING_ON_ASSIGNEE (never strands).
 *
 * Optimizations:
 *   - Actor tier/scope from auth session (zero DB calls).
 *   - Batched user fetching (one query per scope, not per role).
 *   - Tier→role mapping cached in memory.
 *   - Route caching with short TTL.
 *   - UPPERCASE tier names everywhere (matching ScopeLevel / DEC-60).
 *
 * Fail-loud (BR-21): unresolvable machines/states/roles throw with named
 * fields; zero raw SQL ($queryRawUnsafe eliminated per DEC-2).
 */

export type RouteScopeMode = 'SAME_TIER' | 'LEVEL_UP' | 'MULTI_TARGET' | 'RETURN' | 'REVIEW'

export interface RouteDesk {
  role: string
  scope: { level: 'UNIT' | 'AREA' | 'HQ'; areaCd: string | null; mineCd: string | null }
  scopeMode: RouteScopeMode
  assignees: Array<{ userId: number; name: string; email: string | null; role?: string }>
  vacant: boolean
}

export interface ResolvedRoute {
  machineCode: string
  targetState: string
  targetGroups: string[]
  desks: RouteDesk[]
  assignees: Array<{ userId: number; name: string; email: string | null; role: string }>
  scopeMode: RouteScopeMode
  suggestions: Array<{ userId: number; name: string; role: string }>
  warnings: string[]
  isAuto: boolean
}

export interface EntityScope {
  areaCd: string | null
  mineCd: string | null
  crossCollieryCds: string[]
}

/** In-memory cache for tier → role mapping (populated on first use). */
const TIER_ROLE_CACHE = new Map<string, string[]>()

/** Route cache with short TTL (2 minutes). */
interface CachedRoute {
  route: ResolvedRoute
  expiry: number
}
const ROUTE_CACHE = new Map<string, CachedRoute>()
const ROUTE_CACHE_TTL_MS = 2 * 60 * 1000 // 2 minutes

function getRouteCacheKey(entityId: string, targetState: string, actorUserId: number, intent: string): string {
  return `${entityId}:${targetState}:${actorUserId}:${intent}`
}

function getCachedRoute(key: string): ResolvedRoute | null {
  const entry = ROUTE_CACHE.get(key)
  if (entry && entry.expiry > Date.now()) return entry.route
  if (entry) ROUTE_CACHE.delete(key)
  return null
}

function setCachedRoute(key: string, route: ResolvedRoute): void {
  ROUTE_CACHE.set(key, { route, expiry: Date.now() + ROUTE_CACHE_TTL_MS })
}

/** Entity scope facts for proposals and compensation payrolls (fail-loud on missing row). */
export async function loadEntityScope(entityId: string, entityType?: string): Promise<EntityScope> {
  if (entityType === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL) {
    const payroll = await db.compensation_payroll?.findUnique({
      where: { id: entityId },
      include: {
        acq_proposal: { select: { area_cd: true, mine_cd: true, cross_colliery_cds: true } },
      },
    })
    if (payroll?.acq_proposal) {
      return {
        areaCd: payroll.acq_proposal.area_cd,
        mineCd: payroll.acq_proposal.mine_cd,
        crossCollieryCds: (payroll.acq_proposal.cross_colliery_cds as string[] | null) ?? [],
      }
    }
    const projCd = (payroll as any)?.proj_cd || (payroll as any)?.project_id
    if (projCd) {
      const pm = await db.project_mine?.findFirst({
        where: { proj_cd: projCd },
        include: { mine: { select: { area_cd: true, mine_cd: true } } },
      })
      if (pm?.mine) {
        return {
          areaCd: pm.mine.area_cd,
          mineCd: pm.mine.mine_cd,
          crossCollieryCds: [],
        }
      }
    }
    throw new Error(`TransitionRouter: payroll ${entityId} not found (entity_id)`)
  }

  if (entityType === CHECKABLE_ENTITY_TYPES.RNR_PAYROLL) {
    const rnr = await db.payroll?.findUnique({
      where: { id: entityId },
      include: {
        acq_proposal: { select: { area_cd: true, mine_cd: true, cross_colliery_cds: true } },
      },
    })
    if (rnr?.acq_proposal) {
      return {
        areaCd: rnr.acq_proposal.area_cd,
        mineCd: rnr.acq_proposal.mine_cd,
        crossCollieryCds: (rnr.acq_proposal.cross_colliery_cds as string[] | null) ?? [],
      }
    }
    if (rnr?.proposal_id) {
      const prop = await db.acq_proposal?.findUnique({
        where: { proposal_id: rnr.proposal_id },
        select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
      })
      if (prop) {
        return {
          areaCd: prop.area_cd,
          mineCd: prop.mine_cd,
          crossCollieryCds: (prop.cross_colliery_cds as string[] | null) ?? [],
        }
      }
    }
    throw new Error(`TransitionRouter: R&R payroll ${entityId} not found (entity_id)`)
  }

  if (entityType === CHECKABLE_ENTITY_TYPES.PAF_FAMILY) {
    const paf = await db.paf_family?.findUnique({
      where: { paf_id: entityId },
      select: { proposal_id: true, proj_cd: true },
    })
    if (paf?.proposal_id) {
      const prop = await db.acq_proposal?.findUnique({
        where: { proposal_id: paf.proposal_id },
        select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
      })
      if (prop) {
        return {
          areaCd: prop.area_cd,
          mineCd: prop.mine_cd,
          crossCollieryCds: (prop.cross_colliery_cds as string[] | null) ?? [],
        }
      }
    }
    if (paf?.proj_cd) {
      const pm = await db.project_mine?.findFirst({
        where: { proj_cd: paf.proj_cd },
        include: { mine: { select: { area_cd: true, mine_cd: true } } },
      })
      if (pm?.mine) {
        return {
          areaCd: pm.mine.area_cd,
          mineCd: pm.mine.mine_cd,
          crossCollieryCds: [],
        }
      }
    }
    throw new Error(`TransitionRouter: PAF record ${entityId} not found (entity_id)`)
  }

  if (entityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION) {
    const app = await db.application?.findUnique({
      where: { application_id: entityId },
      select: {
        proj_cd: true,
        pool_id: true,
        appointment_data: true,
      },
    })
    if (!app) {
      throw new Error(`TransitionRouter: Employment application ${entityId} not found (entity_id)`)
    }
    if (app.proj_cd) {
      const apptUnitCd =
        app.appointment_data && typeof app.appointment_data === 'object'
          ? (app.appointment_data as Record<string, unknown>).unit_cd
          : undefined
      if (typeof apptUnitCd === 'string' && apptUnitCd.trim() && db.mine?.findUnique) {
        const explicitMine = await db.mine.findUnique({
          where: { mine_cd: apptUnitCd.trim() },
          select: { area_cd: true, mine_cd: true },
        })
        if (explicitMine) {
          return {
            areaCd: explicitMine.area_cd,
            mineCd: explicitMine.mine_cd,
            crossCollieryCds: [],
          }
        }
      }

      if (
        app.pool_id &&
        typeof db.employment_nominee_pool_contribution?.findFirst === 'function' &&
        typeof db.acq_proposal?.findUnique === 'function'
      ) {
        const contrib = await db.employment_nominee_pool_contribution.findFirst({
          where: { pool_id: app.pool_id, status: { not: 'REVOKED' } },
          select: { share_register: { select: { proposal_id: true } } },
          orderBy: { entry_ts: 'asc' },
        })
        if (contrib?.share_register?.proposal_id) {
          const prop = await db.acq_proposal.findUnique({
            where: { proposal_id: contrib.share_register.proposal_id },
            select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
          })
          if (prop?.area_cd && prop?.mine_cd) {
            return {
              areaCd: prop.area_cd,
              mineCd: prop.mine_cd,
              crossCollieryCds: (prop.cross_colliery_cds as string[] | null) ?? [],
            }
          }
        }
      }

      if (typeof db.project_mine?.findMany === 'function') {
        const pms = await db.project_mine.findMany({
          where: { proj_cd: app.proj_cd, mine: { is_active: true, del_ts: null } },
          orderBy: [{ is_primary: 'desc' }, { updt_ts: 'desc' }, { mine_cd: 'asc' }],
          include: { mine: { select: { area_cd: true, mine_cd: true } } },
          take: 2,
        })
        if (pms.length > 1 && !pms[0]?.is_primary) {
          console.warn(
            'TransitionRouter: multiple active mines exist for employment project without primary or explicit mine_id; falling back deterministically to latest updated mine',
            {
              entityId,
              proj_cd: app.proj_cd,
              selected_mine_cd: pms[0]?.mine?.mine_cd ?? null,
            }
          )
        }
        if (pms[0]?.mine) {
          return {
            areaCd: pms[0].mine.area_cd,
            mineCd: pms[0].mine.mine_cd,
            crossCollieryCds: [],
          }
        }
      }

      const pm = await db.project_mine?.findFirst({
        where: { proj_cd: app.proj_cd },
        orderBy: [{ is_primary: 'desc' }, { updt_ts: 'desc' }, { mine_cd: 'asc' }],
        include: { mine: { select: { area_cd: true, mine_cd: true } } },
      })
      if (pm?.mine) {
        return {
          areaCd: pm.mine.area_cd,
          mineCd: pm.mine.mine_cd,
          crossCollieryCds: [],
        }
      }
    }
    return { areaCd: null, mineCd: null, crossCollieryCds: [] }
  }

  if (
    entityType === CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT ||
    entityType === 'RNR_ALLOTMENT'
  ) {
    const allotment = await db.plot_allotment?.findFirst({
      where: { allotment_id: entityId },
      include: {
        paf_family: { select: { proposal_id: true, proj_cd: true } },
      },
    })
    if (!allotment) {
      throw new Error(`TransitionRouter: R&R allotment ${entityId} not found (entity_id)`)
    }
    if (allotment.paf_family?.proposal_id) {
      const prop = await db.acq_proposal?.findUnique({
        where: { proposal_id: allotment.paf_family.proposal_id },
        select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
      })
      if (prop) {
        return {
          areaCd: prop.area_cd,
          mineCd: prop.mine_cd,
          crossCollieryCds: (prop.cross_colliery_cds as string[] | null) ?? [],
        }
      }
    }
    let projCd: string | null = allotment.paf_family?.proj_cd ?? null
    if (!projCd && allotment.colony_code) {
      const colony = await db.colony?.findUnique({
        where: { colony_code: allotment.colony_code },
        select: { proj_cd: true },
      })
      projCd = colony?.proj_cd ?? null
    }
    if (projCd) {
      const pm = await db.project_mine?.findFirst({
        where: { proj_cd: projCd },
        include: { mine: { select: { area_cd: true, mine_cd: true } } },
      })
      if (pm?.mine) {
        return {
          areaCd: pm.mine.area_cd,
          mineCd: pm.mine.mine_cd,
          crossCollieryCds: [],
        }
      }
    }
    return { areaCd: null, mineCd: null, crossCollieryCds: [] }
  }

  if (
    entityType === CHECKABLE_ENTITY_TYPES.RNR_COLONY ||
    entityType === 'RNR_COLONY'
  ) {
    const trimmed = entityId.trim()
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)
    const colony = await db.colony?.findFirst({
      where: isUuid
        ? { OR: [{ colony_id: trimmed }, { colony_code: trimmed.toUpperCase() }] }
        : { colony_code: { equals: trimmed, mode: 'insensitive' } },
      select: { colony_id: true, colony_code: true, proj_cd: true },
    })
    if (!colony) {
      throw new Error(`TransitionRouter: R&R colony ${entityId} not found (entity_id)`)
    }
    if (colony.proj_cd) {
      const pm = await db.project_mine?.findFirst({
        where: { proj_cd: colony.proj_cd },
        include: { mine: { select: { area_cd: true, mine_cd: true } } },
      })
      if (pm?.mine) {
        return {
          areaCd: pm.mine.area_cd,
          mineCd: pm.mine.mine_cd,
          crossCollieryCds: [],
        }
      }
    }
    return { areaCd: null, mineCd: null, crossCollieryCds: [] }
  }

  const proposal = await db.acq_proposal?.findUnique({
    where: { proposal_id: entityId },
    select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
  })
  if (!proposal) {
    throw new Error(`TransitionRouter: proposal ${entityId} not found (entity_id)`)
  }
  return {
    areaCd: proposal.area_cd,
    mineCd: proposal.mine_cd,
    crossCollieryCds: (proposal.cross_colliery_cds as string[] | null) ?? [],
  }
}

/** Last forward-INTO actor for RETURN routing (timeline-derived scope). */
async function loadLastForwardIntoActor(
  entityId: string,
  targetState: string,
  entityType?: string
): Promise<{ userId: number; role: string | null } | null> {
  const instance = await db.process.findFirst({
    where: {
      entity_type: entityType || {
        in: [
          CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          CHECKABLE_ENTITY_TYPES.RNR_PAYROLL,
          CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
          CHECKABLE_ENTITY_TYPES.RNR_COLONY,
          CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
          CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        ],
      },
      entity_id: entityId,
    },
    select: { id: true },
  })
  if (!instance) return null
  const events = await db.timeline_event.findMany({
    where: {
      event_type: 'PHASE_TRANSITION',
      process_instance_id: instance.id,
    },
    orderBy: { entry_ts: 'desc' },
    take: 25,
    select: { to_phase: true, actor_user_id: true, actor_role: true },
  })
  const hit = events.find((e) => e.to_phase === targetState || e.to_phase != null)
  if (!hit?.actor_user_id) return null
  return { userId: Number(hit.actor_user_id), role: hit.actor_role ?? null }
}

export function normalizeRoleName(str: string): string {
  return normalizeRoleKey(str)
}

/**
 * Batched user fetching: one query per scope instead of per role.
 * Fetches all users holding any of the given roles within the given org scope.
 */
async function fetchUsersForScope(
  scope: RouteDesk['scope'],
  roleNames: string[],
  preferredRole?: string
): Promise<RouteDesk['assignees']> {
  if (roleNames.length === 0) return []
  if (!db.model_has_role?.findMany || !db.user?.findMany) return []

  const expandedNames = Array.from(
    new Set(
      [
        ...(preferredRole ? [preferredRole, resolveCanonicalRoleTitle(preferredRole)] : []),
        ...roleNames,
        ...roleNames.map(resolveCanonicalRoleTitle),
      ].filter(Boolean)
    )
  )

  // Find all role holders
  const holders = await db.model_has_role.findMany({
    where: {
      model_type: 'user',
      role: {
        name: { in: expandedNames, mode: 'insensitive' },
      },
    },
    select: { model_id: true, role: { select: { name: true } } },
  })

  if (holders.length === 0) return []

  const userIds = Array.from(new Set(holders.map(h => Number(h.model_id)).filter(Number.isFinite)))
  if (userIds.length === 0) return []

  // Map userId -> role (prefer target state's assignedRole when user holds multiple roles)
  const preferredKey = preferredRole ? normalizeRoleKey(preferredRole) : null
  const userRoleMap = new Map<number, string>()
  for (const h of holders) {
    const uId = Number(h.model_id)
    const rName = (h as any).role?.name
    if (!Number.isFinite(uId) || !rName) continue
    const existing = userRoleMap.get(uId)
    if (!existing || (preferredKey && normalizeRoleKey(rName) === preferredKey)) {
      userRoleMap.set(uId, rName)
    }
  }

  // Build scope filter
  const baseWhere: Record<string, unknown> = {
    is_active: true,
    user_id: { in: userIds },
  }
  const where: Record<string, unknown> = { ...baseWhere }

  if (scope.level === 'UNIT') {
    if (scope.mineCd) {
      where.user_org_scopes = { some: { mine_cd: scope.mineCd } }
    } else if (scope.areaCd) {
      where.user_org_scopes = { some: { area_cd: scope.areaCd } }
    }
  } else if (scope.level === 'AREA') {
    if (scope.areaCd) {
      where.user_org_scopes = { some: { area_cd: scope.areaCd } }
    }
  } // HQ: no scope filter

  // Fetch users
  let users = await db.user.findMany({
    where,
    select: { user_id: true, name: true, email: true },
    orderBy: { user_id: 'asc' },
  })

  // Step 1 fallback for UNIT: if mine-scoped lookup returned nothing, try area-scoped UNIT users
  if (users.length === 0 && scope.level === 'UNIT' && scope.mineCd && scope.areaCd) {
    users = await db.user.findMany({
      where: {
        ...baseWhere,
        user_org_scopes: { some: { area_cd: scope.areaCd } },
      },
      select: { user_id: true, name: true, email: true },
      orderBy: { user_id: 'asc' },
    })
  }

  // Step 2 fallback: if org-scoped lookup still returned nothing, show active users with matching roles
  if (users.length === 0 && scope.level !== 'HQ') {
    users = await db.user.findMany({
      where: baseWhere,
      select: { user_id: true, name: true, email: true },
      orderBy: { user_id: 'asc' },
    })
  }

  const mapped = users.map(u => ({
    userId: u.user_id,
    name: u.name,
    email: u.email,
    role: userRoleMap.get(u.user_id) || preferredRole || '',
  }))

  if (preferredKey) {
    mapped.sort((a, b) => {
      const aMatch = normalizeRoleKey(a.role) === preferredKey ? 0 : 1
      const bMatch = normalizeRoleKey(b.role) === preferredKey ? 0 : 1
      return aMatch - bMatch
    })
  }

  return mapped
}

/**
 * Get all canonical role names belonging strictly to a given operational tier.
 * Excludes strictly higher tiers that inherit `tier.unit_office` / `tier.area_office`
 * via TIER_CLOSURE, and falls back to CANONICAL_OPERATIONAL_ROLES if DB roles are absent.
 */
async function getRolesForTier(tierPerm: string): Promise<string[]> {
  const cached = TIER_ROLE_CACHE.get(tierPerm)
  if (cached) return cached

  const expectedLevel = TIER_PERM_TO_LEVEL[tierPerm as RoutingTier]

  let names: string[] = []
  let hasRoleDelegate = false
  if (typeof db.role?.findMany === 'function') {
    hasRoleDelegate = true
    const roles = await db.role.findMany({
      where: {
        role_has_permission: {
          some: { permission: { name: tierPerm } },
        },
      },
      select: { name: true },
    })
    names = roles
      .map(r => r.name)
      .filter(name => {
        if (!expectedLevel) return true
        const roleLevel = resolveTierLevelForRole(name)
        return roleLevel === expectedLevel || roleLevel === null
      })
  }

  if (names.length === 0 && expectedLevel) {
    names = CANONICAL_OPERATIONAL_ROLES
      .filter(
        def =>
          def.level === expectedLevel &&
          def.canonicalRole !== ROLE_NAMES.SUPER_ADMINISTRATOR
      )
      .map(def => def.canonicalRole)
  }

  if (names.length > 0 && hasRoleDelegate) {
    TIER_ROLE_CACHE.set(tierPerm, names)
  }
  return names
}

/**
 * Resolve actor tier and org scope from auth session (zero DB calls).
 * Falls back to DB lookup if session unavailable.
 */
async function getActorScopeFromSession(
  actorUserId: number | string
): Promise<{
  tier: 'UNIT' | 'AREA' | 'HQ'
  areaCd: string | null
  mineCd: string | null
} | null> {
  try {
    const sessionUser = await getCurrentUser()
    if (!sessionUser) return null

    const userId = String(actorUserId)
    if (sessionUser.id !== userId) return null

    // Determine tier from permissions (wildcard / HQ wins)
    let tier: 'UNIT' | 'AREA' | 'HQ' = 'UNIT'
    if (
      sessionUser.permissions.includes(WILDCARD_PERMISSION) ||
      sessionUser.permissions.includes(TIER_PERMISSION_CODES.HQ_OFFICE)
    ) {
      tier = 'HQ'
    } else if (sessionUser.permissions.includes(TIER_PERMISSION_CODES.AREA_OFFICE)) {
      tier = 'AREA'
    } else {
      tier = 'UNIT'
    }

    // Extract org scope
    let areaCd: string | null = null
    let mineCd: string | null = null
    if (sessionUser.scope) {
      if (sessionUser.scope.level === 'HQ') {
        areaCd = null
        mineCd = null
      } else if (sessionUser.scope.level === 'AREA') {
        areaCd = sessionUser.scope.areaIds?.[0] || null
        mineCd = null
      } else if (sessionUser.scope.level === 'UNIT') {
        const areaKeys = Object.keys(sessionUser.scope.unitsByArea || {})
        areaCd = areaKeys[0] || null
        mineCd = areaKeys[0] ? sessionUser.scope.unitsByArea[areaKeys[0]][0] : null
      }
    }

    return { tier, areaCd, mineCd }
  } catch {
    return null
  }
}

/**
 * Fallback DB-based actor tier resolution (when session unavailable).
 */
async function actorTier(actorUserId: number | string): Promise<'UNIT' | 'AREA' | 'HQ'> {
  // Try session first
  const sessionScope = await getActorScopeFromSession(actorUserId)
  if (sessionScope) return sessionScope.tier

  // Fallback to DB
  const numericId = Number(actorUserId)
  if (!Number.isFinite(numericId)) return 'UNIT'
  try {
    const holdings = await db.model_has_role.findMany({
      where: { model_type: 'user', model_id: String(numericId) },
      select: { role: { select: { name: true } } },
    })
    let best: 'UNIT' | 'AREA' | 'HQ' = 'UNIT'
    const rank: Record<'UNIT' | 'AREA' | 'HQ', number> = { UNIT: 0, AREA: 1, HQ: 2 }
    for (const h of holdings) {
      const t = await roleTier(h.role.name)
      if (t && rank[t] > rank[best]) best = t
    }
    return best
  } catch {
    return 'UNIT'
  }
}

/**
 * Resolve tier for a role (UPPERCASE return).
 */
export async function roleTier(role: string): Promise<'UNIT' | 'AREA' | 'HQ' | null> {
  const mapped = resolveTierForRole(role)
  if (mapped) {
    return mapped.toUpperCase() as 'UNIT' | 'AREA' | 'HQ'
  }

  if (!db.role?.findFirst) {
    return null
  }

  try {
    const canonicalName = resolveCanonicalRoleTitle(role)
    const roleRecord = await db.role.findFirst({
      where: {
        OR: [
          { name: role },
          { name: canonicalName },
        ],
      },
      include: {
        role_has_permission: {
          include: {
            permission: true,
          },
        },
      },
    })
    if (roleRecord?.role_has_permission) {
      for (const rhp of roleRecord.role_has_permission) {
        const pName = rhp.permission?.name
        if (pName === ROUTING_TIERS.UNIT) return 'UNIT'
        if (pName === ROUTING_TIERS.AREA) return 'AREA'
        if (pName === ROUTING_TIERS.HQ) return 'HQ'
      }
    }
  } catch (error) {
    console.error('TransitionRouter: roleTier lookup failed', { role, error })
    throw error
  }

  return null
}

export class TransitionRouter {
  /**
   * Resolves a single desk route for an explicit role and entity scope.
   */
  async resolveDeskForRole(params: {
    role: string
    entityId: string
    entityType?: string
  }): Promise<RouteDesk> {
    const { role, entityId } = params
    const tier = await roleTier(role)
    let entityScope: EntityScope = { areaCd: null, mineCd: null, crossCollieryCds: [] }
    try {
      entityScope = await loadEntityScope(entityId, params.entityType)
    } catch (error) {
      console.warn('TransitionRouter: resolveDeskForRole could not resolve entityScope; falling back to empty scope', {
        role,
        entityId,
        entityType: params.entityType,
        error: error instanceof Error ? error.message : String(error),
      })
    }

    const tierPerm = tier === 'UNIT' ? ROUTING_TIERS.UNIT : tier === 'AREA' ? ROUTING_TIERS.AREA : ROUTING_TIERS.HQ
    const tierRoles = await getRolesForTier(tierPerm)

    if (tier === 'UNIT') {
      const scope = {
        level: 'UNIT' as const,
        areaCd: entityScope.areaCd,
        mineCd: entityScope.mineCd,
      }
      const assignees = (scope.areaCd && scope.mineCd) ? await fetchUsersForScope(scope, tierRoles) : []
      return {
        role,
        scope,
        scopeMode: 'SAME_TIER',
        assignees,
        vacant: assignees.length === 0,
      }
    } else if (tier === 'AREA') {
      const scope = {
        level: 'AREA' as const,
        areaCd: entityScope.areaCd,
        mineCd: null,
      }
      const assignees = scope.areaCd ? await fetchUsersForScope(scope, tierRoles) : []
      return {
        role,
        scope,
        scopeMode: 'LEVEL_UP',
        assignees,
        vacant: assignees.length === 0,
      }
    } else {
      const scope = {
        level: 'HQ' as const,
        areaCd: null,
        mineCd: null,
      }
      const assignees = await fetchUsersForScope(scope, tierRoles)
      return {
        role,
        scope,
        scopeMode: 'LEVEL_UP',
        assignees,
        vacant: assignees.length === 0,
      }
    }
  }

  /**
   * Resolve the route for a transition to `targetStateOrPhase` on behalf of `actorUserId`.
   * Pure computation — executes nothing.
   */
  async resolveRoute(params: {
    entityType: string
    entityId: string
    targetStateOrPhase: string
    actorUserId: number | string
    intent?: 'forward' | 'return' | 'peer_forward' | 'review'
    action?: string
  }): Promise<ResolvedRoute> {
    const { entityType, entityId, targetStateOrPhase, actorUserId } = params
    const intent = params.intent ?? 'forward'
    const action = params.action ?? ''

    const cacheKey = getRouteCacheKey(entityId, targetStateOrPhase, Number(actorUserId), intent)
    const cached = getCachedRoute(cacheKey)
    if (cached) return cached

    let proc = await db.process.findFirst({
      where: {
        entity_type:
          entityType === CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT || entityType === 'RNR_ALLOTMENT'
            ? { in: [CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT, 'RNR_ALLOTMENT'] }
            : entityType === CHECKABLE_ENTITY_TYPES.RNR_COLONY || entityType === 'RNR_COLONY'
            ? { in: [CHECKABLE_ENTITY_TYPES.RNR_COLONY, 'RNR_COLONY'] }
            : entityType,
        entity_id: entityId,
      },
      select: { flow_code: true, state: true },
    })
    if (
      !proc &&
      (entityType === CHECKABLE_ENTITY_TYPES.RNR_COLONY || entityType === 'RNR_COLONY') &&
      db.colony?.findFirst
    ) {
      const trimmed = entityId.trim()
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)
      const colony = await db.colony.findFirst({
        where: isUuid
          ? { OR: [{ colony_id: trimmed }, { colony_code: trimmed.toUpperCase() }] }
          : { colony_code: { equals: trimmed, mode: 'insensitive' } },
        select: { colony_id: true, colony_code: true },
      })
      if (colony) {
        proc = await db.process.findFirst({
          where: {
            entity_type: { in: [CHECKABLE_ENTITY_TYPES.RNR_COLONY, 'RNR_COLONY'] },
            entity_id: { in: [colony.colony_id, colony.colony_code] },
          },
          select: { flow_code: true, state: true },
        })
      }
    }
    let machineCode = proc?.flow_code
    if (!machineCode && entityType === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL) {
      try {
        const cp = db.compensation_payroll?.findUnique
          ? await db.compensation_payroll.findUnique({
              where: { id: entityId },
              select: { acq_mode_id: true, acq_proposal: { select: { acq_mode_id: true } } },
            })
          : null
        const modeId = Number(cp?.acq_mode_id || cp?.acq_proposal?.acq_mode_id || 0)
        machineCode = modeId === 6 ? 'COMPENSATION_PAYROLL_DP' : 'COMPENSATION_PAYROLL'
      } catch (error) {
        console.error('TransitionRouter: compensation_payroll flow lookup failed; falling back to COMPENSATION_PAYROLL', {
          entityId,
          entityType,
          error,
        })
        machineCode = 'COMPENSATION_PAYROLL'
      }
    }
    if (!machineCode) {
      machineCode = resolveDefaultMachineCode(entityType)
    }
    const targetState = targetStateOrPhase

    const targetGroups = [targetState]
    const { FLOWS } = await import('@/core/workflow/spine/registry')
    const flow = (FLOWS as any)[machineCode] || FLOWS.LAND_SCHEDULE_CBA || Object.values(FLOWS)[0]
    const stateDef = flow?.states?.[targetState]
    if (!stateDef) {
      throw new Error(
        `TransitionRouter: target '${targetStateOrPhase}' resolves to no workflow state on ${machineCode} (BR-21)`
      )
    }
    const assignedRole = stateDef.assignedRole || ROLE_NAMES.UNIT_SURVEYOR
    const targetStateTier = await roleTier(assignedRole)

    const [entityScope, actorT] = await Promise.all([
      loadEntityScope(entityId, entityType),
      actorTier(actorUserId),
    ])

    const warnings: string[] = []
    const desks: RouteDesk[] = []

    // Actor's own org scope — used as fallback for cross-colliery scoping
    const actorNumId = Number(actorUserId)
    const actorScope =
      Number.isFinite(actorNumId) && db.user_org_scope?.findFirst
        ? await db.user_org_scope.findFirst({
            where: {
              user_id: actorNumId,
              effective_to: null,
            },
            select: { area_cd: true, mine_cd: true },
            orderBy: { effective_from: 'desc' },
          })
        : null

    const isMultiTarget =
      isMultiTargetState(targetState) ||
      proc?.state === 'CROSS_COLLIERY_VERIFICATION'
    const isPeer = action === 'PEER_FORWARD' || intent === 'peer_forward'
    const isReview = action === 'REQUEST_REVIEW' || intent === 'review'
    const configAction: string =
      intent === 'return' ? 'RETURN'
      : isReview ? 'REVIEW'
      : isMultiTarget ? 'MULTI_TARGET'
      : 'FORWARD'

    // Fetch routing rules from config
    const rules = getRoutingScopeRules(machineCode, configAction, actorT)

    for (const rule of rules) {
      // RETURN: previous user only
      if (rule.previousUserOnly) {
        const returnScope: RouteDesk['scope'] =
          targetStateTier === 'HQ'
            ? { level: 'HQ', areaCd: null, mineCd: null }
            : targetStateTier === 'AREA'
              ? { level: 'AREA', areaCd: entityScope.areaCd, mineCd: null }
              : { level: 'UNIT', areaCd: entityScope.areaCd, mineCd: entityScope.mineCd }
        const lastActor = await loadLastForwardIntoActor(entityId, targetState, entityType)
        if (!lastActor) {
          desks.push({ role: assignedRole, scope: returnScope, scopeMode: 'RETURN', assignees: [], vacant: true })
          continue
        }
        const previousDesk = desks.find((d) => d.assignees.some((a) => a.userId === lastActor.userId))
        let singleUser = previousDesk?.assignees.find((a) => a.userId === lastActor.userId)
        if (!singleUser) {
          const lastUser = db.user?.findUnique
            ? await db.user.findUnique({
                where: { user_id: lastActor.userId },
                select: { user_id: true, name: true, email: true },
              })
            : null
          singleUser = {
            userId: lastActor.userId,
            name: lastUser?.name || `User #${lastActor.userId}`,
            email: lastUser?.email ?? null,
            role: lastActor.role || assignedRole,
          }
        }
        desks.push({
          role: singleUser.role || assignedRole,
          scope: previousDesk?.scope || returnScope,
          scopeMode: 'RETURN',
          assignees: [singleUser],
          vacant: false,
        })
        continue
      }

      // MULTI_TARGET: cross-colliery
      if (configAction === 'MULTI_TARGET') {
        if (rule.includePurchasingSide && entityScope.areaCd) {
          for (const targetTier of rule.targetTiers) {
            const scope: RouteDesk['scope'] = {
              level: targetTier === 'UNIT' ? 'UNIT' : 'AREA',
              areaCd: entityScope.areaCd,
              mineCd: targetTier === 'UNIT' ? entityScope.mineCd : null,
            }
            const tierPerm = targetTier === 'UNIT' ? ROUTING_TIERS.UNIT : ROUTING_TIERS.AREA
            const tierRoles = await getRolesForTier(tierPerm)
            const assignees = await fetchUsersForScope(scope, tierRoles)
            desks.push({ role: tierRoles[0] || '', scope, scopeMode: 'MULTI_TARGET', assignees, vacant: assignees.length === 0 })
          }
        }
        if (rule.includeAdjacentSide && entityScope.crossCollieryCds?.length) {
          for (const adjMineCd of entityScope.crossCollieryCds) {
            const mine = await db.mine.findUnique({ where: { mine_cd: adjMineCd }, select: { area_cd: true } })
            if (!mine) continue
            for (const targetTier of rule.targetTiers) {
              const scope: RouteDesk['scope'] = { level: targetTier === 'UNIT' ? 'UNIT' : 'AREA', areaCd: mine.area_cd, mineCd: targetTier === 'UNIT' ? adjMineCd : null }
              const tierPerm = targetTier === 'UNIT' ? ROUTING_TIERS.UNIT : ROUTING_TIERS.AREA
              const tierRoles = await getRolesForTier(tierPerm)
              const assignees = await fetchUsersForScope(scope, tierRoles)
              desks.push({ role: tierRoles[0] || '', scope, scopeMode: 'MULTI_TARGET', assignees, vacant: assignees.length === 0 })
            }
          }
        }
        continue
      }

      // FORWARD / REVIEW: always ensure the target state's canonical desk tier is prioritized
      const effectiveTargetTiers: Array<'UNIT' | 'AREA' | 'HQ'> =
        configAction === 'FORWARD' && targetStateTier
          ? [targetStateTier, ...rule.targetTiers.filter((t) => t !== targetStateTier)]
          : [...rule.targetTiers]

      for (const targetTier of effectiveTargetTiers) {
        const defaultScopeBy = targetTier === 'UNIT' ? 'MINE' : targetTier === 'AREA' ? 'AREA' : 'NONE'
        const scopeBy = rule.scopeBy[targetTier] || defaultScopeBy
        let scope: { level: 'UNIT' | 'AREA' | 'HQ'; areaCd: string | null; mineCd: string | null }

        if (targetTier === 'UNIT') {
          scope = { level: 'UNIT', areaCd: scopeBy === 'MINE' ? entityScope.areaCd : null, mineCd: scopeBy === 'MINE' ? entityScope.mineCd : null }
        } else if (targetTier === 'AREA') {
          scope = { level: 'AREA', areaCd: scopeBy === 'AREA' ? entityScope.areaCd : null, mineCd: null }
        } else {
          scope = { level: 'HQ', areaCd: null, mineCd: null }
        }

        const tierPerm = targetTier === 'UNIT' ? ROUTING_TIERS.UNIT : targetTier === 'AREA' ? ROUTING_TIERS.AREA : ROUTING_TIERS.HQ
        const tierRoles = await getRolesForTier(tierPerm)
        const isPrimaryTargetTier = targetStateTier === targetTier
        const lookupRoles = isPrimaryTargetTier
          ? Array.from(new Set([assignedRole, ...tierRoles]))
          : tierRoles
        const preferredRole = isPrimaryTargetTier ? assignedRole : undefined
        const assignees = await fetchUsersForScope(scope, lookupRoles, preferredRole)
        desks.push({
          role: preferredRole || tierRoles[0] || '',
          scope,
          scopeMode: configAction === 'REVIEW' ? 'REVIEW' : (targetTier === 'HQ' ? 'LEVEL_UP' : 'SAME_TIER'),
          assignees,
          vacant: assignees.length === 0,
        })
      }
    }

    const fallbackScopeMode: RouteScopeMode =
      configAction === 'RETURN'
        ? 'RETURN'
        : configAction === 'REVIEW'
          ? 'REVIEW'
          : configAction === 'MULTI_TARGET'
            ? 'MULTI_TARGET'
            : 'SAME_TIER'

    // Fallback: if no rules matched, push empty desk
    if (desks.length === 0) {
      desks.push({ role: '', scope: { level: 'UNIT', areaCd: null, mineCd: null }, scopeMode: fallbackScopeMode, assignees: [], vacant: true })
    }

    const resolvedScopeMode: RouteScopeMode = desks[0]?.scopeMode ?? fallbackScopeMode

    const assignees = desks.flatMap(d =>
      d.assignees.map(a => ({ userId: a.userId, name: a.name, email: a.email, role: a.role || d.role }))
    )
    const actorNum = Number(actorUserId)
    const suggestions = desks
      .filter(d => !d.vacant)
      .flatMap(d => d.assignees.slice(0, 3).map(a => ({ userId: a.userId, name: a.name, role: a.role || d.role })))
      .filter(s => intent !== 'forward' || !Number.isFinite(actorNum) || s.userId !== actorNum)

    const route: ResolvedRoute = {
      machineCode,
      targetState,
      targetGroups,
      desks,
      assignees,
      scopeMode: resolvedScopeMode,
      suggestions,
      warnings,
      isAuto: true,
    }

    if (desks.some(d => !d.vacant)) {
      setCachedRoute(cacheKey, route)
    }
    return route
  }

  /**
   * MULTI_TARGET route (cross-colliery): a desk set per adjacent mine.
   */
  async resolveMultiTargetRoute(params: {
    entityId: string
    targetStateOrPhase: string
    actorUserId: number | string
  }): Promise<ResolvedRoute[]> {
    const { entityId, targetStateOrPhase, actorUserId } = params
    const entityScope = await loadEntityScope(entityId)
    if (!entityScope.crossCollieryCds || entityScope.crossCollieryCds.length === 0) {
      throw new Error(
        `TransitionRouter: proposal ${entityId} has no cross_colliery_cds but the transition is MULTI_TARGET (BR-21)`
      )
    }

    const routes: ResolvedRoute[] = []
    const actorNum = Number(actorUserId)
    for (const mineCd of entityScope.crossCollieryCds) {
      const mine = await db.mine.findUnique({ where: { mine_cd: mineCd }, select: { area_cd: true } })
      if (!mine) {
        throw new Error(
          `TransitionRouter: adjacent mine '${mineCd}' (cross_colliery_cds) does not exist in master.mine (BR-21)`
        )
      }
      const route = await this.resolveRoute({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId,
        targetStateOrPhase,
        actorUserId,
        intent: 'forward',
      })
      // Re-scope unit desks to the ADJACENT mine (geographic scope filtering).
      for (const desk of route.desks) {
        if (desk.scope.level === 'UNIT') {
          desk.scope = { level: 'UNIT', areaCd: mine.area_cd, mineCd }
          const tierRoles = await getRolesForTier(ROUTING_TIERS.UNIT)
          desk.assignees = await fetchUsersForScope(desk.scope, tierRoles)
          desk.vacant = desk.assignees.length === 0
          if (desk.vacant) route.warnings.push(`Vacant desk: no active '${desk.role}' on adjacent mine ${mineCd}`)
        }
      }
      route.assignees = route.desks.flatMap(d =>
        d.assignees.map(a => ({ userId: a.userId, name: a.name, email: a.email, role: a.role || d.role }))
      )
      route.suggestions = route.desks
        .filter(d => !d.vacant)
        .flatMap(d => d.assignees.slice(0, 3).map(a => ({ userId: a.userId, name: a.name, role: a.role || d.role })))
        .filter(s => !Number.isFinite(actorNum) || s.userId !== actorNum)
      route.scopeMode = 'MULTI_TARGET'
      routes.push(route)
    }
    return routes
  }

  /**
   * RETURN route: target desk of the returned-to phase, scoped from the
   * timeline's last forward-INTO actor when the actor is upstream, else the
   * entity scope.
   */
  async resolveReturnRoute(params: {
    entityId: string
    targetStateOrPhase: string
    actorUserId: number | string
    entityType?: string
  }): Promise<ResolvedRoute> {
    const entityType = params.entityType || CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
    const route = await this.resolveRoute({
      entityType,
      entityId: params.entityId,
      targetStateOrPhase: params.targetStateOrPhase,
      actorUserId: params.actorUserId,
      intent: 'return',
    })
    const lastActor = await loadLastForwardIntoActor(params.entityId, route.targetState, entityType)
    if (lastActor) {
      const desk = route.desks.find(d => !d.vacant && d.assignees.some(a => a.userId === lastActor.userId))
      if (desk) {
        route.suggestions = [
          { userId: lastActor.userId, name: desk.assignees.find(a => a.userId === lastActor.userId)!.name, role: desk.role },
          ...route.suggestions.filter(s => s.userId !== lastActor.userId),
        ]
      }
    }
    return route
  }

  /**
   * Enforces that when returning concurrence from CrossCollieryVerification,
   * only an AreaGeneralManager (or authorized Area officer) of the adjacent area
   * can return concurrence to the originating Area GM (DEC-41).
   */
  async validateConcurrenceReturnActor(params: {
    entityId: string
    actorUserId: number | string
  }): Promise<{ allowed: boolean; reason?: string; adjacentAreaCds?: string[] }> {
    const { entityId, actorUserId } = params
    const entityScope = await loadEntityScope(entityId)
    const adjAreaCds: string[] = []

    for (const mineCd of entityScope.crossCollieryCds) {
      const mine = await db.mine.findUnique({ where: { mine_cd: mineCd }, select: { area_cd: true } })
      if (mine?.area_cd && !adjAreaCds.includes(mine.area_cd)) {
        adjAreaCds.push(mine.area_cd)
      }
    }

    if (adjAreaCds.length === 0) {
      return { allowed: true }
    }

    const actorId = Number(actorUserId)
    const actorScopes = await db.user_org_scope.findMany({
      where: {
        user_id: actorId,
        area_cd: { in: adjAreaCds },
      },
    })

    if (actorScopes.length === 0) {
      return {
        allowed: false,
        reason: `Only an Area General Manager or authorized officer of adjacent area(s) [${adjAreaCds.join(', ')}] can return concurrence (DEC-41)`,
        adjacentAreaCds: adjAreaCds,
      }
    }

    return { allowed: true, adjacentAreaCds: adjAreaCds }
  }
}

function resolveDefaultMachineCode(entityType: string): string {
  switch (entityType) {
    case CHECKABLE_ENTITY_TYPES.PAF_FAMILY:
      return PAF_FAMILY_FLOW_CODE
    case CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL:
      return MODULE_CODES.COMPENSATION_PAYROLL
    case CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION:
    case MODULE_CODES.EMPLOYMENT_APP:
      return MODULE_CODES.EMPLOYMENT_APP
    case CHECKABLE_ENTITY_TYPES.RNR_PAYROLL:
    case MODULE_CODES.RNR_PAYROLL:
      return MODULE_CODES.RNR_PAYROLL
    case CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT:
    case 'RNR_ALLOTMENT':
      return MODULE_CODES.RNR_ALLOTMENT
    case CHECKABLE_ENTITY_TYPES.RNR_COLONY:
    case 'RNR_COLONY':
      return MODULE_CODES.RNR_COLONY
    case CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD:
    case MODULE_CODES.POSSESSION:
      return MODULE_CODES.POSSESSION
    case CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM:
    case MODULE_CODES.FORM_I_CLAIM:
      return MODULE_CODES.FORM_I_CLAIM
    case CHECKABLE_ENTITY_TYPES.DISBURSEMENT_ORDER:
    case MODULE_CODES.DISBURSEMENT:
      return MODULE_CODES.DISBURSEMENT
    case CHECKABLE_ENTITY_TYPES.PROJECT:
    case MODULE_CODES.PROJECT_MASTER:
    case MODULE_CODES.PROJECT:
      return MODULE_CODES.PROJECT_MASTER
    default:
      return MODULE_CODES.LAND_SCHEDULE_CBA
  }
}

export const transitionRouter = new TransitionRouter()
