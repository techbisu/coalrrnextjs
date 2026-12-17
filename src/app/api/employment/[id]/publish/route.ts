import { ok, badRequest, serverError, readJson } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { hasRole, hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { publishEmploymentApplicationUseCase } from '@/infrastructure/di/modules/employment.di'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

const PublishSchema = z
  .object({
    window_days: z.coerce.number().int().min(1).max(365).optional(),
    windowDays: z.coerce.number().int().min(1).max(365).optional(),
    justification: z.string().trim().min(20).optional(),
  })
  .strict()

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi([
      'employment.edit',
      'employment.publish',
      'tier.hq_office',
    ])
    if (!auth.success) return auth.response

    // Canonical GM_LRE / HQ L&RE role + permission enforcement
    if (
      !hasRole(auth.user, 'GM_LRE') &&
      !hasRole(auth.user, 'LAND_OFFICER_LRE') &&
      !hasPermission(auth.user, 'employment.publish')
    ) {
      return badRequest(
        'UNAUTHORIZED_ROLE: GM_LRE, LAND_OFFICER_LRE, or employment.publish permission required'
      )
    }

    const { id } = await ctx.params
    const body = await readJson(req).catch(() => null)
    const parsed = PublishSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `VALIDATION_FAILED: ${parsed.error.issues.map((i) => i.message).join('; ')}`
      )
    }

    return withRequestContext(req, async () => {
      const actorId = String(auth.user?.id || auth.user?.email || 'system')

      const result = await publishEmploymentApplicationUseCase.execute({
        applicationId: id,
        actorId,
        user: auth.user,
        windowDays: parsed.data.window_days ?? parsed.data.windowDays,
        justification: parsed.data.justification,
      })

      if (result.isFailure) {
        return badRequest(result.error)
      }

      // Audit log
      try {
        const { Audit } = await import('@/core/audit/services/AuditService')
        await Audit.logCustomAction({
          activity: `Employment publication notice issued for application ${id} (${result.value.window_days}-day window)`,
          userId: actorId,
        })
      } catch {
        // Non-blocking audit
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
