import { NextRequest, NextResponse } from 'next/server'
import { ok, badRequest, serverError, readJson } from '../../_lib'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { intakePAFUseCase } from '@/infrastructure/di/Container'
import { RegisterPafCensusSchema } from '@/shared/schemas/paf-census.schema'

export async function POST(req: NextRequest) {
  // SECURITY: Census intake endpoint is restricted to development environments only.
  if (process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: 'Not Found' }, { status: 404 })
  }

  try {
    const auth = await authorizeApi(['paf.create', 'paf.census', '*'])
    if (!auth.success) return auth.response

    const body = await readJson<any>(req)
    const parsed = RegisterPafCensusSchema.safeParse(body)

    if (!parsed.success) {
      return badRequest(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const actorId = String(auth.user?.id || 'system')
    const result = await intakePAFUseCase.execute({
      ...parsed.data,
      actor_user_id: actorId,
    })

    if (!result.isSuccess) {
      return badRequest(String(result.error))
    }

    return ok(result.value, { status: 201 })
  } catch (e) {
    return serverError('Failed to process PAF census intake', e instanceof Error ? e.message : String(e))
  }
}
