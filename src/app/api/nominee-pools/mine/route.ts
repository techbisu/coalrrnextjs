import { ok, notFound, serverError } from '../../_lib'
import type { NextRequest } from 'next/server'
import { getPoolDashboardUseCase } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['citizen.pool.view.own', 'pool.view.own', 'pool.view'])
    if (!auth.success) return auth.response

    const panHash = (auth.user as any).pan_hash || (auth.user as any).pan || auth.user.id
    
    const result = await getPoolDashboardUseCase.execute({ nomineePan: panHash })

    if (!result.isSuccess) {
      return notFound('No nominee pool found for this account')
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to load my pool', e instanceof Error ? e.message : String(e))
  }
}
