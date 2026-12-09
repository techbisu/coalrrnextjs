// POST /api/claims/publish-form-iii — Publish Form-III 21-day statutory notice and initiate dual workflow freezes
// GET /api/claims/publish-form-iii — Fetch active Form-III statutory public notices and workflow freezes
import { ok, badRequest, notFound, forbidden, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasAnyRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { EventBus } from '@/core/notifications/EventBus'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { randomUUID } from 'crypto'
import { z } from 'zod'
import { CLAIM_STATES } from '@/core/config/claims.config'

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['claim.view', 'dashboard.view', '*'])
    if (!auth.success) return auth.response

    // 1. Fetch published claims (never leak DRAFTING / UNIT_SUBMITTED claims with pre-populated timestamps)
    const publishedClaims = await db.form_i_claim.findMany({
      where: {
        state: {
          in: [
            CLAIM_STATES.PUBLISHED,
            CLAIM_STATES.PAYMENT_ELIGIBLE,
            CLAIM_STATES.APPROVED_FOR_COMPENSATION,
            CLAIM_STATES.PAID,
          ],
        },
      },
      select: {
        id: true,
        claim_code: true,
        claimant_name: true,
        state: true,
        transparency_window_ends_at: true,
        entry_ts: true,
        updt_ts: true,
        form_i_claim_plot: {
          select: {
            plot_no: true,
          },
        },
      },
      orderBy: { updt_ts: 'desc' },
    })

    // 2. Fetch active workflow freezes for claims
    const freezes = await db.workflow_freeze.findMany({
      where: {
        entity_type: 'FORM_I_CLAIM',
        status: 'ACTIVE',
      },
    })

    const now = Date.now()
    const notices = publishedClaims.map((c) => {
      const endsAt = c.transparency_window_ends_at ? new Date(c.transparency_window_ends_at).getTime() : null
      const daysRemaining = endsAt ? Math.max(0, Math.ceil((endsAt - now) / (1000 * 60 * 60 * 24))) : 0
      const claimFreezes = freezes.filter((f) => f.entity_id === c.id)
      const mouza = c.form_i_claim_plot?.[0]?.plot_no ? `Plot ${c.form_i_claim_plot[0].plot_no}` : 'N/A'

      return {
        id: c.id,
        claim_id: c.id,
        claim_code: c.claim_code,
        claimant_name: c.claimant_name,
        mouza,
        state: c.state,
        notice_type: 'FORM_III_PUBLIC_NOTICE',
        published_at: c.updt_ts ? c.updt_ts.toISOString() : c.entry_ts ? c.entry_ts.toISOString() : new Date().toISOString(),
        expires_at: c.transparency_window_ends_at ? c.transparency_window_ends_at.toISOString() : null,
        days_remaining: daysRemaining,
        is_window_active: daysRemaining > 0,
        freezes: claimFreezes.map((f) => ({
          freeze_id: f.freeze_id,
          freeze_type: f.freeze_type,
          status: f.status,
          reason: f.reason,
        })),
      }
    })

    return ok({ success: true, notices })
  } catch (err: any) {
    console.error('[GET /api/claims/publish-form-iii] Error:', err)
    return serverError('Failed to fetch public notices', err.message)
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['claim.publish_form_iii', 'claim.edit', '*'])
    if (!auth.success) return auth.response

    const user = auth.user
    if (
      !isPrivileged(user) &&
      !hasAnyRole(user, ['AreaLandOfficer', 'AreaGeneralManager', 'Admin', 'Super Administrator'])
    ) {
      return forbidden('Only Area Land Officers, Area General Managers, or Administrators can publish Form-III notice')
    }

    // Body-safeParse: claim_id or claim_ids or batch_id, with optional window_days
    const body = await req.json()
    const parsed = z
      .object({
        claim_id: z.string().optional(),
        claim_ids: z.array(z.string()).optional(),
        batch_id: z.string().optional(),
        window_days: z.number().optional(),
      })
      .safeParse(body)

    if (!parsed.success) {
      return badRequest('Invalid request body: expected { claim_id?: string, claim_ids?: string[], batch_id?: string, window_days?: number }')
    }

    const { claim_id, claim_ids, batch_id, window_days: owindow_days } = parsed.data
    const window_days = owindow_days ?? 21

    // Collect all target claim IDs
    const targetIdsSet = new Set<string>()
    if (claim_id) targetIdsSet.add(claim_id)
    if (batch_id) {
      batch_id.split(',').map((s) => s.trim()).filter(Boolean).forEach((id) => targetIdsSet.add(id))
    }
    if (Array.isArray(claim_ids)) {
      claim_ids.forEach((id) => targetIdsSet.add(id))
    }

    const targetIds = Array.from(targetIdsSet)
    if (targetIds.length === 0) {
      return badRequest('At least one claim_id or batch_id is required')
    }

    const claims = await db.form_i_claim.findMany({
      where: {
        OR: [{ id: { in: targetIds } }, { claim_code: { in: targetIds } }],
      },
      include: {
        form_i_claim_plot: true,
      },
    })

    if (claims.length === 0) {
      return notFound(`No claims found matching: ${targetIds.join(', ')}`)
    }

    // Validate that each claim has Form-II verified or signed
    for (const claim of claims) {
      const formIIDoc = await db.document_instance.findFirst({
        where: {
          template_code: { in: ['CLAIM_FORM_II', 'FORM_II'] },
          OR: [
            { application_id: claim.id },
            { application_id: { contains: claim.id } },
            ...(batch_id ? [{ application_id: batch_id }] : []),
          ],
        },
      })

      const hasSigs =
        formIIDoc?.signature_data_json &&
        Array.isArray(formIIDoc.signature_data_json) &&
        (formIIDoc.signature_data_json as any[]).length > 0

            if (claim.state !== CLAIM_STATES.FORM_II_SIGNED) {
        return badRequest(

          `Claim ${claim.claim_code || claim.id} must be in FORM_II_SIGNED state (currently '${claim.state}'); Form-II inquiry must be completed first.`
        )
      }
      if (!hasSigs) {
        return badRequest(
          `Claim ${claim.claim_code || claim.id} Form-II document has not been certified or signed.`
        )
      }
    }

    const now = new Date()
    const windowDaysNum = typeof window_days === 'number' && window_days > 0 ? window_days : 21
    const expiresAt = new Date(now.getTime() + windowDaysNum * 24 * 60 * 60 * 1000)
    const nowEpochTs = BigInt(Math.floor(now.getTime() / 1000))
    const expiresTs = BigInt(Math.floor(expiresAt.getTime() / 1000))

    const isUuid = (val: string | null | undefined): boolean =>
      typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val)

    const allPublishedResults: any[] = []

    await db.$transaction(async (tx) => {
      for (const claim of claims) {
        const proposalId = (claim as any).proposal_id || claim.id
        const webUrl = `/public/form-iii/${claim.id}`

        // 1. Create or get Form-III document instance
        let form3Doc = await tx.document_instance.findFirst({
          where: {
            template_code: { in: ['CLAIM_FORM_III', 'FORM_III'] },
            OR: [
              { application_id: claim.id },
              { application_id: { contains: claim.id } },
              ...(batch_id ? [{ application_id: batch_id }] : []),
            ],
          },
        })

        if (!form3Doc) {
          form3Doc = await tx.document_instance.create({
            data: {
              document_instance_id: randomUUID(),
              template_code: 'FORM_III',
              application_id: claim.id,
              context_id: proposalId,
              context_type: 'form_i_claim',
              status: 'COMPLETED',
              entry_by: user?.id ? String(user.id) : 'system',
              updt_by: user?.id ? String(user.id) : 'system',
            },
          })
        }

        // 2. Insert publication notice into claims.notification_publication
        const pubId = randomUUID()
        try {
          await tx.$executeRaw`
            INSERT INTO claims.notification_publication (
              publication_id,
              publication_type,
              entity_type,
              entity_id,
              claim_id,
              proposal_id,
              window_days,
              published_ts,
              window_expires_ts,
              is_window_clear,
              web_url
            ) VALUES (
              ${pubId}::uuid,
              'FORM_III',
              'FORM_I_CLAIM',
              ${isUuid(claim.id) ? `${claim.id}::uuid` : null},
              ${claim.id},
              ${isUuid(proposalId) ? `${proposalId}::uuid` : null},
              ${windowDaysNum},
              ${nowEpochTs},
              ${expiresTs},
              false,
              ${webUrl}
            )
          `
        } catch (pubErr) {
          console.warn('[PublishFormIII] notification_publication raw insert:', pubErr)
        }

        // 3. Apply dual workflow freezes to disbursement.workflow_freeze under BR-08
        // Freeze 1: PAYOUT_FROZEN
        const freeze1 = await tx.workflow_freeze.create({
          data: {
            freeze_id: randomUUID(),
            entity_type: 'FORM_I_CLAIM',
            entity_id: claim.id,
            freeze_type: 'PAYOUT_FROZEN',
            reason: 'Statutory 21-day Form-III public objection period active (BR-08)',
            status: 'ACTIVE',
            created_ts: nowEpochTs,
          },
        })

        // Freeze 2: POSSESSION_FROZEN
        const freeze2 = await tx.workflow_freeze.create({
          data: {
            freeze_id: randomUUID(),
            entity_type: 'FORM_I_CLAIM',
            entity_id: claim.id,
            freeze_type: 'POSSESSION_FROZEN',
            reason: 'Statutory 21-day Form-III notice window active (BR-08)',
            status: 'ACTIVE',
            created_ts: nowEpochTs,
          },
        })

        // 4. Advance Form-I Claim state to Published
        await tx.form_i_claim.update({
          where: { id: claim.id },
          data: {
            state: CLAIM_STATES.PUBLISHED,
            transparency_window_ends_at: expiresAt,
            updt_ts: now,
            updt_by: user?.id ? String(user.id) : 'system',
          },
        })

        allPublishedResults.push({
          claim_id: claim.id,
          claim_code: claim.claim_code,
          claimant_name: claim.claimant_name,
          state: CLAIM_STATES.PUBLISHED,
          public_window_days: windowDaysNum,
          published_at: now.toISOString(),
          expires_at: expiresAt.toISOString(),
          document_instance_id: form3Doc?.document_instance_id,
          freezes: [
            { freeze_id: freeze1.freeze_id, entity_type: 'FORM_I_CLAIM', entity_id: claim.id, freeze_type: 'PAYOUT_FROZEN', status: 'ACTIVE', is_active: true },
            { freeze_id: freeze2.freeze_id, entity_type: 'FORM_I_CLAIM', entity_id: claim.id, freeze_type: 'POSSESSION_FROZEN', status: 'ACTIVE', is_active: true },
          ],
        })
      }
    })

    // 5. Publish FORM_III_PUBLISHED event to EventBus outbox
    for (const res of allPublishedResults) {
      try {
        await EventBus.publish({
          event_name: 'FORM_III_PUBLISHED',
          module: MODULE_CODES.FORM_I_CLAIM,
          entity_id: res.claim_id,
          user_id: user?.id ? String(user.id) : undefined,
          data: {
            claim_id: res.claim_id,
            window_days: windowDaysNum,
            published_at: now.toISOString(),
            expires_at: expiresAt.toISOString(),
            freezes: ['PAYOUT_FROZEN', 'POSSESSION_FROZEN'],
          },
        })
      } catch (eventErr) {
        console.warn('[PublishFormIII] EventBus publication warning:', eventErr)
      }
    }

    const firstResult = allPublishedResults[0]
    return ok({
      success: true,
      published_count: allPublishedResults.length,
      claims: allPublishedResults,
      state: firstResult?.state,
      claim_id: firstResult?.claim_id,
      claim_code: firstResult?.claim_code,
      freezes: firstResult?.freezes,
      web_url: firstResult ? `/public/form-iii/${firstResult.claim_id}` : undefined,
      public_window_days: windowDaysNum,
      published_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
    })
  } catch (e) {
    console.error('[POST /api/claims/publish-form-iii] Error:', e)
    return serverError('Failed to publish Form-III notice', e instanceof Error ? e.message : String(e))
  }
}
