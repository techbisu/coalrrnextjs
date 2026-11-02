import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, normalizeCheckableEntityType } from '@/core/config/module-codes.config'
import { acqProposalRepository, userOrgScopeRepositoryExport } from '@/infrastructure/di/Container'
import { UserScopeService } from '@/core/authorization/services/UserScopeService'
import { TransitionRouter } from '@/core/workflow/services/TransitionRouter'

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

    const canonicalEntity = normalizeCheckableEntityType(entityType)
    if (canonicalEntity !== CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE) {
      return NextResponse.json(
        { error: `route-preview supports entity_type '${CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}' only` },
        { status: 400 }
      )
    }

    // DB scope (BR-23): the caller must hold the proposal within scope.
    const proposal = await acqProposalRepository.getProposalById(entityId)
    if (!proposal) {
      return NextResponse.json({ error: `Proposal ${entityId} not found` }, { status: 404 })
    }
    const userScopes = await userOrgScopeRepositoryExport.getScopeHistory(auth.user.id)
    const scope = UserScopeService.buildEffectiveScope(userScopes)
    const areaCd = (proposal as any).areaOffice || (proposal as any).area_cd
    const mineCd = (proposal as any).collieryCode || (proposal as any).mine_cd
    const inScope =
      scope.level === 'HQ' ||
      (scope.level === 'AREA' && scope.areaIds.includes(areaCd)) ||
      (scope.level === 'UNIT' && (scope.unitsByArea[areaCd] ?? []).includes(mineCd))
    if (!inScope) {
      return NextResponse.json(
        { error: `Proposal ${entityId} is outside your org scope` },
        { status: 403 }
      )
    }

    const router = new TransitionRouter()

    const isReturn = transition === 'return_to_previous' || transition === 'return'
    if (isReturn) {
      const proc = await db.process.findFirst({
        where: { entity_type: entityType, entity_id: entityId },
      })
      if (!proc) {
        return NextResponse.json({ error: 'No active workflow process' }, { status: 404 })
      }
      const { FLOWS } = await import('@/core/workflow/spine/registry')
      const flow = FLOWS[proc.flow_code] || FLOWS[moduleCode]
      const returnTrans = flow?.transitions.find((t: any) => t.from === proc.state && t.action === 'RETURN')
      const target = returnTrans?.to || 'Drafting'
      const route = await router.resolveReturnRoute({
        entityId,
        targetStateOrPhase: target,
        actorUserId: Number(auth.user.id),
      })
      return NextResponse.json({ success: true, route: serializeRoute(route) })
    }

    // Forward preview: to the next group in the chain (transition=forward) or
    // to an explicit target state/phase (transition=<stateCode>).
    let targetStateOrPhase = transition
    if (transition === 'forward') {
      const proc = await db.process.findFirst({
        where: { entity_type: entityType, entity_id: entityId },
      })
      if (!proc) {
        return NextResponse.json({ error: 'No active workflow process' }, { status: 404 })
      }
      const { FLOWS } = await import('@/core/workflow/spine/registry')
      const flow = FLOWS[proc.flow_code] || FLOWS[moduleCode]
      const forwardTrans = flow?.transitions.find((t: any) => t.from === proc.state && t.action !== 'RETURN')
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
