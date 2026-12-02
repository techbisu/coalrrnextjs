// GET /api/rnr-payrolls/colony-allotment/[allotmentId] — Docket detail, workflow snapshot, and audit history
import { ok, badRequest, notFound, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getAllotmentDocketUseCase } from '@/infrastructure/di/Container'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ allotmentId: string }> }
) {
  try {
    const auth = await authorizeApi(['rnr.view', 'colony.view', 'possession.view', 'admin', '*'])
    if (!auth.success) return auth.response

    const { allotmentId } = await params
    if (!allotmentId || !allotmentId.trim()) {
      return badRequest('allotmentId is required')
    }

    const result = await getAllotmentDocketUseCase.execute({
      allotmentId,
      user: {
        id: auth.user.id,
        roles: auth.user.roles ?? [],
        permissions: auth.user.permissions ?? [],
      },
    })

    if (result.isFailure) {
      const err = result.error ?? 'Failed to fetch allotment docket'
      if (err.startsWith('ALLOTMENT_NOT_FOUND:')) {
        return notFound(err)
      }
      return badRequest(err)
    }

    return ok(result.value)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/colony-allotment/[allotmentId]] Unexpected error:', e)
    return serverError('Failed to fetch allotment docket')
  }
}
