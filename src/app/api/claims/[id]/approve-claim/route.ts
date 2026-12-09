// POST /api/claims/[id]/approve-claim — Approve Form-I claim & synchronize bank details, land_owner, and owner_id
import { ok, badRequest, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'

import { approveClaimUseCase } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { approveClaimSchema } from '@/shared/schemas/claim.schema'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi(['claim.legal_scrutiny', 'claim.approve', 'claim.certify', 'claim.edit', '*'])
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    if (!id) {
      return badRequest('Claim ID is required')
    }

    // Safely extract request body (handles omitted or empty body without throwing "Unexpected end of JSON input")
    let rawBody: unknown = {}
    const text = await req.text()
    if (text && text.trim().length > 0) {
      try {
        rawBody = JSON.parse(text)
      } catch {
        return badRequest('Invalid JSON body')
      }
    }

    // Body-safeParse: optional remarks field and heir_verified flag
    const parsed = approveClaimSchema.safeParse(rawBody)
    if (!parsed.success) {
      return badRequest('Invalid request body', parsed.error.flatten())
    }

    const approvedBy = String(auth.user.id || 'system')

    const result = await approveClaimUseCase.execute({
      claim_id: id,
      approved_by: approvedBy,
      heir_verified: parsed.data.heir_verified,
      ...(parsed.data.share_reg_id
        ? {
            adjudication: {
              share_reg_id: parsed.data.share_reg_id,
              provenance: { source: 'approve-claim-api', actor_user_id: approvedBy },
            },
          }
        : {}),
    })

    if (result.isFailure) {
      return badRequest(result.error as string)
    }

    return ok(result.value)
  } catch (e: any) {
    console.error('[ApproveClaimAPI] Error approving Form-I claim:', e)
    return serverError('Failed to approve Form-I claim', e instanceof Error ? e.message : String(e))
  }
}
