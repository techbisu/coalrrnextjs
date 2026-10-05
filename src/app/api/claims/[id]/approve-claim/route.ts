// POST /api/claims/[id]/approve-claim — Approve Form-I claim & synchronize bank details, land_owner, and owner_id
import { ok, badRequest, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { approveClaimUseCase } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params

    if (!id) {
      return badRequest('Claim ID is required')
    }

    const auth = await authorizeApi(['claim.approve', 'claim.certify', 'claim.edit', '*']).catch(() => null)
    const user = auth && 'user' in auth ? auth.user : null
    const approvedBy = user?.name || user?.email || 'ECL_LEGAL_LAWYER'

    const result = await approveClaimUseCase.execute({
      claim_id: id,
      approved_by: approvedBy,
    })

    if (!result.isSuccess) {
      return badRequest(result.error)
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to approve Form-I claim', e instanceof Error ? e.message : String(e))
  }
}
