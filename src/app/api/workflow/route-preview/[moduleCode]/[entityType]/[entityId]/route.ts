import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { WILDCARD_PERMISSION } from '@/core/config/rbac.config'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, normalizeCheckableEntityType } from '@/core/config/module-codes.config'
import { acqProposalRepository, userOrgScopeRepositoryExport } from '@/infrastructure/di/Container'
import { UserScopeService } from '@/core/authorization/services/UserScopeService'
import { TransitionRouter } from '@/core/workflow/services/TransitionRouter'
import { PAF_FAMILY_FLOW_CODE } from '@/core/workflow/flows/paf.flow'

/**
 * GET /api/workflow/route-preview/[moduleCode]/[entityType]/[entityId]
 *       ?transition=forward|return_to_previous|<stateCode>
 *
 * Section 4.3 (M2 readiness mission): the computed desks / assignees /
 * suggestions for a transition, WITHOUT executing anything. Powers the UI's
 * pre-rendered suggestion panel; display parity with what routing will do.
 *
 * BR-23: authorizeApi + DB scope (scoped proposal lookup). BR-22: typed JSON,
 * 404 for missing entity, 400 for missing transition.
 */

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ moduleCode: string; entityType: string; entityId: string }> }
) {
  try {
    const { moduleCode, entityType, entityId } = await params
    const transitionParam = req.nextUrl.searchParams.get('transition')
    const intentParam = req.nextUrl.searchParams.get('intent')?.trim().toLowerCase() ?? null
    const transition = transitionParam ?? 'forward'
    const auth = await authorizeApi([
      'proposal.view',
      'payroll.view',
      'rnr.view',
      'paf.view',
      'employment.view',
      'workflow.view',
      WILDCARD_PERMISSION,
    ])
    if (!auth.success) return auth.response

    const canonicalEntity = normalizeCheckableEntityType(entityType)
    const allowedEntities = [
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
      CHECKABLE_ENTITY_TYPES.RNR_PAYROLL,
      CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      CHECKABLE_ENTITY_TYPES.RNR_COLONY,
      CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
      CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
    ]
    if (!allowedEntities.includes(canonicalEntity as any)) {
      return NextResponse.json(
        {
          error: `route-preview supports entity_type: ${allowedEntities.join(', ')}`,
        },
        { status: 400 }
      )
    }

    let areaCd: string | null = null
    let mineCd: string | null = null

    if (canonicalEntity === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL) {
      const payroll = await db.compensation_payroll.findUnique({
        where: { id: entityId },
        include: { acq_proposal: { select: { area_cd: true, mine_cd: true } } },
      })
      if (!payroll) {
        return NextResponse.json({ error: `Compensation payroll ${entityId} not found` }, { status: 404 })
      }
      if (payroll.acq_proposal) {
        areaCd = payroll.acq_proposal.area_cd
        mineCd = payroll.acq_proposal.mine_cd
      } else if (payroll.proj_cd) {
        const pm = await db.project_mine.findFirst({
          where: { proj_cd: payroll.proj_cd },
          include: { mine: { select: { area_cd: true, mine_cd: true } } },
        })
        if (pm?.mine) {
          areaCd = pm.mine.area_cd
          mineCd = pm.mine.mine_cd
        }
      }
    } else if (canonicalEntity === CHECKABLE_ENTITY_TYPES.RNR_PAYROLL) {
      const rnr = await db.payroll?.findUnique({
        where: { id: entityId },
        include: {
          acq_proposal: { select: { area_cd: true, mine_cd: true } },
        },
      })
      if (!rnr) {
        return NextResponse.json({ error: `R&R payroll ${entityId} not found` }, { status: 404 })
      }
      if (rnr.acq_proposal) {
        areaCd = rnr.acq_proposal.area_cd
        mineCd = rnr.acq_proposal.mine_cd
      } else if (rnr.proposal_id) {
        const prop = await db.acq_proposal?.findUnique({
          where: { proposal_id: rnr.proposal_id },
          select: { area_cd: true, mine_cd: true },
        })
        if (prop) {
          areaCd = prop.area_cd
          mineCd = prop.mine_cd
        }
      }
    } else if (canonicalEntity === CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT) {
      const allotment = await db.plot_allotment?.findFirst({
        where: { allotment_id: entityId },
        include: {
          paf_family: { select: { proposal_id: true, proj_cd: true } },
        },
      })
      if (!allotment) {
        return NextResponse.json({ error: `R&R allotment ${entityId} not found` }, { status: 404 })
      }
      if (allotment.paf_family?.proposal_id) {
        const prop = await db.acq_proposal?.findUnique({
          where: { proposal_id: allotment.paf_family.proposal_id },
          select: { area_cd: true, mine_cd: true },
        })
        if (prop) {
          areaCd = prop.area_cd
          mineCd = prop.mine_cd
        }
      }
      if (!areaCd) {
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
            areaCd = pm.mine.area_cd
            mineCd = pm.mine.mine_cd
          }
        }
      }
    } else if (canonicalEntity === CHECKABLE_ENTITY_TYPES.RNR_COLONY) {
      const trimmed = entityId.trim()
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)
      const colony = await db.colony?.findFirst({
        where: isUuid
          ? { OR: [{ colony_id: trimmed }, { colony_code: trimmed.toUpperCase() }] }
          : { colony_code: { equals: trimmed, mode: 'insensitive' } },
        select: { colony_id: true, colony_code: true, proj_cd: true },
      })
      if (!colony) {
        return NextResponse.json({ error: `R&R colony ${entityId} not found` }, { status: 404 })
      }
      if (colony.proj_cd) {
        const pm = await db.project_mine?.findFirst({
          where: { proj_cd: colony.proj_cd },
          include: { mine: { select: { area_cd: true, mine_cd: true } } },
        })
        if (pm?.mine) {
          areaCd = pm.mine.area_cd
          mineCd = pm.mine.mine_cd
        }
      }
    } else if (canonicalEntity === CHECKABLE_ENTITY_TYPES.PAF_FAMILY) {
      const paf = await db.paf_family?.findUnique({
        where: { paf_id: entityId },
        select: { proposal_id: true, proj_cd: true },
      })
      if (!paf) {
        return NextResponse.json({ error: `PAF record ${entityId} not found` }, { status: 404 })
      }
      if (paf.proposal_id) {
        const prop = await db.acq_proposal?.findUnique({
          where: { proposal_id: paf.proposal_id },
          select: { area_cd: true, mine_cd: true },
        })
        if (prop) {
          areaCd = prop.area_cd
          mineCd = prop.mine_cd
        }
      } else if (paf.proj_cd) {
        const pm = await db.project_mine?.findFirst({
          where: { proj_cd: paf.proj_cd },
          include: { mine: { select: { area_cd: true, mine_cd: true } } },
        })
        if (pm?.mine) {
          areaCd = pm.mine.area_cd
          mineCd = pm.mine.mine_cd
        }
      }
    } else if (canonicalEntity === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION) {
      const app = await db.application?.findUnique({
        where: { application_id: entityId },
        select: { proj_cd: true, pool_id: true, appointment_data: true },
      })
      if (!app) {
        return NextResponse.json({ error: `Employment application ${entityId} not found` }, { status: 404 })
      }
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
          areaCd = explicitMine.area_cd
          mineCd = explicitMine.mine_cd
        }
      }
      if (
        (!areaCd || !mineCd) &&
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
            select: { area_cd: true, mine_cd: true },
          })
          if (prop?.area_cd && prop?.mine_cd) {
            areaCd = prop.area_cd
            mineCd = prop.mine_cd
          }
        }
      }
      if ((!areaCd || !mineCd) && app.proj_cd) {
        if (typeof db.project_mine?.findMany === 'function') {
          const pms = await db.project_mine.findMany({
            where: { proj_cd: app.proj_cd, mine: { is_active: true, del_ts: null } },
            orderBy: [{ is_primary: 'desc' }, { updt_ts: 'desc' }, { mine_cd: 'asc' }],
            include: { mine: { select: { area_cd: true, mine_cd: true } } },
            take: 1,
          })
          if (pms[0]?.mine) {
            areaCd = pms[0].mine.area_cd
            mineCd = pms[0].mine.mine_cd
          }
        }
        if (!areaCd || !mineCd) {
          const pm = await db.project_mine?.findFirst({
            where: { proj_cd: app.proj_cd },
            orderBy: [{ is_primary: 'desc' }, { updt_ts: 'desc' }, { mine_cd: 'asc' }],
            include: { mine: { select: { area_cd: true, mine_cd: true } } },
          })
          if (pm?.mine) {
            areaCd = pm.mine.area_cd
            mineCd = pm.mine.mine_cd
          }
        }
      }
    } else {
      // DB scope (BR-23): the caller must hold the proposal within scope.
      const proposal = await acqProposalRepository.getProposalById(entityId)
      if (!proposal) {
        return NextResponse.json({ error: `Proposal ${entityId} not found` }, { status: 404 })
      }
      areaCd = (proposal as any).areaOffice || (proposal as any).area_cd
      mineCd = (proposal as any).collieryCode || (proposal as any).mine_cd
    }

    const userScopes = await userOrgScopeRepositoryExport.getScopeHistory(auth.user.id)
    const scope = UserScopeService.buildEffectiveScope(userScopes)
    const inScope =
      isPrivileged(auth.user) ||
      scope.level === 'HQ' ||
      !areaCd ||
      (scope.level === 'AREA' && scope.areaIds.includes(areaCd)) ||
      (scope.level === 'UNIT' && (!mineCd || (scope.unitsByArea[areaCd] ?? []).includes(mineCd)))
    if (!inScope) {
      return NextResponse.json(
        { error: `Entity ${entityId} is outside your org scope` },
        { status: 403 }
      )
    }

    const router = new TransitionRouter()
    const lowerTransition = transition.trim().toLowerCase()
    const isReturn =
      intentParam === 'return' ||
      lowerTransition === 'return_to_previous' ||
      lowerTransition === 'return'

    if (isReturn) {
      const isSymbolicReturnTarget =
        !transitionParam ||
        lowerTransition === 'return_to_previous' ||
        lowerTransition === 'return' ||
        lowerTransition === 'forward'

      let target = transition.trim()
      if (isSymbolicReturnTarget) {
        const procState = await resolveCurrentProcessState(entityType, entityId, canonicalEntity)
        if (!procState.currentState) {
          return NextResponse.json({ error: 'No active workflow process' }, { status: 404 })
        }

        const { FLOWS } = await import('@/core/workflow/spine/registry')
        const flow =
          (procState.flowCode && (FLOWS as any)[procState.flowCode]) ||
          (FLOWS as any)[moduleCode] ||
          (FLOWS as any)[PAF_FAMILY_FLOW_CODE]
        const returnTrans = flow?.transitions.find(
          (t: any) =>
            t.from === procState.currentState &&
            (t.action?.toUpperCase() === 'RETURN' ||
              t.action?.toLowerCase().startsWith('return'))
        )
        target =
          returnTrans?.to ||
          (canonicalEntity === CHECKABLE_ENTITY_TYPES.PAF_FAMILY
            ? 'PAF_INTAKE'
            : canonicalEntity === CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT
            ? 'DRAFT'
            : canonicalEntity === CHECKABLE_ENTITY_TYPES.RNR_COLONY
            ? 'PENDING_APPROVAL'
            : 'DRAFTING')
      }

      const route = await router.resolveReturnRoute({
        entityId,
        targetStateOrPhase: target,
        actorUserId: Number(auth.user.id),
        entityType,
      })
      return NextResponse.json({ success: true, route: serializeRoute(route) })
    }

    // Forward / peer preview: to the next group in the chain (transition=forward) or
    // to an explicit target state/phase (transition=<stateCode>).
    let targetStateOrPhase = transition.trim()
    if (lowerTransition === 'forward') {
      const procState = await resolveCurrentProcessState(entityType, entityId, canonicalEntity)
      if (!procState.currentState) {
        return NextResponse.json({ error: 'No active workflow process' }, { status: 404 })
      }

      const { FLOWS } = await import('@/core/workflow/spine/registry')
      const flow =
        (procState.flowCode && (FLOWS as any)[procState.flowCode]) ||
        (FLOWS as any)[moduleCode] ||
        (FLOWS as any)[PAF_FAMILY_FLOW_CODE]
      const forwardCandidates = (flow?.transitions ?? []).filter(
        (t: any) =>
          t.from === procState.currentState &&
          t.to !== procState.currentState &&
          t.action?.toUpperCase() !== 'RETURN' &&
          t.action?.toUpperCase() !== 'REJECT' &&
          t.action?.toUpperCase() !== 'ESCALATE' &&
          t.action?.toUpperCase() !== 'PEER_FORWARD' &&
          t.action?.toUpperCase() !== 'REQUEST_REVIEW' &&
          !t.action?.toLowerCase().includes('reject') &&
          !t.action?.toLowerCase().startsWith('return')
      )
      const forwardTrans =
        forwardCandidates.find(
          (t: any) => t.action?.toUpperCase() === 'FORWARD' && t.metadata?.variant === 'primary'
        ) ??
        forwardCandidates.find((t: any) => t.action?.toUpperCase() === 'FORWARD') ??
        forwardCandidates.find((t: any) => t.metadata?.variant === 'primary') ??
        forwardCandidates[0]
      if (forwardTrans) {
        targetStateOrPhase = forwardTrans.to
      }

      if (!targetStateOrPhase || targetStateOrPhase.toLowerCase() === 'forward') {
        return NextResponse.json({ error: 'Current phase has no forward target' }, { status: 400 })
      }
    }

    const route = await router.resolveRoute({
      entityType,
      entityId,
      targetStateOrPhase,
      actorUserId: Number(auth.user.id),
      intent: intentParam === 'peer_forward' ? 'peer_forward' : 'forward',
    })
    return NextResponse.json({ success: true, route: serializeRoute(route) })
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('[RoutePreview] error:', message)
    return NextResponse.json({ error: 'Failed to compute route preview' }, { status: 500 })
  }
}

