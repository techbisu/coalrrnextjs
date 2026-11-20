import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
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
    const transition = req.nextUrl.searchParams.get('transition') ?? 'forward'
    const auth = await authorizeApi(['proposal.view', 'payroll.view', 'rnr.view', 'paf.view', 'employment.view'])
    if (!auth.success) return auth.response

    const canonicalEntity = normalizeCheckableEntityType(entityType)
    const allowedEntities = [
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
      CHECKABLE_ENTITY_TYPES.RNR_PAYROLL,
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
        select: { proj_cd: true },
      })
      if (!app) {
        return NextResponse.json({ error: `Employment application ${entityId} not found` }, { status: 404 })
      }
      if (app.proj_cd) {
        const pm = await db.project_mine?.findFirst({
          where: { proj_cd: app.proj_cd },
          include: { mine: { select: { area_cd: true, mine_cd: true } } },
        })
        if (pm?.mine) {
          areaCd = pm.mine.area_cd
          mineCd = pm.mine.mine_cd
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

    const isReturn = transition === 'return_to_previous' || transition === 'return'
    if (isReturn) {
      let currentState: string | null = null
      let flowCode: string | null = null

      const proc = await db.process.findFirst({
        where: { entity_type: entityType, entity_id: entityId },
      })
      if (proc) {
        currentState = proc.state
        flowCode = proc.flow_code
      } else if (canonicalEntity === CHECKABLE_ENTITY_TYPES.PAF_FAMILY) {
        const paf = await db.paf_family.findUnique({
          where: { paf_id: entityId },
          select: { census_state: true },
        })
        if (paf?.census_state) {
          currentState = paf.census_state.startsWith('PAF_')
            ? paf.census_state
            : `PAF_${paf.census_state}`
          flowCode = PAF_FAMILY_FLOW_CODE
        }
      }

      if (!currentState) {
        return NextResponse.json({ error: 'No active workflow process' }, { status: 404 })
      }

      const { FLOWS } = await import('@/core/workflow/spine/registry')
      const flow = (flowCode && (FLOWS as any)[flowCode]) || (FLOWS as any)[moduleCode] || (FLOWS as any)[PAF_FAMILY_FLOW_CODE]
      const returnTrans = flow?.transitions.find((t: any) => t.from === currentState && t.action === 'RETURN')
      const target = returnTrans?.to || (canonicalEntity === CHECKABLE_ENTITY_TYPES.PAF_FAMILY ? 'PAF_INTAKE' : 'Drafting')
      const route = await router.resolveReturnRoute({
        entityId,
        targetStateOrPhase: target,
        actorUserId: Number(auth.user.id),
        entityType,
      })
      return NextResponse.json({ success: true, route: serializeRoute(route) })
    }

    // Forward preview: to the next group in the chain (transition=forward) or
    // to an explicit target state/phase (transition=<stateCode>).
    let targetStateOrPhase = transition
    if (transition === 'forward') {
      let currentState: string | null = null
      let flowCode: string | null = null

      const proc = await db.process.findFirst({
        where: { entity_type: entityType, entity_id: entityId },
      })
      if (proc) {
        currentState = proc.state
        flowCode = proc.flow_code
      } else if (canonicalEntity === CHECKABLE_ENTITY_TYPES.PAF_FAMILY) {
        const paf = await db.paf_family.findUnique({
          where: { paf_id: entityId },
          select: { census_state: true },
        })
        if (paf?.census_state) {
          currentState = paf.census_state.startsWith('PAF_')
            ? paf.census_state
            : `PAF_${paf.census_state}`
          flowCode = PAF_FAMILY_FLOW_CODE
        }
      }

      if (!currentState) {
        return NextResponse.json({ error: 'No active workflow process' }, { status: 404 })
      }

      const { FLOWS } = await import('@/core/workflow/spine/registry')
      const flow = (flowCode && (FLOWS as any)[flowCode]) || (FLOWS as any)[moduleCode] || (FLOWS as any)[PAF_FAMILY_FLOW_CODE]
      const forwardTrans = flow?.transitions.find(
        (t: any) =>
          t.from === currentState &&
          t.action !== 'RETURN' &&
          t.action !== 'REJECT' &&
          !t.action.toLowerCase().includes('reject')
      )
      if (forwardTrans) {
        targetStateOrPhase = forwardTrans.to
      }

      if (!targetStateOrPhase || targetStateOrPhase === 'forward') {
        return NextResponse.json({ error: 'Current phase has no forward target' }, { status: 400 })
      }
    }

    const route = await router.resolveRoute({
      entityType,
      entityId,
      targetStateOrPhase,
      actorUserId: Number(auth.user.id),
      intent: 'forward',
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
