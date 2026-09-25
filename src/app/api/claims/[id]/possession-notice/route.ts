// POST /api/claims/[id]/possession-notice — Issue Form-XXII Possession Notice & Handover
import { ok, badRequest, serverError, readJson } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { IssuePossessionNoticeUseCase } from '@/application/use-cases/land-acquisition/claims/IssuePossessionNoticeUseCase'
import { getCurrentUser } from '@/lib/auth'

const issuePossessionNoticeUseCase = new IssuePossessionNoticeUseCase()

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params
    const user = await getCurrentUser()
    const body = await readJson<any>(req).catch(() => ({}))

    if (!id) {
      return badRequest('Claim ID is required')
    }

    const result = await issuePossessionNoticeUseCase.execute({
      claim_id: id,
      officer_id: user?.id || user?.email || 'officer',
      remarks: body?.remarks,
      force_clear: body?.force_clear,
    })

    if (!result.isSuccess) {
      return badRequest(result.error)
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to issue possession notice', e instanceof Error ? e.message : String(e))
  }
}
