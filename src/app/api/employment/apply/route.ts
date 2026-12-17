import { ok, badRequest, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { applyEmploymentUseCase } from '@/infrastructure/di/modules/employment.di'

export async function POST(req: NextRequest) {
  const auth = await authorizeApi('employment.apply')
  if (!auth.success) return auth.response

  try {
    const body = await readJson<{ pool_id?: string }>(req)
    if (!body?.pool_id) return badRequest('pool_id is required')

    // Delegate to Clean Architecture Use Case — enforces THRESHOLD_MET && apply_button_unlocked + 100% Form-A
    const result = await applyEmploymentUseCase.execute({
      pool_id: body.pool_id,
      actor_id: auth.user.id.toString(),
    })

    if (result.isFailure) {
      return badRequest(result.error)
    }

    return ok(result.value, { status: 201 })
  } catch (e) {
    return serverError('Failed to create draft application', e instanceof Error ? e.message : String(e))
  }
}
