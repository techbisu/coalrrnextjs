import { ok, badRequest, serverError, readJson } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { hasRole, hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { appointNomineeUseCase } from '@/infrastructure/di/modules/employment.di'
import { AppointNomineeSchema } from '@/shared/schemas/nominee-pool.schema'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

const AppointBodySchema = z
  .object({
    post_title: z.string().trim().min(2, 'validation.min_length'),
    unit_cd: z.string().trim().min(2, 'validation.min_length'),
    joining_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.date_format'),
    justification: z.string().trim().min(20).optional(),
    idempotency_key: z.string().trim().min(1).max(128).optional(),
  })
  .strict()

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi(['employment.appoint', 'tier.hq_office'])
    if (!auth.success) return auth.response

    // Canonical GM_LRE role + employment.appoint permission
    if (
      !hasRole(auth.user, 'GM_LRE') ||
      !hasPermission(auth.user, 'employment.appoint')
    ) {
      return badRequest(
        'UNAUTHORIZED_ROLE: GM_LRE role and employment.appoint permission required'
      )
    }

    const { id } = await ctx.params
    const body = await readJson(req).catch(() => null)
    const parsed = AppointBodySchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `VALIDATION_FAILED: ${parsed.error.issues.map((i) => i.message).join('; ')}`
      )
    }

    // Extract Idempotency-Key from header or body
    const idempotencyKey =
      req.headers.get('Idempotency-Key') ||
      req.headers.get('idempotency-key') ||
      parsed.data.idempotency_key

    return withRequestContext(req, async () => {
      const actorId = String(auth.user?.id || auth.user?.email || 'system')

      const result = await appointNomineeUseCase.execute({
        application_id: id,
        actor: String(actorId),
        post_title: parsed.data.post_title,
        unit_cd: parsed.data.unit_cd,
        joining_date: parsed.data.joining_date,
        justification: parsed.data.justification,
        idempotency_key: idempotencyKey,
      })

      if (result.isFailure) {
        const err = String(result.error)
        if (err.includes('ALREADY_APPOINTED') || err.includes('P2002')) {
          return badRequest(err)
        }
        return badRequest(err)
      }

      // Audit log
      try {
        const { Audit } = await import('@/core/audit/services/AuditService')
        await Audit.logCustomAction({
          activity: `Employment appointment committed for application ${id} (serial: ${result.value.job_serial_code})`,
          userId: actorId,
        })
      } catch {
        // Non-blocking audit
      }

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to appoint nominee', e instanceof Error ? e.message : String(e))
  }
}
