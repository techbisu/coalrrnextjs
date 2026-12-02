// POST /api/rnr-payrolls/colony-allotment/[allotmentId]/advance — Advance 10-state RNR_ALLOTMENT docket workflow
import { ok, badRequest, notFound, forbidden, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { Container, advanceRnrAllotmentUseCase } from '@/infrastructure/di/Container'
import { AdvanceRnrAllotmentSchema } from '@/shared/schemas/rnr-payroll.schema'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ allotmentId: string }> }
) {
  try {
    const auth = await authorizeApi([
      'rnr.view',
      'rnr.create',
      'rnr.assemble',
      'rnr.area_vet',
      'rnr.hq_vet',
      'possession.edit',
      'workflow.approve',
      'workflow.transition',
      '*',
    ])
    if (!auth.success) return auth.response

    const { allotmentId } = await params
    if (!allotmentId || !allotmentId.trim()) {
      return badRequest('allotmentId is required')
    }

    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid request payload')

    const parsed = AdvanceRnrAllotmentSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const mergedMeta: Record<string, unknown> = {
      ...(parsed.data.meta ?? {}),
      ...(parsed.data.colony_code ? { colony_code: parsed.data.colony_code } : {}),
      ...(parsed.data.plot_no ? { plot_no: parsed.data.plot_no } : {}),
      ...(parsed.data.deed_reg_no ? { deed_reg_no: parsed.data.deed_reg_no } : {}),
      ...(parsed.data.deed_reg_date ? { deed_reg_date: parsed.data.deed_reg_date } : {}),
    }

    const result = await advanceRnrAllotmentUseCase.execute({
      allotmentId,
      action: parsed.data.action,
      toState: parsed.data.toState,
      justification: parsed.data.justification,
      recommendation: parsed.data.recommendation,
      meta: Object.keys(mergedMeta).length > 0 ? mergedMeta : undefined,
      processId: parsed.data.processId,
      user: {
        id: auth.user.id,
        roles: auth.user.roles ?? [],
        permissions: auth.user.permissions ?? [],
      },
    })

    if (result.isFailure) {
      const err = result.error ?? 'Failed to advance allotment docket workflow'
      if (err.startsWith('ALLOTMENT_NOT_FOUND:')) {
        return notFound(err)
      }
      if (err.startsWith('UNAUTHORIZED_')) {
        return forbidden(err)
      }
      return badRequest(err)
    }

    await Container.auditService.logCustomAction({
      activity: `Advanced R&R allotment docket ${allotmentId}: ${result.value.fromState} -> ${result.value.toState} (${result.value.action})`,
      userId: auth.user.id,
    })

    return ok(result.value)
  } catch (e) {
    console.error('[POST /api/rnr-payrolls/colony-allotment/[allotmentId]/advance] Unexpected error:', e)
    return serverError('Failed to advance allotment docket workflow')
  }
}
