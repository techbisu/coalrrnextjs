// POST /api/rnr-payrolls/colony-allotment — Initialize DRAFT resettlement colony allotment docket & workflow process
import { ok, badRequest, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { Container, allotColonyPlotUseCase } from '@/infrastructure/di/Container'
import { ColonyPlotAllotmentSchema } from '@/shared/schemas/rnr-payroll.schema'

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['rnr.create', 'rnr.assemble', 'colony.allotment.initiate', 'possession.edit', '*'])
    if (!auth.success) return auth.response

    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid body')

    const parsed = ColonyPlotAllotmentSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const result = await allotColonyPlotUseCase.execute({
      ...parsed.data,
      allotted_by: String(auth.user.id),
    })

    if (result.isSuccess) {
      await Container.auditService.logCustomAction({
        activity: `Created DRAFT resettlement colony plot allotment docket ${result.value.allotment_ref} for PAF ${result.value.paf_id} (${result.value.colony_code}/${result.value.plot_no})`,
        userId: auth.user.id,
      })
      return ok(result.value, { status: 201 })
    }

    return badRequest(result.error as string)
  } catch (e) {
    console.error('[POST /api/rnr-payrolls/colony-allotment] Unexpected error:', e)
    return serverError('Failed to create colony plot allotment docket')
  }
}
