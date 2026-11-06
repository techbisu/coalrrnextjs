import { NextRequest } from 'next/server'
import { ok, badRequest, serverError, readJson } from '../_lib'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { createNomineePoolUseCase, nomineePoolRepository } from '@/infrastructure/di/Container'
import { CreateNomineePoolSchema, NomineePoolQuerySchema } from '@/shared/schemas/nominee-pool.schema'

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['employment.nominate', 'employment.pool.create'])
    if (!auth.success) return auth.response

    const body = await readJson(req)
    if (!body) {
      return badRequest('validation.required')
    }

    const parsed = CreateNomineePoolSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message || 'validation.invalid_input')
    }

    const result = await createNomineePoolUseCase.execute({
      ...parsed.data,
      actor_id: auth.user.id,
    })

    if (!result.isSuccess) {
      return badRequest(result.error)
    }

    return ok({ success: true, data: result.value }, { status: 201 })
  } catch (error: any) {
    return serverError('employment.failed_to_create_pool', error instanceof Error ? error.message : String(error))
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['employment.view', 'employment.pool.view', 'pool.view'])
    if (!auth.success) return auth.response

    const url = new URL(req.url)
    const queryParams = {
      page: url.searchParams.get('page') ?? undefined,
      limit: url.searchParams.get('limit') ?? undefined,
      status: url.searchParams.get('status') ?? undefined,
      proj_cd: url.searchParams.get('proj_cd') ?? undefined,
      search: url.searchParams.get('search') ?? undefined,
    }

    const parsedQuery = NomineePoolQuerySchema.safeParse(queryParams)
    if (!parsedQuery.success) {
      return badRequest(parsedQuery.error.issues[0]?.message || 'validation.invalid_input')
    }

    const { page, limit, status, proj_cd, search } = parsedQuery.data
    const { pools, total } = await nomineePoolRepository.findPoolsPaginated({
      page,
      limit,
      status,
      proj_cd,
      search,
    })

    return ok({
      success: true,
      data: pools,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error: any) {
    return serverError('employment.failed_to_load_pools', error instanceof Error ? error.message : String(error))
  }
}
