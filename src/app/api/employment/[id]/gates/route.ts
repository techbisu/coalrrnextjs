import { ok, notFound, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { checkApplicationGatesUseCase } from '@/application/use-cases/employment/CheckApplicationGatesUseCase'
import { employmentLedgerTemporalService } from '@/modules/employment/services/EmploymentLedgerTemporalService'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeApi('employment.view')
  if (!auth.success) return auth.response

  try {
    const { id } = await params
    const gateResult = await checkApplicationGatesUseCase.execute({ applicationId: id })

    if (gateResult.isFailure) {
      return notFound(String(gateResult.error))
    }

    const temporalStatus = await employmentLedgerTemporalService.getApplicationTemporalStatus(id)

    return ok({
      ...gateResult.value,
      temporal: temporalStatus,
    })
  } catch (e) {
    return serverError('Failed to evaluate employment gates', e instanceof Error ? e.message : String(e))
  }
}
