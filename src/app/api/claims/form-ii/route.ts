// GET /api/claims/form-ii — Resolve or retrieve Form-II document preview for claim(s)
// POST /api/claims/form-ii — Generate/Sign Form-II document instance by Unit Manager
import { ok, badRequest, notFound, forbidden, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { FormIIResolver } from '@/modules/document-engine/application/resolvers/FormIIResolver'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasAnyRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { ROLE_NAMES } from '@/core/config/rbac.config'
import { randomUUID } from 'crypto'
import { CLAIM_STATES, CLAIM_MATCH_STATUS } from '@/core/config/claims.config'

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['claim.sign_form_ii', 'claim.view', 'claim.edit', '*'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const claimId = searchParams.get('claim_id') || searchParams.get('claimId') || searchParams.get('application_id')

    if (!claimId) {
      return badRequest('claim_id is required')
    }

    const claim = await db.form_i_claim.findFirst({
      where: {
        OR: [{ id: claimId }, { claim_code: claimId }],
      },
      include: { form_i_claim_plot: true },
    })

    if (!claim) {
      return notFound(`Claim not found with ID ${claimId}`)
    }

    const resolver = new FormIIResolver()
    const resolvedData = await resolver.resolve(claim.id)

    // Check if an existing document_instance exists
    const instance = await db.document_instance.findFirst({
      where: {
        template_code: { in: ['CLAIM_FORM_II', 'FORM_II'] },
        application_id: claim.id,
      },
      orderBy: { entry_ts: 'desc' },
    })

    const payrollLine = await db.compensation_payroll_line.findFirst({
      where: { claim_id: claim.id },
    }).catch(() => null)

    return ok({
      success: true,
      claim_id: claim.id,
      claim_code: claim.claim_code,
      claimant_name: claim.claimant_name,
      state: claim.state,
      total_acres: claim.own_share_acres ? Number(claim.own_share_acres) : 0,
      recommended_compensation: payrollLine?.total_award ? Number(payrollLine.total_award) : null,
      resolved_data: resolvedData,
      instance: instance || null,
      is_signed: Boolean(
        instance?.signature_data_json &&
        Array.isArray(instance.signature_data_json) &&
        instance.signature_data_json.length > 0
      ),
    })
  } catch (e) {
    return serverError('Failed to resolve Form-II', e instanceof Error ? e.message : String(e))
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['claim.sign_form_ii', 'claim.edit', '*'])
    if (!auth.success) return auth.response

    const user = auth.user
    if (!isPrivileged(user) && !hasAnyRole(user, [ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR])) {
      return forbidden('Only Colliery Managers or Administrators can sign Form-II')
    }

    const body = await readJson<any>(req)
    const { claim_id, form_data, remarks } = body || {}

    if (!claim_id) {
      return badRequest('claim_id is required')
    }

    if (!remarks || typeof remarks !== 'string' || remarks.trim().length < 20) {
      return badRequest('Remarks must contain at least 20 non-whitespace characters (BR-29)')
    }

        // 0. A UNVERIFIED claim (citizen absent from the ROR-derived share register) must be
    // adjudicated via /api/claims/[id]/adjudicate before Form-II can be signed (BR-63).
    // Fail closed when the claim cannot be read.
    const claim = await db.form_i_claim.findFirst({
      where: {
        OR: [{ id: claim_id }, { claim_code: claim_id }],
      },
      include: { form_i_claim_plot: true },
    })


    if (!claim) {
      return notFound(`Claim not found with ID ${claim_id}`)
    }

    if (claim.match_status === CLAIM_MATCH_STATUS.UNVERIFIED) {
      return badRequest('form_ii.adjudication_required: this claim has not been adjudicated. Use /api/claims/[id]/adjudicate first.')
    }

    if (claim.state !== CLAIM_STATES.TITLE_CLEARED) {
      return badRequest(`Claim ${claim.id} is in '${claim.state}' state; must be in TITLE_CLEARED state to sign Form-II`)
    }

    const resolver = new FormIIResolver()
    await resolver.resolve(claim.id, form_data ? { form_data } : undefined)

    const signatureEntry = {
      signer: user?.name || user?.email || 'Colliery Manager',
      signer_id: user?.id ? String(user.id) : 'sys-unit-mgr',
      role: ROLE_NAMES.COLLIERY_MANAGER,
      signed_at: new Date().toISOString(),
      permission: 'claim.sign_form_ii',
      remarks: remarks.trim(),
    }

    // Upsert or create document_instance
    let instance = await db.document_instance.findFirst({
      where: {
        template_code: { in: ['CLAIM_FORM_II', 'FORM_II'] },
        application_id: claim.id,
      },
    })

    const now = new Date()

    if (instance) {
      instance = await db.document_instance.update({
        where: { document_instance_id: instance.document_instance_id },
        data: {
          template_code: 'CLAIM_FORM_II',
          status: 'COMPLETED',
          signature_data_json: [signatureEntry] as any,
          updt_ts: now,
          updt_by: user?.id ? String(user.id) : 'system',
        },
      })
    } else {
      instance = await db.document_instance.create({
        data: {
          document_instance_id: randomUUID(),
          template_code: 'CLAIM_FORM_II',
          application_id: claim.id,
          context_id: (claim as any).proposal_id || claim.id,
          context_type: 'form_i_claim',
          status: 'COMPLETED',
          signature_data_json: [signatureEntry] as any,
          entry_by: user?.id ? String(user.id) : 'system',
          updt_by: user?.id ? String(user.id) : 'system',
        },
      })
    }

    // Transition claim state to FormIISigned
    await db.form_i_claim.update({
      where: { id: claim.id },
      data: {
        state: CLAIM_STATES.FORM_II_SIGNED,
        updt_ts: now,
        updt_by: user?.id ? String(user.id) : 'system',
      },
    })

    return ok({
      success: true,
      message: 'Form-II generated and signed successfully',
      instance,
      claim_id: claim.id,
      state: CLAIM_STATES.FORM_II_SIGNED,
    })
  } catch (e) {
    return serverError('Failed to generate/sign Form-II', e instanceof Error ? e.message : String(e))
  }
}
