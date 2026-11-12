// GET /api/rnr-payrolls/colonies/[colonyCode]/plots — Get demarcated plots for colony
import { ok, badRequest, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { colonyPlotRepository } from '@/infrastructure/di/Container'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ colonyCode: string }> }
) {
  try {
    const auth = await authorizeApi(['rnr.view', 'colony.view', 'possession.view', 'admin', '*'])
    if (!auth.success) return auth.response

    const { colonyCode } = await params
    if (!colonyCode) {
      return badRequest('colonyCode is required')
    }

    const plots = await colonyPlotRepository.findPlotsByColony(colonyCode)
    return ok(plots)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/colonies/[colonyCode]/plots] Unexpected error:', e)
    return serverError('Failed to fetch colony plots')
  }
}
