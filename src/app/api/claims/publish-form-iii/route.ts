// POST /api/claims/publish-form-iii — Publish Form-III 21-day statutory notice and initiate dual workflow freezes
import { ok, badRequest, notFound, forbidden, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasAnyRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { EventBus } from '@/core/notifications/EventBus'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { randomUUID } from 'crypto'
import { z } from 'zod'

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

    // Body-safeParse: claim_id and optional window_days
    const body = await req.json()
    const parsed = z.object({ claim_id: z.string(), window_days: z.number().optional() }).safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: expected { claim_id: string, window_days?: number }')
    }

    const { claim_id, window_days: owindow_days } = parsed.data
    const window_days = owindow_days ?? 21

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
      return notFound(`Claim not found with ID ${claim_id}`)
    }

    if (claim.state !== 'FormIISigned') {
      return badRequest(`Claim ${claim.id} is in '${claim.state}' state; must be 'FormIISigned' to publish Form-III notice`)
    }

    // Ensure Form-II document instance exists and has signature
    const formIIDoc = await db.document_instance.findFirst({
      where: {
        template_code: { in: ['CLAIM_FORM_II', 'FORM_II'] },
        application_id: claim.id,
        status: 'COMPLETED',
      },
    })

    if (!formIIDoc || !formIIDoc.signature_data_json) {
      return badRequest(`Form-II document has not been certified or signed for claim ${claim.id}`)
    }

    const now = new Date()
    const windowDaysNum = typeof window_days === 'number' && window_days > 0 ? window_days : 21
    const expiresAt = new Date(now.getTime() + windowDaysNum * 24 * 60 * 60 * 1000)
    const nowEpochTs = BigInt(Math.floor(now.getTime() / 1000))
    const expiresTs = BigInt(Math.floor(expiresAt.getTime() / 1000))
    const proposalId = (claim as any).proposal_id || claim.id
    const webUrl = `/public/form-iii/${claim.id}`

    let form3Doc: any = null
    const freezesCreated: any[] = []

    await db.$transaction(async (tx) => {
      // 1. Create or get Form-III document instance
      form3Doc = await tx.document_instance.findFirst({
        where: {
          template_code: { in: ['CLAIM_FORM_III', 'FORM_III'] },
          application_id: claim.id,
        },
      })

      if (!form3Doc) {
        form3Doc = await tx.document_instance.create({
          data: {
            document_instance_id: randomUUID(),
            template_code: 'CLAIM_FORM_III',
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
      const isUuid = (val: string | null | undefined): boolean =>
        typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val)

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

      // 3. Apply dual workflow freezes to disbursement.workflow_freeze
      // Freeze 1: PAYOUT_FROZEN
      const freeze1 = await tx.workflow_freeze.create({
        data: {
          freeze_id: randomUUID(),
          entity_type: 'FORM_I_CLAIM',
          entity_id: claim.id,
          freeze_type: 'PAYOUT_FROZEN',
          reason: 'Statutory 21-day Form-III public objection period active',
          status: 'ACTIVE',
          created_ts: nowEpochTs,
        },
      })
      freezesCreated.push({
        freeze_id: freeze1.freeze_id,
        freeze_type: freeze1.freeze_type,
        entity_type: freeze1.entity_type,
        entity_id: freeze1.entity_id,
        reason: freeze1.reason,
        is_active: true,
        status: freeze1.status,
        created_ts: freeze1.created_ts.toString(),
      })

      // Freeze 2: POSSESSION_FROZEN
      const freeze2 = await tx.workflow_freeze.create({
        data: {
          freeze_id: randomUUID(),
          entity_type: 'FORM_I_CLAIM',
          entity_id: claim.id,
          freeze_type: 'POSSESSION_FROZEN',
          reason: 'Statutory 21-day Form-III notice window active',
          status: 'ACTIVE',
          created_ts: nowEpochTs,
        },
      })
      freezesCreated.push({
        freeze_id: freeze2.freeze_id,
        freeze_type: freeze2.freeze_type,
        entity_type: freeze2.entity_type,
        entity_id: freeze2.entity_id,
        reason: freeze2.reason,
        is_active: true,
        status: freeze2.status,
        created_ts: freeze2.created_ts.toString(),
      })

      // 4. Advance Form-I Claim state to Published
      await tx.form_i_claim.update({
        where: { id: claim.id },
        data: {
          state: 'Published',
          transparency_window_ends_at: expiresAt,
          updt_ts: now,
          updt_by: user?.id ? String(user.id) : 'system',
        },
      })
    })

    // 5. Publish FORM_III_PUBLISHED event to EventBus outbox
    try {
      await EventBus.publish({
        event_name: 'FORM_III_PUBLISHED',
        module: MODULE_CODES.FORM_I_CLAIM,
        entity_id: claim.id,
        user_id: user?.id ? String(user.id) : undefined,
        data: {
          claim_id: claim.id,
          proposal_id: proposalId,
          window_days: windowDaysNum,
          published_at: now.toISOString(),
          expires_at: expiresAt.toISOString(),
          freezes: ['PAYOUT_FROZEN', 'POSSESSION_FROZEN'],
        },
      })
    } catch (eventErr) {
      console.warn('[PublishFormIII] EventBus publication warning:', eventErr)
    }

    return ok({
      success: true,
      claim_id: claim.id,
      state: 'Published',
      public_window_days: windowDaysNum,
      published_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      web_url: webUrl,
      document_instance_id: form3Doc?.document_instance_id,
      freezes: freezesCreated,
    })
  } catch (e) {
    return serverError('Failed to publish Form-III notice', e instanceof Error ? e.message : String(e))
  }
}
