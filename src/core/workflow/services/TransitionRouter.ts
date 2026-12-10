import 'server-only'
import { db } from '@/lib/db'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES } from '@/core/config/rbac.config'
import { PAF_FAMILY_FLOW_CODE } from '@/core/workflow/flows/paf.flow'
import {
  ROUTING_TIERS,
  CANONICAL_OPERATIONAL_ROLES,
  resolveTierForRole,
  resolveCanonicalRoleTitle,
  normalizeRoleKey,
  isPeerTransition,
  isLevelUpTransition,
  isMultiTargetState,
  ROUTING_PATTERNS,
} from '@/core/config/workflow-mapping.config'

/**
 * TransitionRouter — Section 4.1 (M2 readiness mission, flexible forward/return/peer).
 *
 * Pure DB-derived route computation for a transition target state:
 *   desks      = assigned role of the target state (and parallel desks).
 *   scopeMode  = SAME_TIER | LEVEL_UP | MULTI_TARGET | RETURN
 *   assignees  = users holding the desk role within the desk's scope, joined
 *                through user_org_scopes (BR-23).
 *   suggestions= ranked assignee list (UI pre-population; display parity).
 *
 * Scope derivation:
 *   same-tier   → entity's own mine/area (from the entity row or peer forward).
 *   level-up    → desk's tier permission defines the scope: area desks scope to
 *                 the entity's area; HQ desks are unscoped.
 *   MULTI_TARGET→ cross_colliery: all mines in the entity's cross_colliery_cds —
 *                 a desk per mine scoped to adjacent mine_cd and area_cd.
 *   RETURN      → target desk of the returned-to phase, scoped from the
 *                 timeline's last forward-INTO actor when upstream, else entity scope.
 *   VACANT desk → no users hold the role in scope: the desk ships with zero
 *                 assignees and `vacant: true` — task lands on the desk itself,
 *                 surfaced as WAITING_ON_ASSIGNEE (never strands).
 *
 * Fail-loud (BR-21): unresolvable machines/states/roles throw with named
 * fields; zero raw SQL ($queryRawUnsafe eliminated per DEC-2).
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
    if (app?.proj_cd) {
      // 1. Prefer explicit unit/mine linkage recorded in appointment_data (or proposal_details once M114 lands)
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

      // 2. Otherwise resolve from the originating pool contribution's land acquisition proposal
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

      // 3. Deterministic project_mine lookup (primary mine first, then most recently updated)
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
    throw new Error(`TransitionRouter: Employment application ${entityId} not found (entity_id)`)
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
  // The most recent move INTO the target state (or into the phase group that
  // maps to it) defines the desk the proposal returned FROM last time.
  const hit = events.find((e) => e.to_phase === targetState || e.to_phase != null)
  if (!hit?.actor_user_id) return null
  return { userId: Number(hit.actor_user_id), role: hit.actor_role ?? null }
}

export function normalizeRoleName(str: string): string {
  return normalizeRoleKey(str)
}

export async function usersForDesk(
  role: string,
  scope: RouteDesk['scope'],
): Promise<RouteDesk['assignees']> {
  const canonicalTitle = resolveCanonicalRoleTitle(role)
  let matchingRoleNames = [role]
  if (canonicalTitle && canonicalTitle !== role) {
    matchingRoleNames.push(canonicalTitle)
  }

  // Add all known aliases from workflow mapping
  const roleDef = CANONICAL_OPERATIONAL_ROLES.find(r => r.canonicalRole === canonicalTitle)
  if (roleDef?.aliases) {
    matchingRoleNames = Array.from(new Set([...matchingRoleNames, ...roleDef.aliases]))
  }

  // Also include backward-compatible surveyor / unit matching
  if (
    role === 'AdjacentCollierySurveyor' ||
    role === 'Surveyor' ||
    canonicalTitle === ROLE_NAMES.UNIT_SURVEYOR
  ) {
    matchingRoleNames = Array.from(
      new Set([
        ...matchingRoleNames,
        ROLE_NAMES.UNIT_SURVEYOR,
        'Surveyor',
        'Unit Surveyor',
        'Colliery Surveyor',
        'AdjacentCollierySurveyor',
        'Adjacent Colliery Surveyor',
      ])
    )
  } else if (
    role === 'Colliery Manager' ||
    role === 'CollieryManager' ||
    canonicalTitle === ROLE_NAMES.COLLIERY_MANAGER ||
    role === 'Project Agent' ||
    canonicalTitle === ROLE_NAMES.PROJECT_AGENT
  ) {
    matchingRoleNames = Array.from(
      new Set([
        ...matchingRoleNames,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.PROJECT_AGENT,
        'Colliery Manager',
        'CollieryManager',
        'Project Agent',
        'ProjectAgent',
      ])
    )
  } else if (
    role === 'UnitOffice' ||
    role === 'Unit Office' ||
    canonicalTitle === 'Unit Office' ||
    canonicalTitle === 'UnitOffice'
  ) {
    matchingRoleNames = Array.from(
      new Set([
        ...matchingRoleNames,
        ROLE_NAMES.UNIT_SURVEYOR,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.PROJECT_AGENT,
        ROLE_NAMES.LAND_CLERK,
        'Surveyor',
        'Unit Surveyor',
        'Colliery Surveyor',
        'AdjacentCollierySurveyor',
        'Adjacent Colliery Surveyor',
        'UnitOffice',
        'Unit Office',
        'Unit Officer',
        'Colliery Manager',
        'Project Agent',
      ])
    )
  }

  try {
    if (db.role?.findMany) {
      const tierLevel = resolveTierForRole(role)
      const tierPerm =
        tierLevel === 'unit'
          ? ROUTING_TIERS.UNIT
          : tierLevel === 'area'
            ? ROUTING_TIERS.AREA
            : tierLevel === 'hq'
              ? ROUTING_TIERS.HQ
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
          matchingRoleNames = Array.from(new Set([...matchingRoleNames, ...tierRoleNames]))
        }
      }
    }
  } catch (error) {
    console.error('TransitionRouter: usersForDesk tier role lookup failed', {
      role,
      scope,
      error,
    })
    throw error
  }

  // model_has_role is polymorphic (no direct user back-relation): resolve holders
  // from the role side first, then scope-filter the user rows.
  let holders = await db.model_has_role.findMany({
    where: {
      model_type: 'user',
      role: {
        name: { in: matchingRoleNames, mode: 'insensitive' },
      },
    },
    select: { model_id: true, role: { select: { name: true } } },
  })

  if (holders.length === 0 && matchingRoleNames.length > 1) {
    for (const rName of matchingRoleNames) {
      const h = await db.model_has_role.findMany({
        where: { model_type: 'user', role: { name: { equals: rName, mode: 'insensitive' } } },
        select: { model_id: true, role: { select: { name: true } } },
      })
      if (h.length > 0) {
        holders = [...holders, ...h]
      }
    }
  }

  const userIds = holders.map(h => Number(h.model_id)).filter(n => Number.isFinite(n))

  const where: Record<string, unknown> = { is_active: true }
  // Only filter by user_id if we have role holders; otherwise return all active users
  // within scope so the desk is never blank (role fallback applied in mapping below).
  if (userIds.length > 0) {
    where.user_id = { in: userIds }
  }
  if (scope.level === 'AREA' && scope.areaCd) {
    where.user_org_scopes = { some: { area_cd: scope.areaCd } }
  } else if (scope.level === 'UNIT') {
    // Unit-level visibility: show all users with matching roles in the same area
    // (any mine), so unit users can see peers across mines and area-level officers
    // are shown via separate AREA-scope desks.
    if (scope.areaCd) {
      where.user_org_scopes = { some: { area_cd: scope.areaCd } }
    } else if (scope.mineCd) {
      where.user_org_scopes = { some: { mine_cd: scope.mineCd } }
    }
  } // HQ: unscoped enterprise-wide

  let users = await db.user.findMany({
    where,
    select: { user_id: true, name: true, email: true },
    orderBy: { user_id: 'asc' },
  })

  // Fallback: if org-scoped lookup returned nothing, show all active users
  // with matching roles so the desk is never blank (user scope visibility).
  if (users.length === 0 && scope.level !== 'HQ') {
    users = await db.user.findMany({
      where: { user_id: { in: userIds }, is_active: true },
      select: { user_id: true, name: true, email: true },
      orderBy: { user_id: 'asc' },
    })
  }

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
    role: userRoleMap.get(u.user_id) || canonicalTitle || role,
  }))
}

/**
 * Roles are Title Case; tier membership is resolved from workflow configuration
 * or queried cleanly via Prisma relation queries (zero raw SQL per DEC-2).
 */
