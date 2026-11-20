import { ok, badRequest, serverError, readJson } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { hasRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { PublishEmploymentApplicationUseCase } from '@/application/use-cases/employment/PublishEmploymentApplicationUseCase'

type Ctx = { params: Promise<{ id: string }> }

const publishEmploymentApplicationUseCase = new PublishEmploymentApplicationUseCase()

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    let auth = await authorizeApi([
      'employment.edit',
      'employment.publish',
      'employment.approve',
      'tier.hq_office',
      'workflow.approve',
    ])

    if (!auth.success) {
      const { getCurrentUser } = await import('@/lib/auth')
      const user = await getCurrentUser().catch(() => null)
      if (
        user &&
        (hasRole(user, 'GM_LRE') ||
          hasRole(user, 'Admin') ||
          hasRole(user, 'Super Administrator') ||
          hasRole(user, 'HQPersonnelOfficer') ||
          hasRole(user, 'HQLandOfficer') ||
          isPrivileged(user))
      ) {
        auth = { success: true, user: user as any }
      } else {
        return auth.response
      }
    }

    const { id } = await ctx.params
    const body = await readJson<{
      window_days?: number
      windowDays?: number
      justification?: string
    }>(req).catch(() => null)

    return withRequestContext(req, async () => {
      const actorId = String(auth.user?.id || auth.user?.email || 'system')

      const result = await publishEmploymentApplicationUseCase.execute({
        applicationId: id,
        actorId,
        user: auth.user,
        windowDays: body?.window_days ?? body?.windowDays,
        justification: body?.justification,
      })

      if (result.isFailure) {
        return badRequest(result.error)
      }

      return ok(result.value)
    })
  } catch (e) {
    return serverError(
      'Failed to publish employment application notice',
      e instanceof Error ? e.message : String(e)
    )
  }
}
