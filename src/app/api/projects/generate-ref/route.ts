export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import { GenerateProjectRefSchema } from '@/shared/schemas/project.schema'
import { projectRepository } from '@/infrastructure/di/Container'
import { enterpriseRateLimiter, getClientIdentifier } from '@/infrastructure/security'

export async function POST(req: NextRequest) {
  try {
    const clientId = getClientIdentifier(req)
    const rateLimit = enterpriseRateLimiter.check(clientId)
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests', retryAfter: rateLimit.retryAfter },
        { status: 429 }
      )
    }

    const auth = await authorizeApi(['project.create', 'project.edit', 'project.view', '*'], {
      allowCitizen: false,
    })
    if (!auth.success) return auth.response

    const body = await readJson(req)
    if (!body) {
      return badRequest('Invalid JSON body')
    }

    const parsed = GenerateProjectRefSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        'Invalid request body: ' + parsed.error.issues.map((i) => i.message).join(', '),
        parsed.error.issues
      )
    }

    const { area_cd, mine_cd, state_lgd } = parsed.data
    const preview = await projectRepository.previewProjectCodes(area_cd, mine_cd, state_lgd)

    return ok(preview)
  } catch (error: any) {
    console.error('POST /api/projects/generate-ref error:', error)
    return serverError('Failed to preview project reference code', error?.message)
  }
}
