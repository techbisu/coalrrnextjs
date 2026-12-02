// POST /api/rnr-payrolls/colonies/[colonyCode]/advance — Advance RNR_COLONY approval workflow via WorkflowSpineEngine
import { ok, badRequest, notFound, forbidden, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { Container, advanceRnrColonyWorkflowUseCase } from '@/infrastructure/di/Container'
import { AdvanceColonyWorkflowSchema } from '@/shared/schemas/colony.schema'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ colonyCode: string }> }
) {
  try {
    const auth = await authorizeApi([
      'rnr.create',
      'rnr.assemble',
      'rnr.area_vet',
      'rnr.hq_vet',
      'workflow.approve',
      'workflow.transition',
      '*',
    ])
    if (!auth.success) return auth.response

    const { colonyCode } = await params
    if (!colonyCode || !colonyCode.trim()) {
      return badRequest('colonyCode is required')
    }

    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid request payload')

    const parsed = AdvanceColonyWorkflowSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const result = await advanceRnrColonyWorkflowUseCase.execute({
      colonyIdOrCode: colonyCode,
      action: parsed.data.action,
      toState: parsed.data.toState,
      justification: parsed.data.justification,
      recommendation: parsed.data.recommendation,
      meta: parsed.data.meta,
      processId: parsed.data.processId,
      user: {
        id: auth.user.id,
        roles: auth.user.roles ?? [],
        permissions: auth.user.permissions ?? [],
      },
    })

    if (result.isFailure) {
      const err = result.error ?? 'Failed to advance colony workflow'
      if (err.startsWith('COLONY_NOT_FOUND:')) {
        return notFound(err)
      }
      if (
        err.startsWith('UNAUTHORIZED_') ||
        err.startsWith('OFFLINE_AUTHORITY_FORBIDDEN:')
      ) {
        return forbidden(err)
      }
      return badRequest(err)
    }

    await Container.auditService.logCustomAction({
      activity: `Advanced resettlement colony ${colonyCode.toUpperCase()} workflow: ${result.value.fromState} -> ${result.value.toState} (${result.value.action})`,
      userId: auth.user.id,
    })

    return ok(result.value)
  } catch (e) {
    console.error('[POST /api/rnr-payrolls/colonies/[colonyCode]/advance] Unexpected error:', e)
    return serverError('Failed to advance resettlement colony workflow')
  }
}