export async function roleTier(role: string): Promise<'unit' | 'area' | 'hq' | null> {
  // First, check single typed workflow mapping configuration
  const mapped = resolveTierForRole(role)
  if (mapped) {
    return mapped
  }

  // Second, query Prisma model relations without raw SQL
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
        if (pName === ROUTING_TIERS.UNIT) return 'unit'
        if (pName === ROUTING_TIERS.AREA) return 'area'
        if (pName === ROUTING_TIERS.HQ) return 'hq'
      }
    }
  } catch (error) {
    console.error('TransitionRouter: roleTier lookup failed', { role, error })
    throw error
  }

  return null
}

/**
 * Resolve the tier of the actor (user) initiating the transition.
 * Looks up the actor's assigned roles via model_has_role and returns the
 * highest precedence tier found (hq > area > unit). Defaults to 'unit'.
 */
export async function actorTier(actorUserId: number | string): Promise<'unit' | 'area' | 'hq'> {
  const numericId = Number(actorUserId)
  if (!Number.isFinite(numericId)) return 'unit'
  try {
    const holdings = await db.model_has_role.findMany({
      where: { model_type: 'user', model_id: String(numericId) },
      select: { role: { select: { name: true } } },
    })
    let best: 'unit' | 'area' | 'hq' = 'unit'
    const rank: Record<'unit' | 'area' | 'hq', number> = { unit: 0, area: 1, hq: 2 }
    for (const h of holdings) {
      const t = await roleTier(h.role.name)
      if (t && rank[t] > rank[best]) best = t
    }
    return best
  } catch {
    return 'unit'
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
      // Non-proposal or unresolvable entity scope falls back to empty scope
      console.warn('TransitionRouter: resolveDeskForRole could not resolve entityScope; falling back to empty scope', {
        role,
        entityId,
        entityType: params.entityType,
        error: error instanceof Error ? error.message : String(error),
      })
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
    intent?: 'forward' | 'return' | 'peer_forward'
    action?: string
  }): Promise<ResolvedRoute> {
    const { entityType, entityId, targetStateOrPhase, actorUserId } = params
    const intent = params.intent ?? 'forward'
    const action = params.action ?? ''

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
    const assignedRole = stateDef.assignedRole || 'Surveyor'
    const roles = [assignedRole]

    const entityScope = await loadEntityScope(entityId, entityType)
    const warnings: string[] = []
    const desks: RouteDesk[] = []

    // Actor's own org scope — used as fallback for cross-colliery scoping
    const actorNumId = Number(actorUserId)
    const actorScope = Number.isFinite(actorNumId)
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
    const scopeMode: RouteScopeMode =
      intent === 'return' ? 'RETURN' : isMultiTarget ? 'MULTI_TARGET' : 'SAME_TIER'

    for (const groupCode of targetGroups) {
      for (const role of roles) {
        const tier = await roleTier(role)
        if (!tier) {
          throw new Error(
            `TransitionRouter: role '${role}' holds no tier.* permission (role '${role}' on group '${groupCode}' cannot be scoped, BR-23)`
          )
        }

        if (tier === 'unit') {
          // Cross-Colliery Verification desk scoping depends on actor tier:
          //  - Unit-level actor forwards → unit-level cross-colliery users (adjacent mine surveyors)
          //  - Area/HQ-level actor forwards → area-level cross-colliery officers (adjacent area ALDO/GM)
          const actorT = await actorTier(actorUserId)
          const isCrossColliery = targetState === 'CROSS_COLLIERY_VERIFICATION'
          const effectiveRole = isCrossColliery && (actorT === 'area' || actorT === 'hq')
            ? ROLE_NAMES.AREA_LAND_OFFICER
            : role
          if (isMultiTarget) {
            // MULTI_TARGET: dispatch to adjacent colliery desks
            // Collect unique adjacent area codes (multiple mines may share one area).
            const adjAreaCds = new Set<string>()
            const actorT = await actorTier(actorUserId)
            const actorAreaCd = actorScope?.area_cd ?? null
            const entityAreaCd = entityScope.areaCd ?? null

            for (const adjMineCd of entityScope.crossCollieryCds ?? []) {
              let adjAreaCd = entityAreaCd
              try {
                const mine = db.mine?.findUnique
                  ? await db.mine.findUnique({ where: { mine_cd: adjMineCd }, select: { area_cd: true } })
                  : null
                if (mine?.area_cd) adjAreaCd = mine.area_cd
              } catch (error) {
                console.error('TransitionRouter: adjacent mine area lookup failed; falling back to entity areaCd', {
                  entityId,
                  adjMineCd,
                  fallbackAreaCd: entityAreaCd,
                  error,
                })
              }
              if (adjAreaCd) adjAreaCds.add(adjAreaCd)
            }
            // Always include actor's own area and entity's own area as fallback
            if (actorAreaCd) adjAreaCds.add(actorAreaCd)
            if (entityAreaCd) adjAreaCds.add(entityAreaCd)

            if (actorT === 'area' || actorT === 'hq') {
              // Area-level: show BOTH area-level officers (adjacent areas)
              // AND unit-level surveyors (adjacent mines) so the Cross Area GM
              // can forward to either level for advisory review.
              for (const adjAreaCd of adjAreaCds) {
                const scope = { level: 'AREA' as const, areaCd: adjAreaCd, mineCd: null }
                const assignees = await usersForDesk(ROLE_NAMES.AREA_LAND_OFFICER, scope)
                if (assignees.length === 0) warnings.push(`Vacant desk: no active 'AREA_LAND_OFFICER' in adjacent area ${adjAreaCd}`)
                desks.push({ role: ROLE_NAMES.AREA_LAND_OFFICER, scope, scopeMode: 'MULTI_TARGET', assignees, vacant: assignees.length === 0 })
              }
              // Also surface unit-level surveyors from adjacent mines as fallback desks
              const mineCds = [...(entityScope.crossCollieryCds ?? []), ...(entityScope.mineCd ? [entityScope.mineCd] : [])]
              for (const adjMineCd of mineCds) {
                let adjAreaCd = entityAreaCd
                try {
                  const mine = db.mine?.findUnique
                    ? await db.mine.findUnique({ where: { mine_cd: adjMineCd }, select: { area_cd: true } })
                    : null
                  if (mine?.area_cd) adjAreaCd = mine.area_cd
                } catch (error) {
                  console.error('TransitionRouter: adjacent mine area lookup failed; falling back to entity areaCd', {
                    entityId,
                    adjMineCd,
                    fallbackAreaCd: entityAreaCd,
                    error,
                  })
                }
                const scope = { level: 'UNIT' as const, areaCd: adjAreaCd ?? null, mineCd: adjMineCd }
                const assignees = await usersForDesk(ROLE_NAMES.UNIT_SURVEYOR, scope)
                if (assignees.length === 0) warnings.push(`Vacant desk: no active 'UNIT_SURVEYOR' on mine ${adjMineCd}`)
                desks.push({ role: ROLE_NAMES.UNIT_SURVEYOR, scope, scopeMode: 'MULTI_TARGET', assignees, vacant: assignees.length === 0 })
              }
            } else {
              // Unit-level at Cross-Colliery Verification: show BOTH
              // unit-level surveyors (adjacent mines) AND area-level officers
              // (adjacent areas + own area) so unit users can forward upward.
              const mineCds = [...(entityScope.crossCollieryCds ?? []), ...(entityScope.mineCd ? [entityScope.mineCd] : [])]
              for (const adjMineCd of mineCds) {
                let adjAreaCd = entityAreaCd
                try {
                  const mine = db.mine?.findUnique
                    ? await db.mine.findUnique({ where: { mine_cd: adjMineCd }, select: { area_cd: true } })
                    : null
                  if (mine?.area_cd) adjAreaCd = mine.area_cd
                } catch (error) {
                  console.error('TransitionRouter: adjacent mine area lookup failed; falling back to entity areaCd', {
                    entityId,
                    adjMineCd,
                    fallbackAreaCd: entityAreaCd,
                    error,
                  })
                }
                const scope = { level: 'UNIT' as const, areaCd: adjAreaCd ?? null, mineCd: adjMineCd }
                const assignees = await usersForDesk(effectiveRole, scope)
                if (assignees.length === 0) warnings.push(`Vacant desk: no active '${effectiveRole}' on mine ${adjMineCd}`)
                desks.push({ role: effectiveRole, scope, scopeMode: 'MULTI_TARGET', assignees, vacant: assignees.length === 0 })
              }
              // Also surface area-level officers from adjacent areas + own area
              const unitAdjAreaCds = new Set<string>()
              for (const adjMineCd of entityScope.crossCollieryCds ?? []) {
                let adjAreaCd = entityAreaCd
                try {
                  const mine = db.mine?.findUnique
                    ? await db.mine.findUnique({ where: { mine_cd: adjMineCd }, select: { area_cd: true } })
                    : null
                  if (mine?.area_cd) adjAreaCd = mine.area_cd
                } catch (error) {
                  console.error('TransitionRouter: adjacent mine area lookup failed; falling back to entity areaCd', {
                    entityId,
                    adjMineCd,
                    fallbackAreaCd: entityAreaCd,
                    error,
                  })
                }
                if (adjAreaCd) unitAdjAreaCds.add(adjAreaCd)
              }
              if (entityAreaCd) unitAdjAreaCds.add(entityAreaCd)
              for (const adjAreaCd of unitAdjAreaCds) {
                const scope = { level: 'AREA' as const, areaCd: adjAreaCd, mineCd: null }
                const assignees = await usersForDesk(ROLE_NAMES.AREA_LAND_OFFICER, scope)
                if (assignees.length === 0) warnings.push(`Vacant desk: no active 'AREA_LAND_OFFICER' in area ${adjAreaCd}`)
                desks.push({ role: ROLE_NAMES.AREA_LAND_OFFICER, scope, scopeMode: 'MULTI_TARGET', assignees, vacant: assignees.length === 0 })
              }
              // Fallback: if no desks were created at all (no crossCollieryCds, no mineCd,
              // no areaCd), create a fallback desk so the user list is not empty for unit users.
              if (desks.length === 0) {
                const fallbackScope = { level: 'UNIT' as const, areaCd: entityAreaCd ?? null, mineCd: entityScope.mineCd ?? null }
                const assignees = await usersForDesk(effectiveRole, fallbackScope)
                desks.push({ role: effectiveRole, scope: fallbackScope, scopeMode: 'MULTI_TARGET', assignees, vacant: assignees.length === 0 })
              }
            }
          } else {
            // SAME_TIER: the entity's own mine. Gracefully handle missing
            // area_cd/mine_cd instead of crashing — return an empty desk.
            if (!entityScope.mineCd || !entityScope.areaCd) {
              desks.push({
                role,
                scope: { level: 'UNIT' as const, areaCd: null, mineCd: null },
                scopeMode: 'SAME_TIER',
                assignees: [],
                vacant: true,
              })
              break
            }
            const scope = { level: 'UNIT' as const, areaCd: entityScope.areaCd, mineCd: entityScope.mineCd }
            const assignees = await usersForDesk(role, scope)
            if (assignees.length === 0) {
              warnings.push(
                `Vacant desk: no active '${role}' on mine ${entityScope.mineCd} — task will land on the desk (WAITING_ON_ASSIGNEE)`
              )
            }
            desks.push({ role, scope, scopeMode: 'SAME_TIER', assignees, vacant: assignees.length === 0 })
          }
        } else if (tier === 'area') {
          // LEVEL_UP if coming from unit; SAME_TIER if peer forward within area.
          // Cross-Colliery Verification: scope to adjacent areas/mines from
          // cross_colliery_cds PLUS the actor's own area AND the entity's own area
          // so that advisory forward always shows at least one desk.
          const isFromCrossColliery = proc?.state
            ? String(proc.state).toUpperCase() === 'CROSS_COLLIERY_VERIFICATION'
            : false
          const actorAreaCd = actorScope?.area_cd ?? null
          const entityAreaCd = entityScope.areaCd ?? null

          const adjAreaCds = new Set<string>()
          // Collect adjacent areas from cross_colliery_cds mines
          for (const adjMineCd of entityScope.crossCollieryCds ?? []) {
            let adjAreaCd = entityAreaCd
            try {
              const mine = db.mine?.findUnique
                ? await db.mine.findUnique({ where: { mine_cd: adjMineCd }, select: { area_cd: true } })
                : null
              if (mine?.area_cd) adjAreaCd = mine.area_cd
            } catch (error) {
              console.error('TransitionRouter: adjacent mine area lookup failed; falling back to entity areaCd', {
                entityId,
                adjMineCd,
                fallbackAreaCd: entityAreaCd,
                error,
              })
            }
            if (adjAreaCd) adjAreaCds.add(adjAreaCd)
          }
          // Always include actor's own area and entity's own area as fallback
          if (actorAreaCd) adjAreaCds.add(actorAreaCd)
          if (entityAreaCd) adjAreaCds.add(entityAreaCd)

          if (isFromCrossColliery && adjAreaCds.size > 0) {
            // Area-level desks: one per adjacent area + actor's own area + entity's own area
            for (const adjAreaCd of adjAreaCds) {
              const scope = { level: 'AREA' as const, areaCd: adjAreaCd, mineCd: null }
              const assignees = await usersForDesk(role, scope)
              if (assignees.length === 0) warnings.push(`Vacant desk: no active '${role}' in area ${adjAreaCd}`)
              desks.push({ role, scope, scopeMode: 'MULTI_TARGET', assignees, vacant: assignees.length === 0 })
            }
            // Unit-level desks: one per adjacent mine (fallback for Cross Area GM)
            const mineCds = [...entityScope.crossCollieryCds, ...(entityScope.mineCd ? [entityScope.mineCd] : [])]
            for (const adjMineCd of mineCds) {
              let adjAreaCd = entityAreaCd
              try {
                const mine = db.mine?.findUnique
                  ? await db.mine.findUnique({ where: { mine_cd: adjMineCd }, select: { area_cd: true } })
                  : null
                if (mine?.area_cd) adjAreaCd = mine.area_cd
              } catch (error) {
                console.error('TransitionRouter: adjacent mine area lookup failed; falling back to entity areaCd', {
                  entityId,
                  adjMineCd,
                  fallbackAreaCd: entityAreaCd,
                  error,
                })
              }
              const scope = { level: 'UNIT' as const, areaCd: adjAreaCd ?? null, mineCd: adjMineCd }
              const assignees = await usersForDesk(ROLE_NAMES.UNIT_SURVEYOR, scope)
              if (assignees.length === 0) warnings.push(`Vacant desk: no active 'UNIT_SURVEYOR' on mine ${adjMineCd}`)
              desks.push({ role: ROLE_NAMES.UNIT_SURVEYOR, scope, scopeMode: 'MULTI_TARGET', assignees, vacant: assignees.length === 0 })
            }
          } else {
            // SAME_TIER scoping: entity's own area. Gracefully handle missing
            // area_cd instead of crashing — return an empty desk so the UI
            // can display "no users available" rather than a 500 error.
            if (!entityAreaCd) {
              desks.push({
                role,
                scope: { level: 'AREA' as const, areaCd: null, mineCd: null },
                scopeMode: 'SAME_TIER',
                assignees: [],
                vacant: true,
              })
              break
            }
            const deskScopeMode: RouteScopeMode = isPeer ? 'SAME_TIER' : 'LEVEL_UP'
            const scope = { level: 'AREA' as const, areaCd: entityAreaCd, mineCd: null }
            const assignees = await usersForDesk(role, scope)
            if (assignees.length === 0) warnings.push(`Vacant desk: no active '${role}' in area ${entityAreaCd}`)
            desks.push({ role, scope, scopeMode: deskScopeMode, assignees, vacant: assignees.length === 0 })
          }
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

export const transitionRouter = new TransitionRouter()
