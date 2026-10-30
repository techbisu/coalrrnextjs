import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, notFound, serverError, readJson } from '@/app/api/_lib'
import { GetProcessQuerySchema, CreateProcessSchema } from '@/shared/schemas/workflow-spine.schema'
import { GetProcessUseCase } from '@/application/use-cases/workflow/spine/GetProcessUseCase'

const getProcessUseCase = new GetProcessUseCase()

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['workflow.view', 'proposal.view', 'dashboard.view', '*'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const rawQuery = {
      processId: searchParams.get('processId') ?? undefined,
      entityType: searchParams.get('entityType') ?? undefined,
      entityId: searchParams.get('entityId') ?? undefined,
      flowCode: searchParams.get('flowCode') ?? undefined,
    }

    const parsed = GetProcessQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
      return badRequest('validation.invalid_input', parsed.error.format())
    }

    const result = await getProcessUseCase.execute(parsed.data)
    if (result.isFailure) {
      if (result.error?.includes('NOT_FOUND')) {
        return notFound(result.error)
      }
      return badRequest(result.error ?? 'Failed to retrieve process')
    }

    return ok({ ok: true, data: result.value })
  } catch (err: any) {
    console.error('[GET /api/workflow/spine/process] error:', err)
    return serverError(err.message ?? 'Internal Server Error')
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['workflow.transition', 'workflow.manage', 'proposal.edit', '*'])
    if (!auth.success) return auth.response

    const body = await readJson(req)
    const parsed = CreateProcessSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('validation.invalid_input', parsed.error.format())
    }

    const result = await getProcessUseCase.execute({
      entityType: parsed.data.entityType,
      entityId: parsed.data.entityId,
      flowCode: parsed.data.flowCode,
      initialState: parsed.data.initialState,
      autoCreate: true,
    })

    if (result.isFailure) {
      return badRequest(result.error ?? 'Failed to create process')
    }

    return ok({ ok: true, data: result.value }, { status: 201 })
  } catch (err: any) {
    console.error('[POST /api/workflow/spine/process] error:', err)
    return serverError(err.message ?? 'Internal Server Error')
  }
}
