// GET  /api/disbursement/annuity — list annuity schedules
// POST /api/disbursement/annuity — create new annuity schedule
import { ok, badRequest, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import {
  createAnnuityScheduleUseCase,
  disbursementRepository,
  Container,
} from '@/infrastructure/di/Container'

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi('disbursement.view')
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const proposalId = searchParams.get('proposal_id') ?? undefined
    const citizenId = searchParams.get('citizen_id') ?? undefined

    const schedules = await disbursementRepository.findAnnuitySchedules(proposalId, citizenId)
    return ok(schedules)
  } catch (e) {
    return serverError('Failed to load annuity schedules', e instanceof Error ? e.message : String(e))
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi('disbursement.annuity.manage')
    if (!auth.success) return auth.response

    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid request body')

    return withRequestContext(req, async () => {
      const result = await createAnnuityScheduleUseCase.execute({
        ...(body as any),
        entry_by: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Created annuity schedule for award line ${body.award_line_id}`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to create annuity schedule', e instanceof Error ? e.message : String(e))
  }
}