function serializeRoute(route: {
  machineCode: string
  targetState: string
  targetGroups: string[]
  scopeMode: string
  desks: Array<{
    role: string
    scope: { level: string; areaCd: string | null; mineCd: string | null }
    scopeMode: string
    assignees: Array<{ userId: number; name: string; email: string | null }>
    vacant: boolean
  }>
  assignees: Array<{ userId: number; name: string; email: string | null; role: string }>
  suggestions: Array<{ userId: number; name: string; role: string }>
  warnings: string[]
  isAuto: boolean
}) {
  return {
    machineCode: route.machineCode,
    targetState: route.targetState,
    targetGroups: route.targetGroups,
    scopeMode: route.scopeMode,
    desks: route.desks,
    assignees: route.assignees,
    suggestions: route.suggestions,
    warnings: route.warnings,
    isAuto: route.isAuto,
  }
}

async function resolveCurrentProcessState(
  entityType: string,
  entityId: string,
  canonicalEntity: string
): Promise<{ currentState: string | null; flowCode: string | null }> {
  const proc = await db.process.findFirst({
    where: {
      entity_type:
        canonicalEntity !== entityType ? { in: [entityType, canonicalEntity] } : entityType,
      entity_id: entityId,
    },
  })
  if (proc) {
    return { currentState: proc.state, flowCode: proc.flow_code }
  }
  if (canonicalEntity === CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT) {
    const allotment = await db.plot_allotment?.findFirst({
      where: { allotment_id: entityId },
      select: { status: true },
    })
    if (allotment?.status) {
      return {
        currentState: allotment.status.toUpperCase(),
        flowCode: MODULE_CODES.RNR_ALLOTMENT,
      }
    }
  }
  if (canonicalEntity === CHECKABLE_ENTITY_TYPES.RNR_COLONY) {
    const trimmed = entityId.trim()
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)
    const colony = await db.colony?.findFirst({
      where: isUuid
        ? { OR: [{ colony_id: trimmed }, { colony_code: trimmed.toUpperCase() }] }
        : { colony_code: { equals: trimmed, mode: 'insensitive' } },
      select: { colony_id: true, colony_code: true, status: true },
    })
    if (colony) {
      const colProc = await db.process.findFirst({
        where: {
          entity_type: { in: [CHECKABLE_ENTITY_TYPES.RNR_COLONY, 'RNR_COLONY'] },
          entity_id: { in: [colony.colony_id, colony.colony_code] },
        },
      })
      if (colProc) {
        return { currentState: colProc.state, flowCode: colProc.flow_code }
      }
      if (colony.status) {
        return {
          currentState: colony.status.toUpperCase(),
          flowCode: MODULE_CODES.RNR_COLONY,
        }
      }
    }
  }
  if (canonicalEntity === CHECKABLE_ENTITY_TYPES.PAF_FAMILY) {
    const paf = await db.paf_family.findUnique({
      where: { paf_id: entityId },
      select: { census_state: true },
    })
    if (paf?.census_state) {
      return {
        currentState: paf.census_state.startsWith('PAF_')
          ? paf.census_state
          : `PAF_${paf.census_state}`,
        flowCode: PAF_FAMILY_FLOW_CODE,
      }
    }
  }
  if (canonicalEntity === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION) {
    const app = await db.application?.findUnique({
      where: { application_id: entityId },
      select: { state: true },
    })
    if (app?.state) {
      return {
        currentState: app.state.toUpperCase(),
        flowCode: MODULE_CODES.EMPLOYMENT_APP,
      }
    }
  }
  return { currentState: null, flowCode: null }
}
