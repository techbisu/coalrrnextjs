import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { db } from '@/lib/db'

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
    const auth = await authorizeApi('proposal.view')
    if (!auth.success) return auth.response

    if (entityType !== CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE) {
      return NextResponse.json(
        { error: `route-preview supports entity_type '${CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}' only` },
        { status: 400 }
      )
    }

    // DB scope (BR-23): the caller must hold the proposal within scope.
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: entityId },
      select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
    })
    if (!proposal) {
      return NextResponse.json({ error: `Proposal ${entityId} not found` }, { status: 404 })
    }
    const { UserScopeService } = await import('@/core/authorization/services/UserScopeService')
    const scope = UserScopeService.buildEffectiveScope(
      await db.user_org_scope.findMany({ where: { user_id: Number(auth.user.id) } })
    )
    const inScope =
      scope.level === 'HQ' ||
      (scope.level === 'AREA' && scope.areaIds.includes(proposal.area_cd)) ||
      (scope.level === 'UNIT' && (scope.unitsByArea[proposal.area_cd] ?? []).includes(proposal.mine_cd))
    if (!inScope) {
      return NextResponse.json(
        { error: `Proposal ${entityId} is outside your org scope` },
        { status: 403 }
      )
    }

    const { TransitionRouter } = await import('@/core/workflow/services/TransitionRouter')
    const router = new TransitionRouter()

    const isReturn = transition === 'return_to_previous' || transition === 'return'
    if (isReturn) {
      // Resolve the return target phase from the group chain (same rule as POST).
      const instance = await db.process_instance.findFirst({
        where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
        select: { current_phase: true },
      })
      if (!instance) {
        return NextResponse.json({ error: 'No active workflow instance' }, { status: 404 })
      }
      const prevGroup = await db.process_step_group.findFirst({
        where: {
          required_for_transition: instance.current_phase,
          process_code: 'LAND_SCHEDULE',
          is_active: true,
        },
        select: { group_code: true },
      })
      if (!prevGroup) {
        return NextResponse.json(
          { error: 'Current phase has no previous stage in the workflow chain' },
          { status: 400 }
        )
      }
      const route = await router.resolveReturnRoute({
        entityId,
        targetStateOrPhase: prevGroup.group_code,
        actorUserId: Number(auth.user.id),
      })
      return NextResponse.json({ success: true, route: serializeRoute(route) })
    }

    // Forward preview: to the next group in the chain (transition=forward) or
    // to an explicit target state/phase (transition=<stateCode>).
    let targetStateOrPhase = transition
    if (transition === 'forward') {
      const instance = await db.process_instance.findFirst({
        where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
        select: { current_phase: true },
      })
      if (!instance) {
        return NextResponse.json({ error: 'No active workflow instance' }, { status: 404 })
      }
      const currentGroup = await db.process_step_group.findFirst({
        where: { group_code: instance.current_phase, process_code: 'LAND_SCHEDULE', is_active: true },
        select: { required_for_transition: true },
      })
      if (!currentGroup?.required_for_transition) {
        return NextResponse.json({ error: 'Current phase has no forward target' }, { status: 400 })
      }
      targetStateOrPhase = currentGroup.required_for_transition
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
