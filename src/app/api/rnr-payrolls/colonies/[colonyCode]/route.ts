// GET /api/rnr-payrolls/colonies/[colonyCode] — Colony detail, plots, allotment dockets, and workflow snapshot
import { ok, badRequest, notFound, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getColonyDetailUseCase } from '@/infrastructure/di/Container'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ colonyCode: string }> }
) {
  try {
    const auth = await authorizeApi(['rnr.view', 'colony.view', 'possession.view', 'admin', '*'])
    if (!auth.success) return auth.response

    const { colonyCode } = await params
    if (!colonyCode || !colonyCode.trim()) {
      return badRequest('colonyCode is required')
    }

    const result = await getColonyDetailUseCase.execute({
      colonyIdOrCode: colonyCode,
      user: {
        id: auth.user.id,
        roles: auth.user.roles ?? [],
        permissions: auth.user.permissions ?? [],
      },
    })

    if (result.isFailure) {
      const err = result.error ?? 'Failed to fetch colony details'
      if (err.startsWith('COLONY_NOT_FOUND:')) {
        return notFound(err)
      }
      return badRequest(err)
    }

    return ok(result.value)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/colonies/[colonyCode]] Unexpected error:', e)
    return serverError('Failed to fetch colony details')
  }
}
