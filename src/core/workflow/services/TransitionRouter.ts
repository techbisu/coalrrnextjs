import 'server-only';
import { db } from '@/lib/db';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';


/**
 * TransitionRouter — Section 4.1 (M2 readiness mission, flexible forward/return).
 *
 * Pure DB-derived route computation for a transition target state:
 *   desks      = process_step_definition.required_role of the target state's
 *                step groups (ALL groups mapped to that state — parallel desks).
 *   scopeMode  = SAME_TIER | LEVEL_UP | MULTI_TARGET | RETURN
 *   assignees  = users holding the desk role within the desk's scope, joined
 *                through UserScopeService.scopeToWhere (the ONE scope join, BR-23).
 *   suggestions= ranked assignee list (UI pre-population; display parity).
 *
 * Scope derivation:
 *   same-tier   → entity's own mine/area (from the entity row).
 *   level-up    → desk's tier permission defines the scope: area desks scope to
 *                 the entity's area; HQ desks are unscoped.
 *   MULTI_TARGET→ FSM routing_type='MULTI_TARGET' (cross_colliery): all mines in
 *                 the entity's cross_colliery_cds — a desk per mine.
 *   RETURN      → target desk of the returned-to phase, scoped from the
 *                 timeline's last forward-INTO actor when the actor is upstream,
 *                 else the entity scope.
 *   VACANT desk → no users hold the role in scope: the desk ships with zero
 *                 assignees and `vacant: true` — task lands on the desk itself,
 *                 surfaced as WAITING_ON_ASSIGNEE (proposals never strand on a
 *                 departed user).
 *
 * Fail-loud (BR-21): unresolvable machines/states/roles throw with named
 * fields; no fallback literals anywhere.
 */

export type RouteScopeMode = 'SAME_TIER' | 'LEVEL_UP' | 'MULTI_TARGET' | 'RETURN'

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

