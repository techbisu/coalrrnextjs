// POST /api/claims/publish-form-iii — Publish Form-III 21-day statutory notice and initiate workflow freeze
import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { randomUUID } from 'crypto'
import { claimRepository } from '@/infrastructure/di/Container'

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser()
    const body = await readJson<any>(req)
    const { claim_id, window_days = 21 } = body || {}

    if (!claim_id) {
      return badRequest('claim_id is required')
    }

    const claim = await db.form_i_claim.findFirst({
      where: {
        OR: [{ id: claim_id }, { claim_code: claim_id }],
      },
      include: {
        form_i_claim_plot: true,
      },
    })

    if (!claim) {
      return badRequest(`Claim not found with ID ${claim_id}`)
    }

    const now = new Date()
    const expiresAt = new Date(now.getTime() + window_days * 24 * 60 * 60 * 1000)
    const proposalId = (claim as any).proposal_id || claim.id

    // Check existing document_instance for Form-III or create one
    let form3Doc = await db.document_instance.findFirst({
      where: {
        template_code: { in: ['CLAIM_FORM_III', 'FORM_III'] },
        application_id: claim.id,
      },
    })

    if (!form3Doc) {
      form3Doc = await db.document_instance.create({
        data: {
          document_instance_id: randomUUID(),
          template_code: 'CLAIM_FORM_III',
          application_id: claim.id,
          context_id: proposalId,
          context_type: 'form_i_claim',
          status: 'COMPLETED',
          entry_by: user?.id || 'system',
          updt_by: user?.id || 'system',
        },
      })
    }

    // Record publication notice and apply workflow freezes via repository
    await claimRepository.recordPublicationNotice({
      claimId: claim.id,
      proposalId,
      windowDays: window_days,
      now,
      expiresAt,
      userId: user?.id,
    })

    // Advance Form-I Claim state to Published / PublicWindow
    await db.form_i_claim.update({
      where: { id: claim.id },
      data: {
        status: 'Published',
        updt_ts: now,
      },
    })

    return ok({
      success: true,
      claim_id: claim.id,
      state: 'Published',
      public_window_days: window_days,
      published_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      web_url: `/public/form-iii/${claim.id}`,
      document_instance_id: form3Doc.document_instance_id,
    })
  } catch (e) {
    return serverError('Failed to publish Form-III notice', e instanceof Error ? e.message : String(e))
  }
}
