import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { ok, badRequest, forbidden, notFound, serverError } from '@/app/api/_lib'
import { mockEdxOutcomeUseCase } from '@/infrastructure/di/Container'
import { env } from '@/core/config/env'
import { getCurrentUser } from '@/lib/auth'
import { isPrivileged, hasRole, hasPermission } from '@/core/authorization/utils/auth-user-guards'

const MockEdxSchema = z.object({
  entityType: z.string().min(1, 'entityType is required'),
  entityId: z.string().min(1, 'entityId is required'),
  phase: z.string().optional(),
  exchangeType: z.string().optional(),
  outcomeCode: z.string().optional(),
  outcomePayload: z.record(z.string(), z.any()).optional(),
  status: z.enum(['RECORDED', 'DISPATCHED']).optional(),
  recordedBy: z.string().optional(),
  remarks: z.string().optional(),
}).refine(data => data.phase || data.exchangeType, {
  message: 'Either phase or exchangeType must be provided',
})

/**
 * POST /api/dev/edx/mock
 *
 * Developer & automated test endpoint to record simulated paper-world EDX exchanges
 * (Ministry of Coal gazettes, CMD sanctions, Director consents, State LA applications, etc.)
 * into edx.exchange without manual SQL inserts.
 */
export async function POST(req: NextRequest) {
  try {
    // Safety guard: prevent exposure in production environment (fail closed / 404)
    if (env.NODE_ENV === 'production' && !env.ENABLE_DEV_ENDPOINTS) {
      return notFound('Endpoint not found')
    }

    // In non-test environments, require authenticated administrative / privileged session
    if (env.NODE_ENV !== 'test') {
      const user = await getCurrentUser()
      if (!user) {
        return forbidden('Forbidden: authentication required for developer endpoints')
      }
      const canAccessDev = isPrivileged(user) || hasRole(user, 'admin') || hasRole(user, 'superadmin') || hasPermission(user, 'system.manage')
      if (!canAccessDev) {
        return forbidden('Forbidden: administrative privileges required')
      }
    }

    const body = await req.json()
    const parsed = MockEdxSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `Invalid EDX mock payload: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const result = await mockEdxOutcomeUseCase.execute({
      entityType: parsed.data.entityType,
      entityId: parsed.data.entityId,
      phase: parsed.data.phase,
      exchangeType: parsed.data.exchangeType,
      outcomeCode: parsed.data.outcomeCode,
      outcomePayload: parsed.data.outcomePayload,
      status: parsed.data.status,
      recordedBy: parsed.data.recordedBy,
      remarks: parsed.data.remarks,
    })

    if (result.isFailure) {
      return badRequest(result.error)
    }

    return ok({
      success: true,
      message: `EDX outcome successfully recorded for ${parsed.data.entityType}:${parsed.data.entityId}`,
      exchange: result.value,
    })
  } catch (err: any) {
    return serverError(err instanceof Error ? err.message : String(err))
  }
}
