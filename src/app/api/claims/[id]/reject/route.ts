// POST /api/claims/[id]/reject — audited rejection of a Form-I claim (both tracks)
import { badRequest, ok, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'

import { rejectClaimUseCase } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { rejectClaimSchema } from '@/shared/schemas/claim.schema'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi(['claim.reject', 'claim.adjudicate', 'claim.approve', '*'])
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

    const parsed = rejectClaimSchema.safeParse(rawBody)
    if (!parsed.success) {
      return badRequest('Invalid request body', parsed.error.flatten())
    }

    const result = await rejectClaimUseCase.execute({
      claim_id: id,
      reason_code: parsed.data.reason_code,
      remarks: parsed.data.remarks,
      actor_user_id: String(auth.user.id || 'system'),
    })

    if (result.isFailure) return badRequest(String(result.error))
    return ok(result.value)
  } catch (e: any) {
    console.error('[RejectClaimAPI] Error rejecting Form-I claim:', e)
    return serverError('Failed to reject Form-I claim', e instanceof Error ? e.message : String(e))
  }
}
