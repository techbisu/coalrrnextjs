import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getCurrentUser } from '@/lib/auth'
import { hasAnyRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { triggerM3ClaimsUseCase } from '@/infrastructure/di/Container'
import { runWithRequestContext } from '@/core/context/RequestContext'

type RouteContext = {
  params: Promise<{ id: string }>
}

const AUTHORIZED_ROLES = [
  'AreaLandOfficer',
  'AreaGeneralManager',
  'Admin',
  'Super Administrator',
] as const

/**
 * Validates request authorization using canonical authorizeApi or fallback role check.
 */
async function authorizeTriggerAccess() {
  const auth = await authorizeApi(['claim.trigger_m3', 'proposal.forward', '*'])
  if (auth.success) {
    return { user: auth.user, response: null }
  }

  const user = await getCurrentUser().catch(() => null)
  if (!user) {
    return {
      user: null,
      response: NextResponse.json({ error: 'Unauthorized: Authentication required' }, { status: 401 }),
    }
  }

  if (hasAnyRole(user, AUTHORIZED_ROLES) || isPrivileged(user)) {
    return { user, response: null }
  }

  return {
    user: null,
    response: NextResponse.json(
      {
        error:
          'Forbidden: Requires claim.trigger_m3 permission or authorized Area officer role (AreaLandOfficer, AreaGeneralManager, Admin)',
      },
      { status: 403 }
    ),
  }
}

/**
 * GET /api/land-acquisition/proposals/[id]/trigger-m3
 * Returns eligibility preview metrics under Contract C3 & BR-9.
 */
export async function GET(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const auth = await authorizeTriggerAccess()
  if (auth.response) return auth.response

  const user = auth.user
  const tenantId = user?.tenant_id || 'DEFAULT_TENANT'
  const userId = String(user?.id || 'system')

  return runWithRequestContext(
    {
      tenantId,
      userId,
      accessMode: 'user',
    },
    async () => {
      try {
        const { id } = await context.params
        if (!id) {
          return NextResponse.json({ error: 'Proposal ID is required' }, { status: 400 })
        }

        const previewResult = await triggerM3ClaimsUseCase.getEligibilityPreview(id)

        if (previewResult.isFailure) {
          const errorMsg = String(previewResult.error)
          if (errorMsg.includes('PROPOSAL_NOT_FOUND')) {
            return NextResponse.json({ error: errorMsg }, { status: 404 })
          }
          return NextResponse.json({ error: errorMsg }, { status: 400 })
        }

        return NextResponse.json({ data: previewResult.value }, { status: 200 })
      } catch (error: any) {
        console.error('[GET /api/land-acquisition/proposals/[id]/trigger-m3] Error:', error)
        return NextResponse.json(
          { error: 'Internal server error', message: error?.message },
          { status: 500 }
        )
      }
    }
  )
}

/**
 * POST /api/land-acquisition/proposals/[id]/trigger-m3
 * Atomically marks eligible plots as PUBLISHED, captures satellite freeze snapshot,
 * creates claims publication notice, and dispatches parallel PAF census events.
 */
export async function POST(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const auth = await authorizeTriggerAccess()
  if (auth.response) return auth.response

  const user = auth.user
  const tenantId = user?.tenant_id || 'DEFAULT_TENANT'
  const userId = String(user?.id || 'system')
  const tenantContext = {
    tenant_id: tenantId,
    user_id: userId,
    access_mode: 'user' as const,
  }

  return runWithRequestContext(
    {
      tenantId,
      userId,
      accessMode: 'user',
    },
    async () => {
      try {
        const { id } = await context.params
        if (!id) {
          return NextResponse.json({ error: 'Proposal ID is required' }, { status: 400 })
        }

        let body: any = {}
        try {
          body = await request.json()
        } catch {
          body = {}
        }

        const actor = user?.id || user?.name || 'system'

        const result = await triggerM3ClaimsUseCase.execute({
          proposal_id: id,
          actor: String(actor),
          declaration_certified: body?.declaration_certified ?? true,
          tenantId,
          tenantContext,
          userId,
        })

        if (result.isFailure) {
          const errorMsg = String(result.error)
          if (errorMsg.includes('PROPOSAL_NOT_FOUND')) {
            return NextResponse.json({ error: errorMsg }, { status: 404 })
          }
          if (
            errorMsg.includes('PROPOSAL_NOT_STATUTORILY_VESTED') ||
            errorMsg.includes('NO_ELIGIBLE_PLOTS') ||
            errorMsg.includes('NO_PLOTS_FOUND')
          ) {
            return NextResponse.json({ error: errorMsg }, { status: 400 })
          }
          return NextResponse.json({ error: errorMsg }, { status: 500 })
        }

        return NextResponse.json(
          {
            success: true,
            message: 'Claims publication created and verification tasks dispatched successfully.',
            data: result.value,
          },
          { status: 201 }
        )
      } catch (error: any) {
        console.error('[POST /api/land-acquisition/proposals/[id]/trigger-m3] Error:', error)
        return NextResponse.json(
          { error: 'Internal server error', message: error?.message },
          { status: 500 }
        )
      }
    }
  )
}
