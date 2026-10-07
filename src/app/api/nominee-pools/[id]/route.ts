import { ok, notFound, serverError } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getNomineePoolDetailUseCase } from '@/infrastructure/di/Container'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    // Reuses the seeded pool.view key from check-eligibility/mine siblings.
    const auth = await authorizeApi('pool.view')
    if (!auth.success) return auth.response

    const { id } = await params
    const result = await getNomineePoolDetailUseCase.execute({ id })

    if (!result.isSuccess) {
      const errMsg = String(result.error)
      if (errMsg === 'Nominee pool not found') return notFound(errMsg)
      return serverError('Failed to load pool detail', errMsg)
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to load pool detail', e instanceof Error ? e.message : String(e))
  }
}
