// POST /api/schedules/[id]/items — attach a plot to a proposal
import { authorizeApi } from '@/authorization/middleware/authorize'
import { ok, badRequest, serverError, readJson } from '../../../_lib'
import { getCurrentUser } from '@/lib/auth'
import type { NextRequest } from 'next/server'
import { AddPlotsToProposalUseCase } from '@/application/use-cases/proposal'
import { addPlotsToProposalUseCase } from '@/infrastructure/di/Container'
import { runWithRequestContext } from '@/core/context/RequestContext'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('acquisition.edit')
    if (!auth.success) return auth.response

    const user = await getCurrentUser()
    if (!user) return badRequest('user not found')

    const tenantId = user.tenant_id || 'DEFAULT_TENANT'
    const userId = user.id.toString()
    const tenantContext = {
      tenant_id: tenantId,
      user_id: userId,
      access_mode: 'user' as const,
    }

    return runWithRequestContext(
      {
        tenantId,
        userId,
        accessMode: 'user',
      },
      async () => {
        const { id } = await ctx.params
        const body = await readJson<{ plot_id: string; annexure_tag: 'A' | 'B' | 'C' }>(req)
        if (!body?.plot_id || !body.annexure_tag) return badRequest('plot_id and annexure_tag required')

        const result = await addPlotsToProposalUseCase.execute({
          proposalId: id,
          plots: [{
            proposal_id: id,
            plot_no: body.plot_id,
            plot_number: body.plot_id,
            mouza_lgd: 0,
            total_ror_area: 0,
            to_be_acquired_area: 0,
            acq_status: 'DRAFT',
            entry_by: userId,
          }],
          landTypes: [],
          mouzaLgd: 0,
          userId,
          tenantId,
          tenantContext,
        })

        if (result.isFailure) {
          return badRequest(String(result.error) || 'Failed to add plot')
        }

        return ok(result.value, { status: 201 })
      }
    )
  } catch (e) {
    return serverError('Failed to attach plot', e instanceof Error ? e.message : String(e))
  }
}
