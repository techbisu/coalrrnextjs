// GET /api/rnr-payrolls/eligible-families?proposal_id=xxx
import { ok, badRequest, serverError } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getEligibleRnrFamiliesUseCase } from '@/infrastructure/di/Container'

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['rnr.view', 'rnr.create'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const proposal_id = searchParams.get('proposal_id')

    if (!proposal_id) {
      return badRequest('proposal_id query parameter is required')
    }

    const result = await getEligibleRnrFamiliesUseCase.execute({ proposal_id })

    if (result.isSuccess) {
      return ok(result.value)
    }

    return badRequest(result.error as string)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/eligible-families] Unexpected error:', e)
    return serverError('Failed to load eligible families')
  }
}
