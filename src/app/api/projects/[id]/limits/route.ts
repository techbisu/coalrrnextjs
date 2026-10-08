import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, notFound, serverError } from '@/app/api/_lib'
import { projectLimitService } from '@/infrastructure/di/Container'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, { params }: Ctx) {
  const auth = await authorizeApi('project.view')
  if (!auth.success) return auth.response

  const { id } = await params

  try {
    const result = await projectLimitService.getProjectLimitSummary(id)
    if (result.isFailure) {
      if (result.error.toLowerCase().includes('not found')) {
        return notFound(result.error)
      }
      return serverError(result.error)
    }

    return ok(result.value)
  } catch (e: any) {
    console.error('GET /api/projects/[id]/limits error:', e)
    return serverError('Failed to fetch project limits', e.message)
  }
}
