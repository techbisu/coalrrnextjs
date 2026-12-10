// POST /api/claims/[id]/adjudicate — adjudicate an UNVERIFIED claim against the share register
import { badRequest, ok, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'

import { adjudicateUnverifiedClaimUseCase } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { adjudicateUnverifiedClaimSchema } from '@/shared/schemas/claim.schema'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi(['claim.adjudicate', 'claim.approve', '*'])
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    if (!id) return badRequest('Claim ID is required')

    let rawBody: unknown = {}
    const text = await req.text()
    if (text && text.trim().length > 0) {
      try {
        rawBody = JSON.parse(text)
      } catch {
        return badRequest('Invalid JSON body')
      }
    }

    const parsed = adjudicateUnverifiedClaimSchema.safeParse(rawBody)
    if (!parsed.success) {
      return badRequest('Invalid request body', parsed.error.flatten())
    }

    const result = await adjudicateUnverifiedClaimUseCase.execute({
      claim_id: id,
      share_reg_id: parsed.data.share_reg_id,
      remarks: parsed.data.remarks,
      actor_user_id: String(auth.user.id || 'system'),
      officer_override: parsed.data.officer_override,
      override_authorized_by: String(auth.user.id || 'system'),
    })

    if (result.isFailure) return badRequest(String(result.error))
    return ok(result.value)
  } catch (e: any) {
    console.error('[AdjudicateClaimAPI] Error adjudicating Form-I claim:', e)
    return serverError('Failed to adjudicate Form-I claim', e instanceof Error ? e.message : String(e))
  }
}
