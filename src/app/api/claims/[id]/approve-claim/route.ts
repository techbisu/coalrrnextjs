// POST /api/claims/[id]/approve-claim — Approve Form-I claim & synchronize bank details, land_owner, and owner_id
import { ok, badRequest, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'

import { approveClaimUseCase } from '@/infrastructure/di/Container'

import { db } from '@/lib/db'

import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi(['claim.legal_scrutiny', 'claim.approve', 'claim.certify', 'claim.edit', '*'])
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    if (!id) {
      return badRequest('Claim ID is required')
    }

    // Body-safeParse: optional remarks field for approval note
    const body = await req.json()
    const parsed = z.object({ remarks: z.string().optional() }).safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body')
    }

    const approvedBy = String(auth.user.id || 'system')

    const result = await approveClaimUseCase.execute({
      claim_id: id,
      approved_by: approvedBy,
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