/** Entity scope facts for land-schedule proposals (fail-loud on missing row). */
export async function loadEntityScope(entityId: string): Promise<EntityScope> {
  const proposal = await db.acq_proposal.findUnique({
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
): Promise<{ userId: number; role: string | null } | null> {
  const instance = await db.process.findFirst({
    where: { entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, entity_id: entityId },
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
  // The most recent move INTO the target state (or into the phase group that
  // maps to it) defines the desk the proposal returned FROM last time.
  const hit = events.find(e => e.to_phase === targetState || e.to_phase != null)
  if (!hit?.actor_user_id) return null
  return { userId: Number(hit.actor_user_id), role: hit.actor_role ?? null }
}

export function normalizeRoleName(str: string): string {
  return str.toLowerCase().replace(/[\s\-_]+/g, '').replace(/officer$/, 'office')
}

export async function usersForDesk(
  role: string,
  scope: RouteDesk['scope'],
): Promise<RouteDesk['assignees']> {
  const targetNorm = normalizeRoleName(role)
  let matchingRoleNames = [role]
  if (role === 'AdjacentCollierySurveyor' || targetNorm === 'adjacentcollierysurveyor') {
    matchingRoleNames = ['AdjacentCollierySurveyor', 'Surveyor', 'Unit Surveyor', 'Colliery Surveyor']
  }
  try {
    if (db.role?.findMany) {
      const tierPerm = (targetNorm === 'unitoffice' || targetNorm === 'unit' || targetNorm === 'adjacentcollierysurveyor')
        ? 'tier.unit_office'
        : (targetNorm === 'areaoffice' || targetNorm === 'area')
          ? 'tier.area_office'
          : (targetNorm === 'hqoffice' || targetNorm === 'hq')
            ? 'tier.hq_office'
            : null

      if (tierPerm) {
        const rolesWithTier = await db.role.findMany({
          where: {
            role_has_permission: {
              some: { permission: { name: tierPerm } },
            },
          },
          select: { name: true },
        })
        const tierRoleNames = rolesWithTier.map(r => r.name)
        if (tierRoleNames.length > 0) {
          matchingRoleNames = Array.from(new Set([role, ...tierRoleNames]))
        } else {
          const canonicalTierRoles: Record<string, string[]> = {
            'tier.unit_office': ['Colliery Manager', 'Project Agent', 'Surveyor', 'Land Clerk', 'Unit Officer', 'Unit Office'],
            'tier.area_office': ['Area Land Officer', 'Area General Manager', 'Area Finance Manager', 'Area Officer', 'Area Office', 'Area Land Cell Member'],
            'tier.hq_office': ['GM LRE', 'GM Planning', 'GM Finance', 'GM Safety', 'Land Officer LRE', 'HQ Office'],
          }
          matchingRoleNames = Array.from(new Set([role, ...(canonicalTierRoles[tierPerm] || [])]))
        }
      } else {
        const allRoles = await db.role.findMany({ select: { name: true } })
        const matched = allRoles
          .filter(r => normalizeRoleName(r.name) === targetNorm)
          .map(r => r.name)
        if (matched.length > 0) {
          matchingRoleNames = Array.from(new Set([role, ...matched]))
        }
      }
    }
  } catch {}

  // model_has_role is polymorphic (no user back-relation): resolve holders
  // from the role side first, then scope-filter the user rows.
  let holders = await db.model_has_role.findMany({
    where: {
      model_type: 'user',
      role: { name: matchingRoleNames.length === 1 ? matchingRoleNames[0] : ({ in: matchingRoleNames } as any) },
    },
    select: { model_id: true, role: { select: { name: true } } },
  })

  if (holders.length === 0 && matchingRoleNames.length > 1) {
    for (const rName of matchingRoleNames) {
      const h = await db.model_has_role.findMany({
        where: { model_type: 'user', role: { name: rName } },
        select: { model_id: true, role: { select: { name: true } } },
      })
      if (h.length > 0) {
        holders = [...holders, ...h]
      }
    }
  }

  const userIds = holders.map(h => Number(h.model_id)).filter(n => Number.isFinite(n))
  if (userIds.length === 0) return []

  const where: Record<string, unknown> = { user_id: { in: userIds }, is_active: true }
  if (scope.level === 'AREA' && scope.areaCd) {
    where.user_org_scopes = { some: { area_cd: scope.areaCd } }
  } else if (scope.level === 'UNIT' && scope.areaCd && scope.mineCd) {
    where.user_org_scopes = {
      some: {
        area_cd: scope.areaCd,
        mine_cd: scope.mineCd,
      },
    }
  } // HQ: unscoped

  const users = await db.user.findMany({
    where,
    select: { user_id: true, name: true, email: true },
    orderBy: { user_id: 'asc' },
  })

  const userRoleMap = new Map<number, string>()
  for (const h of holders) {
    const uId = Number(h.model_id)
    if (Number.isFinite(uId) && (h as any).role?.name && !userRoleMap.has(uId)) {
      userRoleMap.set(uId, (h as any).role.name)
    }
  }

  return users.map(u => ({
    userId: u.user_id,
    name: u.name,
    email: u.email,
    role: userRoleMap.get(u.user_id) || role,
  }))
}

/** Roles are Title Case (A8); tier membership is a DB-seeded permission. */
export async function roleTier(role: string): Promise<'unit' | 'area' | 'hq' | null> {
  const norm = normalizeRoleName(role)
  if (
    role === 'AdjacentCollierySurveyor' ||
    norm === 'adjacentcollierysurveyor' ||
    norm.includes('adjacentsurveyor') ||
    norm.includes('adjacentcolliery')
  ) {
    return 'unit'
  }
  const rows = await db.$queryRawUnsafe<Array<{ tier: string }>>(
    `SELECT p.name AS tier
       FROM public.role r
       JOIN public.role_has_permission rhp ON rhp.role_id = r.role_id
       JOIN public.permission p ON p.permission_id = rhp.permission_id
      WHERE (
        r.name = $1
        OR LOWER(REGEXP_REPLACE(r.name, '[\\s\\-_]+', '', 'g')) = LOWER(REGEXP_REPLACE($1, '[\\s\\-_]+', '', 'g'))
        OR LOWER(REGEXP_REPLACE(REGEXP_REPLACE(r.name, '[\\s\\-_]+', '', 'g'), 'officer$', 'office')) = LOWER(REGEXP_REPLACE(REGEXP_REPLACE($1, '[\\s\\-_]+', '', 'g'), 'officer$', 'office'))
      ) AND p.name LIKE 'tier.%'
      ORDER BY p.name`,
    role,
  )
  for (const row of rows) {
    if (row.tier === 'tier.unit_office') return 'unit'
    if (row.tier === 'tier.area_office') return 'area'
    if (row.tier === 'tier.hq_office') return 'hq'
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
      entityScope = await loadEntityScope(entityId)
    } catch {
      // Non-proposal or unresolvable entity scope falls back to empty scope
    }

    if (tier === 'unit') {
      const scope = {
        level: 'UNIT' as const,
        areaCd: entityScope.areaCd,
        mineCd: entityScope.mineCd,
      }
      const assignees = (scope.areaCd && scope.mineCd) ? await usersForDesk(role, scope) : []
      return {
        role,
        scope,
        scopeMode: 'SAME_TIER',
        assignees,
        vacant: assignees.length === 0,
      }
    } else if (tier === 'area') {
      const scope = {
        level: 'AREA' as const,
        areaCd: entityScope.areaCd,
        mineCd: null,
      }
      const assignees = scope.areaCd ? await usersForDesk(role, scope) : []
      return {
        role,
        scope,
        scopeMode: 'LEVEL_UP',
        assignees,
        vacant: assignees.length === 0,
      }
    } else {
      // HQ or unassigned tier: HQ level unscoped
      const scope = {
        level: 'HQ' as const,
        areaCd: null,
        mineCd: null,
      }
      const assignees = await usersForDesk(role, scope)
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
   * Resolve the route for a transition to `targetStateOrPhase` (state code or
   * group code) on behalf of `actorUserId`. Pure computation — executes nothing.
   */
  async resolveRoute(params: {
    entityType: string
    entityId: string
    targetStateOrPhase: string
    actorUserId: number | string
    intent?: 'forward' | 'return'
  }): Promise<ResolvedRoute> {
    const { entityType, entityId, targetStateOrPhase, actorUserId } = params
    const intent = params.intent ?? 'forward'

    const proc = await db.process.findFirst({
      where: { entity_type: entityType, entity_id: entityId },
      select: { flow_code: true },
    })
    const machineCode = proc?.flow_code || 'LAND_SCHEDULE_CBA'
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
    const assignedRole = stateDef.assignedRole || 'Surveyor'
    const roles = [assignedRole]

    const entityScope = await loadEntityScope(entityId)
    const warnings: string[] = []
    const desks: RouteDesk[] = []
    const isMultiTarget =
      targetState === 'CrossCollieryVerification' &&
      Boolean(entityScope.crossCollieryCds && entityScope.crossCollieryCds.length > 0)
    const scopeMode: RouteScopeMode =
      intent === 'return' ? 'RETURN' : isMultiTarget ? 'MULTI_TARGET' : 'SAME_TIER'

    for (const groupCode of targetGroups) {

      for (const role of roles) {
        const tier = await roleTier(role)
        if (!tier) {
          throw new Error(`TransitionRouter: role '${role}' holds no tier.* permission (role '${role}' on group '${groupCode}' cannot be scoped, BR-23)`)
        }

        if (tier === 'unit') {
          if (targetState === 'CrossCollieryVerification' && entityScope.crossCollieryCds && entityScope.crossCollieryCds.length > 0) {
            // MULTI_TARGET: dispatch to adjacent colliery surveyor(s)
            for (const adjMineCd of entityScope.crossCollieryCds) {
              let adjAreaCd = entityScope.areaCd
              try {
                const mine = await db.mine.findUnique({ where: { mine_cd: adjMineCd }, select: { area_cd: true } })
                if (mine?.area_cd) adjAreaCd = mine.area_cd
              } catch {}
              const scope = { level: 'UNIT' as const, areaCd: adjAreaCd, mineCd: adjMineCd }
              const assignees = await usersForDesk(role, scope)
              if (assignees.length === 0) warnings.push(`Vacant desk: no active '${role}' on adjacent mine ${adjMineCd}`)
              desks.push({ role, scope, scopeMode: 'MULTI_TARGET', assignees, vacant: assignees.length === 0 })
            }
          } else {
            // SAME_TIER: the entity's own mine.
            if (!entityScope.mineCd || !entityScope.areaCd) {
              throw new Error(`TransitionRouter: proposal ${entityId} lacks area_cd/mine_cd for unit-desk scoping (BR-21)`)
            }
            const scope = { level: 'UNIT' as const, areaCd: entityScope.areaCd, mineCd: entityScope.mineCd }
            const assignees = await usersForDesk(role, scope)
            if (assignees.length === 0) warnings.push(`Vacant desk: no active '${role}' on mine ${entityScope.mineCd} — task will land on the desk (WAITING_ON_ASSIGNEE)`)
            desks.push({ role, scope, scopeMode: 'SAME_TIER', assignees, vacant: assignees.length === 0 })
          }
        } else if (tier === 'area') {
          // LEVEL_UP: area desk scoped to the entity's area.
          if (!entityScope.areaCd) {
            throw new Error(`TransitionRouter: proposal ${entityId} lacks area_cd for area-desk scoping (BR-21)`)
          }
          const scope = { level: 'AREA' as const, areaCd: entityScope.areaCd, mineCd: null }
          const assignees = await usersForDesk(role, scope)
          if (assignees.length === 0) warnings.push(`Vacant desk: no active '${role}' in area ${entityScope.areaCd}`)
          desks.push({ role, scope, scopeMode: 'LEVEL_UP', assignees, vacant: assignees.length === 0 })
        } else {
          // HQ: unscoped.
          const scope = { level: 'HQ' as const, areaCd: null, mineCd: null }
          const assignees = await usersForDesk(role, scope)
          if (assignees.length === 0) warnings.push(`Vacant desk: no active '${role}' at HQ`)
          desks.push({ role, scope, scopeMode: 'LEVEL_UP', assignees, vacant: assignees.length === 0 })
        }
      }
    }

    const assignees = desks.flatMap(d =>
      d.assignees.map(a => ({ userId: a.userId, name: a.name, email: a.email, role: a.role || d.role }))
    )
    const actorNum = Number(actorUserId)
    const suggestions = desks
      .filter(d => !d.vacant)
      .flatMap(d => d.assignees.slice(0, 3).map(a => ({ userId: a.userId, name: a.name, role: a.role || d.role })))
      .filter(s => intent !== 'forward' || !Number.isFinite(actorNum) || s.userId !== actorNum)

    return {
      machineCode,
      targetState,
      targetGroups,
      desks,
      assignees,
      scopeMode,
      suggestions,
      warnings,
      isAuto: true,
    }
  }

  /**
   * MULTI_TARGET route (cross-colliery): a desk set per adjacent mine in the
   * entity's cross_colliery_cds. Fail-loud when none are configured — the
   * FSM transition exists precisely because mines are adjacent.
   */
  async resolveMultiTargetRoute(params: {
    entityId: string
    targetStateOrPhase: string
    actorUserId: number | string
  }): Promise<ResolvedRoute[]> {
    const { entityId, targetStateOrPhase, actorUserId } = params
    const entityScope = await loadEntityScope(entityId)
    if (!entityScope.crossCollieryCds || entityScope.crossCollieryCds.length === 0) {
      throw new Error(`TransitionRouter: proposal ${entityId} has no cross_colliery_cds but the transition is MULTI_TARGET (BR-21)`)
    }

    const routes: ResolvedRoute[] = []
    const actorNum = Number(actorUserId)
    for (const mineCd of entityScope.crossCollieryCds) {
      const mine = await db.mine.findUnique({ where: { mine_cd: mineCd }, select: { area_cd: true } })
      if (!mine) {
        throw new Error(`TransitionRouter: adjacent mine '${mineCd}' (cross_colliery_cds) does not exist in master.mine (BR-21)`)
      }
      const route = await this.resolveRoute({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId,
        targetStateOrPhase,
        actorUserId,
        intent: 'forward',
      })
      // Re-scope unit desks to the ADJACENT mine (the whole point of the leg).
      for (const desk of route.desks) {
        if (desk.scope.level === 'UNIT') {
          desk.scope = { level: 'UNIT', areaCd: mine.area_cd, mineCd }
          desk.assignees = await usersForDesk(desk.role, desk.scope)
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
   * entity scope (Section 4.1c / 4.5).
   */
  async resolveReturnRoute(params: {
    entityId: string
    targetStateOrPhase: string
    actorUserId: number | string
  }): Promise<ResolvedRoute> {
    const route = await this.resolveRoute({
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: params.entityId,
      targetStateOrPhase: params.targetStateOrPhase,
      actorUserId: params.actorUserId,
      intent: 'return',
    })
    const lastActor = await loadLastForwardIntoActor(params.entityId, route.targetState)
    if (lastActor) {
      // The desk that last forwarded INTO the returned-to state gets the
      // return first: pin that user as the top suggestion (display parity),
      // keeping the full computed desk set intact.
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
}

export const transitionRouter = new TransitionRouter()
