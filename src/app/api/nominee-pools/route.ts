import { NextRequest } from 'next/server'
import { ok, serverError, badRequest } from '../_lib'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getNomineePoolsUseCase } from '@/infrastructure/di/Container'
import { NomineePoolQuerySchema } from '@/shared/schemas/nominee-pool.schema'

export async function GET(req: NextRequest) {
  try {
    // Reuses the seeded pool.view key from check-eligibility/mine siblings.
    const auth = await authorizeApi('pool.view')
    if (!auth.success) return auth.response

    const searchParams = req.nextUrl.searchParams
    const rawParams = {
      status: searchParams.get('status') || undefined,
      proj_cd: searchParams.get('proj_cd') || undefined,
      search: searchParams.get('search') || undefined,
      page: searchParams.get('page') || undefined,
      limit: searchParams.get('limit') || undefined,
    }

    const parsed = NomineePoolQuerySchema.safeParse(rawParams)
    if (!parsed.success) {
      return badRequest('Invalid query parameters', parsed.error.format())
    }

    const result = await getNomineePoolsUseCase.execute(parsed.data)
    
    if (!result.isSuccess) {
      return serverError('Failed to load nominee pools', result.error)
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to load nominee pools', e instanceof Error ? e.message : String(e))
  }
}
