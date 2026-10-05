// POST /api/disbursement/annuity/sweep — trigger monthly annuity sweep
import { ok, badRequest, serverError, readJson } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { processMonthlyAnnuitiesUseCase, Container } from '@/infrastructure/di/Container'

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi('disbursement.annuity.manage')
    if (!auth.success) return auth.response

    const body = await readJson<{
      proposal_id?: string
      cutoff_date?: string
    }>(req)

    return withRequestContext(req, async () => {
      const result = await processMonthlyAnnuitiesUseCase.execute({
        proposal_id: body?.proposal_id,
        cutoff_date: body?.cutoff_date,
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
