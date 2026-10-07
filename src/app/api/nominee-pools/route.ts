import { ok, serverError } from '../_lib'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getNomineePoolsUseCase } from '@/infrastructure/di/Container'

export async function GET() {
  try {
    // Reuses the seeded pool.view key from check-eligibility/mine siblings.
    const auth = await authorizeApi('pool.view')
    if (!auth.success) return auth.response

    const result = await getNomineePoolsUseCase.execute()
    
    if (!result.isSuccess) {
      return serverError('Failed to load nominee pools', result.error)
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to load nominee pools', e instanceof Error ? e.message : String(e))
  }
}
