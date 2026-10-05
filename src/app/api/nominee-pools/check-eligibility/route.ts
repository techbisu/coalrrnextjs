import { ok, badRequest, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { checkNominationEligibilityUseCase } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { CheckEligibilitySchema } from '@/shared/schemas/nominee-pool.schema'

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['pool.view', 'pool.create', 'citizen.formA.submit'])
    if (!auth.success) return auth.response

    const body = await readJson(req)
    const parsed = CheckEligibilitySchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message || 'validation.invalid_input')
    }
    
    const result = await checkNominationEligibilityUseCase.execute(parsed.data)

    if (!result.isSuccess) {
      return badRequest(String(result.error))
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to check eligibility', e instanceof Error ? e.message : String(e))
  }
}
