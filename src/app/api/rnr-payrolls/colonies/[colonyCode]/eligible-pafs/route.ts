// GET /api/rnr-payrolls/colonies/[colonyCode]/eligible-pafs — Get displaced PAFs eligible for plot allotment
import { ok, notFound, badRequest, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getEligibleColonyPafsUseCase } from '@/infrastructure/di/Container'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ colonyCode: string }> }
) {
  try {
    const auth = await authorizeApi(['rnr.view', 'colony.view', 'possession.view', 'admin', '*'])
    if (!auth.success) return auth.response

    const { colonyCode } = await params
    if (!colonyCode || !colonyCode.trim()) {
      return badRequest('colonyCode is required')
    }

    const search = new URL(req.url).searchParams.get('search') || undefined

    const result = await getEligibleColonyPafsUseCase.execute({
      colony_code: colonyCode,
      search,
    })

    if (result.isFailure) {
      if (result.error?.startsWith('COLONY_NOT_FOUND:')) {
        return notFound(result.error)
      }
      return badRequest(result.error || 'Failed to fetch eligible displaced PAFs')
    }

    return ok(result.value)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/colonies/[colonyCode]/eligible-pafs] Unexpected error:', e)
    return serverError('Failed to fetch eligible displaced PAFs')
  }
}
