// GET /api/plots — list all plots with location & search filters
import { ok, serverError, unauthorized } from '../_lib'
import type { NextRequest } from 'next/server'
import { plotQueryService } from '@/infrastructure/di/Container'
import { getCurrentUser } from '@/lib/auth'
import { getCurrentCitizen } from '@/lib/citizen-auth'

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser()
    const citizen = user ? null : await getCurrentCitizen()

    if (!user && !citizen) {
      return unauthorized()
    }

    const { searchParams } = new URL(req.url)
    const state_lgd = searchParams.get('state_lgd') || undefined
    const district_lgd = searchParams.get('district_lgd') || undefined
    const block_lgd = searchParams.get('block_lgd') || undefined
    const mouza_lgd = searchParams.get('mouza_lgd') || undefined
    const search = searchParams.get('search') || undefined
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined

    const result = await plotQueryService.getPlots({
      userId: user?.id || citizen?.id,
      scope: user?.scope,
      state_lgd,
      district_lgd,
      block_lgd,
      mouza_lgd,
      search,
      limit,
    })

    if (result.isFailure) {
      return serverError('Failed to load plots', result.error)
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to load plots', e instanceof Error ? e.message : String(e))
  }
}
