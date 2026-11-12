// POST /api/claims/[id]/possession-notice — Issue Form-XXII Possession Notice & Handover
import { ok, badRequest, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

const PossessionNoticeSchema = z.object({
  notice_date: z.string().optional(),
  handover_date: z.string().optional(),
  remarks: z.string().optional(),
})

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params
    const user = await getCurrentUser()

    // Body-safeParse
    const body = await req.json()
    const parsed = PossessionNoticeSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body')
    }

    if (!id) {
      return badRequest('Claim ID is required')
    }

    const claim = await db.form_i_claim.findUnique({
      where: { id },
    })

    if (!claim) {
      return badRequest('Claim not found')
    }

    const updated = await db.form_i_claim.update({
      where: { id },
      data: {
        state: 'PossessionNoticed',
        updt_ts: new Date(),
        updt_by: user?.id || 'system',
      },
    })

    return ok({ success: true, claim_id: id, state: updated.state })
  } catch (e) {
    return serverError('Failed to issue possession notice', e instanceof Error ? e.message : String(e))
  }
}
