// GET /api/rnr-payrolls/colonies — List colonies with plot statistics
// POST /api/rnr-payrolls/colonies — Create new resettlement colony & batch plots
import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { Container, colonyPlotRepository, createColonyUseCase } from '@/infrastructure/di/Container'
import { CreateColonySchema } from '@/shared/schemas/colony.schema'

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['rnr.view', 'colony.view', 'possession.view', 'admin', '*'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const projCd = searchParams.get('proj_cd') || undefined

    const colonies = await colonyPlotRepository.findAllColonies(projCd)
    return ok(colonies)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/colonies] Unexpected error:', e)
    return serverError('Failed to fetch resettlement colonies')
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['rnr.create', 'colony.create', 'admin', '*'])
    if (!auth.success) return auth.response

    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid request payload')

    const parsed = CreateColonySchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const result = await createColonyUseCase.execute({
      ...parsed.data,
      entry_by: auth.user.id,
    })

    if (result.isFailure) {
      return badRequest(result.error as string)
    }

    await Container.auditService.logCustomAction({
      activity: `Created resettlement colony ${parsed.data.colony_code.toUpperCase()} (${parsed.data.colony_name}) in PENDING_APPROVAL with ${parsed.data.total_plots} plots`,
      userId: auth.user.id,
    })

    return ok(result.value, { status: 201 })
  } catch (e: any) {
    console.error('[POST /api/rnr-payrolls/colonies] Unexpected error:', e)
    if (e?.code === 'P2002') {
      return badRequest('A resettlement colony with this colony code already exists')
    }
    return serverError('Failed to create resettlement colony')
  }
}
