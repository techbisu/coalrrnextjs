// GET /api/claims/nomination-form-d — List claims eligible for Nomination Form D (Possession complete + NO monetary cash opted)
// POST /api/claims/nomination-form-d — Submit / save Nomination Form-D nomination
// PATCH /api/claims/nomination-form-d — Attach signed Form-A document to nominee pool
import { NextRequest } from 'next/server'
import { ok, badRequest, serverError, readJson } from '../../_lib'
import { nomineePoolRepository } from '@/infrastructure/di/Container'
import { nomineeClaimSchema } from '@/shared/schemas/nominee-claim.schema'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'

export async function GET() {
  try {
    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    if (!auth.success) return auth.response
    const user = auth.user

    const isCitizen = Boolean(
      user &&
      (user.tenant_id === 'public' || hasRole(user, 'citizen')) &&
      !(isPrivileged(user) || hasRole(user, 'admin'))
    )

    const userFilter = isCitizen
      ? {
          userId: user?.id ?? undefined,
          userEmail: user?.email ?? undefined,
          userAadhaarHash: (user as any)?.pan_hash ?? undefined,
          isCitizen: true,
        }
      : undefined

    const overview = await nomineePoolRepository.getNominationFormDOverview(userFilter)
    return ok(overview)
  } catch (e: any) {
    return serverError('Failed to load nomination claims', e.message || String(e))
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['pool.contribute', 'pool.create', 'employment.apply', '*'])
    if (!auth.success) return auth.response

    const body = await readJson<any>(req)
    const parseResult = nomineeClaimSchema.safeParse(body)
    if (!parseResult.success) {
      const msg = parseResult.error.issues[0]?.message || 'Validation error'
      return badRequest(msg)
    }

    const {
      claim_id,
      nominee_name,
      relationship_with_landloser,
      nominee_aadhaar_epic,
    } = parseResult.data

    const pool = await nomineePoolRepository.saveNominationFormD({
      ...body,
      claimId: claim_id,
      nomineeName: nominee_name,
      relationshipWithLandloser: relationship_with_landloser || body.relationship_with_landloser || 'Son',
      nomineeAadhaarEpic: nominee_aadhaar_epic,
      actorId: auth.user.id?.toString(),
    })

    return ok({
      success: true,
      message: `Nomination Form-D recorded successfully for ${nominee_name}`,
      pool,
    })
  } catch (e: any) {
    return serverError('Failed to record nomination', e.message || String(e))
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await authorizeApi(['pool.file.workspace.upload', 'pool.contribute', 'employment.apply', '*'])
    if (!auth.success) return auth.response

    const body = await readJson<{ pool_id: string; signed_form_a_doc_id: string }>(req)
    if (!body || !body.pool_id || !body.signed_form_a_doc_id) {
      return badRequest('pool_id and signed_form_a_doc_id are required')
    }

    await nomineePoolRepository.updateSignedFormADocId(
      body.pool_id,
      body.signed_form_a_doc_id,
      auth.user.id?.toString()
    )

    return ok({ success: true, pool_id: body.pool_id, signed_form_a_doc_id: body.signed_form_a_doc_id })
  } catch (e: any) {
    return serverError('Failed to update signed Form-A document', e.message || String(e))
  }
}
