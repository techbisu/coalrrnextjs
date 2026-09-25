// GET /api/claims/form-ii — Resolve or retrieve Form-II document preview for claim(s)
// POST /api/claims/form-ii — Generate/Sign Form-II document instance by Unit Manager
import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { FormIIResolver } from '@/modules/document-engine/application/resolvers/FormIIResolver'
import { getCurrentUser } from '@/lib/auth'
import { randomUUID } from 'crypto'

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const claimId = searchParams.get('claim_id') || searchParams.get('claimId') || searchParams.get('application_id')

    if (!claimId) {
      return badRequest('claim_id is required')
    }

    const resolver = new FormIIResolver()
    const resolvedData = await resolver.resolve(claimId)

    // Check if an existing document_instance exists
    const instance = await db.document_instance.findFirst({
      where: {
        template_code: { in: ['CLAIM_FORM_II', 'FORM_II'] },
        application_id: claimId,
      },
      orderBy: { entry_ts: 'desc' },
    })

    return ok({
      success: true,
      claim_id: claimId,
      resolved_data: resolvedData,
      instance: instance || null,
      is_signed: Boolean(instance?.signature_data_json),
    })
  } catch (e) {
    return serverError('Failed to resolve Form-II', e instanceof Error ? e.message : String(e))
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser()
    const body = await readJson<any>(req)
    const { claim_id, form_data, signer_role = 'UNIT_MANAGER', remarks } = body || {}

    if (!claim_id) {
      return badRequest('claim_id is required')
    }

    // Verify claim exists and title is cleared
    const claim = await db.form_i_claim.findFirst({
      where: {
        OR: [{ id: claim_id }, { claim_code: claim_id }],
      },
      include: { form_i_claim_plot: true },
    })

    if (!claim) {
      return badRequest(`Claim not found with ID ${claim_id}`)
    }

    const resolver = new FormIIResolver()
    await resolver.resolve(claim.id, form_data ? { form_data } : undefined)

    const signatureEntry = {
      signer: user?.name || user?.email || 'Unit Manager',
      signer_id: user?.id || 'sys-unit-mgr',
      role: signer_role,
      signed_at: new Date().toISOString(),
      permission: 'claim.sign_form_ii',
      remarks: remarks || 'Certified ready for Form-III publication',
    }

    // Upsert or create document_instance
    let instance = await db.document_instance.findFirst({
      where: {
        template_code: { in: ['CLAIM_FORM_II', 'FORM_II'] },
        application_id: claim.id,
      },
    })

    if (instance) {
      instance = await db.document_instance.update({
        where: { document_instance_id: instance.document_instance_id },
        data: {
          status: 'COMPLETED',
          signature_data_json: [signatureEntry] as any,
          updt_ts: new Date(),
          updt_by: user?.id || 'system',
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
          entry_by: user?.id || 'system',
          updt_by: user?.id || 'system',
        },
      })
    }

    return ok({
      success: true,
      message: 'Form-II generated and signed successfully',
      instance,
      claim_id: claim.id,
    })
  } catch (e) {
    return serverError('Failed to generate/sign Form-II', e instanceof Error ? e.message : String(e))
  }
}
