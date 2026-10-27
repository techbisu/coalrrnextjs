// GET /api/disbursement/convergence/[claim_id] — check 4-way convergence status for a claim
import { ok, badRequest, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { convergenceService, Container } from '@/infrastructure/di/Container'

type Ctx = { params: Promise<{ claim_id: string }> }

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.view')
    if (!auth.success) return auth.response

    const { claim_id } = await ctx.params
    if (!claim_id) {
      return badRequest('validation.required')
    }

    const diagnosis = await convergenceService.checkClaim(claim_id)

    await Container.auditService.logCustomAction({
      activity: `Checked 4-way convergence for claim ${claim_id} (converged: ${diagnosis.is_converged})`,
      userId: auth.user.id,
    })

    return ok(diagnosis)
  } catch (e) {
    return serverError(
      'Failed to evaluate claim convergence',
      e instanceof Error ? e.message : String(e)
    )
  }
}
