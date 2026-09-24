import { ok, notFound, serverError, badRequest, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { getPoolDashboardUseCase, revokeContributionUseCase } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(['pool.view', 'citizen.pool.view.own'])
    if (auth.error) return auth.error

    const { id } = await params
    const result = await getPoolDashboardUseCase.execute({ poolId: id })

    if (!result.isSuccess) {
      const errMsg = String(result.error)
      if (errMsg === 'Nominee pool not found' || errMsg.includes('not found')) return notFound(errMsg)
      return serverError('Failed to load pool detail', errMsg)
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to load pool detail', e instanceof Error ? e.message : String(e))
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi('pool.revoke_contribution')
    if (auth.error) return auth.error

    const { id } = await params
    const body = await readJson<Record<string, any>>(req)
    if (!body) return badRequest('Invalid body')
    
    if (body.contribution_id) {
       await revokeContributionUseCase.execute({ 
           contribution_id: body.contribution_id, 
           reason: body.reason || 'Revoked via pool patch', 
           actor_id: auth.user.id 
       })
    }

    return ok({ message: 'Pool updated' })
  } catch (e) {
    return serverError('Failed to update pool', e instanceof Error ? e.message : String(e))
  }
}
