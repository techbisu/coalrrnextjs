import { ok, badRequest, serverError, readJson } from '../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { nominateEmploymentUseCase } from '@/infrastructure/di/Container'

export async function POST(req: NextRequest) {
  const auth = await authorizeApi(['pool.contribute', 'pool.create', 'employment.apply'])
  if (!auth.success) return auth.response

  try {
    const body = await readJson<{
      nominee_pan_hash?: string
      nominee_name?: string
      relationship?: string
      claimId?: string
      share_acres?: string
      share_reg_id?: string
      proj_cd?: string
      project_id?: string
    }>(req)

    if (!body?.nominee_pan_hash) {
      return badRequest('nominee_pan_hash is required')
    }

    const result = await nominateEmploymentUseCase.execute({
      ...body,
      nominee_pan_hash: body.nominee_pan_hash,
      actor_id: auth.user.id?.toString(),
    })

    if (result.isFailure) {
      return badRequest(result.error)
    }

    return ok(result.value, { status: 201 })
  } catch (e) {
    return serverError('Failed to nominate', e instanceof Error ? e.message : String(e))
  }
}
