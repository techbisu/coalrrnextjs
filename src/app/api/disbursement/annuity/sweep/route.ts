// POST /api/disbursement/annuity/sweep — trigger monthly annuity sweep
import { ok, badRequest, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { processMonthlyAnnuitiesUseCase, Container } from '@/infrastructure/di/Container'
import { z } from 'zod'

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi('disbursement.annuity.manage')
    if (!auth.success) return auth.response

    // Body-safeParse: optional proposal_id and cutoff_date
    const body = await req.json()
    const parsed = z
      .object({ proposal_id: z.string().optional(), cutoff_date: z.string().optional() })
      .safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: expected { proposal_id?: string, cutoff_date?: string }')
    }

    return withRequestContext(req, async () => {
      const result = await processMonthlyAnnuitiesUseCase.execute({
        proposal_id: parsed.data?.proposal_id,
        cutoff_date: parsed.data?.cutoff_date,
        actor: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Triggered monthly annuity sweep: ${result.value.installments_processed} installments processed`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to process annuity sweep', e instanceof Error ? e.message : String(e))
  }
}
