// POST /api/claims/[id]/possession-notice — Issue Form-XXII Possession Notice & Handover
import { ok, badRequest, serverError, readJson } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params
    const user = await getCurrentUser()
    const body = await readJson<any>(req).catch(() => ({}))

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
        state: 'POSSESSION_NOTICED',
        updt_ts: new Date(),
        updt_by: user?.id || 'system',
      },
    })

    return ok({ success: true, claim_id: id, state: updated.state })
  } catch (e) {
    return serverError('Failed to issue possession notice', e instanceof Error ? e.message : String(e))
  }
}
