import { ok, badRequest, serverError, readJson } from '../_lib'
import type { NextRequest } from 'next/server'
import { getNomineePoolsUseCase, submitFormAUseCase } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { AddContributionSchema } from '@/shared/schemas/nominee-pool.schema'

export async function GET() {
  try {
    const auth = await authorizeApi('pool.view')
    if (auth.error) return auth.error

    const result = await getNomineePoolsUseCase.execute()
    
    if (!result.isSuccess) {
      return serverError('Failed to load nominee pools', result.error)
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to load nominee pools', e instanceof Error ? e.message : String(e))
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['pool.create', 'citizen.formA.submit'])
    if (auth.error) return auth.error

    const body = await readJson(req)
    const parsed = AddContributionSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message || 'validation.invalid_input')
    }

    const result = await submitFormAUseCase.execute({ ...parsed.data, actor_id: auth.user.id })
    if (!result.isSuccess) {
      return badRequest(String(result.error))
    }

    return ok(result.value, { status: 201 })
  } catch (e) {
    return serverError('Failed to create pool contribution', e instanceof Error ? e.message : String(e))
  }
}
