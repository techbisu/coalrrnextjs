// POST /api/rnr-payrolls/colonies/[colonyCode]/certify-amenities — Certify civic amenities on an ACTIVE colony
import { ok, badRequest, notFound, forbidden, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { Container, certifyColonyAmenitiesUseCase } from '@/infrastructure/di/Container'
import { CertifyColonyAmenitiesSchema } from '@/shared/schemas/colony.schema'
import { CERTIFY_COLONY_AMENITIES_PERMISSIONS } from '@/application/use-cases/rnr-payrolls/CertifyColonyAmenitiesUseCase'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ colonyCode: string }> }
) {
  try {
    const auth = await authorizeApi([...CERTIFY_COLONY_AMENITIES_PERMISSIONS, '*'])
    if (!auth.success) return auth.response

    const { colonyCode } = await params
    if (!colonyCode || !colonyCode.trim()) {
      return badRequest('colonyCode is required')
    }

    const body = (await readJson<Record<string, unknown>>(req)) ?? {}
    const parsed = CertifyColonyAmenitiesSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const result = await certifyColonyAmenitiesUseCase.execute({
      colonyIdOrCode: colonyCode,
      user: {
        id: auth.user.id,
        roles: auth.user.roles ?? [],
        permissions: auth.user.permissions ?? [],
      },
      remarks: parsed.data.remarks,
      certificate_ref: parsed.data.certificate_ref,
      proof_file_id: parsed.data.proof_file_id,
    })

    if (result.isFailure) {
      const err = result.error ?? 'Failed to certify colony civic amenities'
      if (err.startsWith('COLONY_NOT_FOUND:')) {
        return notFound(err)
      }
      if (err.startsWith('UNAUTHORIZED_')) {
        return forbidden(err)
      }
      return badRequest(err)
    }

    await Container.auditService.logCustomAction({
      activity: `Certified civic amenities readiness for resettlement colony ${result.value.colony_code}`,
      userId: auth.user.id,
    })

    return ok(result.value)
  } catch (e) {
    console.error('[POST /api/rnr-payrolls/colonies/[colonyCode]/certify-amenities] Unexpected error:', e)
    return serverError('Failed to certify colony civic amenities')
  }
}
