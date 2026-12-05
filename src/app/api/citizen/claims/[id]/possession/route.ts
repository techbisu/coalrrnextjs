// GET /api/citizen/claims/[id]/possession — Cadastral Plot Possession Status Tracker (M3)
// Uses citizen session for ownership verification.
// Returns survey status, demarcation status, Form-IV issue date, encroachment status, and S-11/mutation readiness.
import { ok, badRequest, notFound, forbidden, serverError, unauthorized } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params
    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = citizen ? null : await getCurrentUser().catch(() => null)
    const activeCitizen = citizen || empUser

    if (!activeCitizen) {
      return unauthorized('Authentication required to view possession status')
    }

    // 1. Fetch claim and plots
    const claim = await db.form_i_claim.findFirst({
      where: {
        OR: [{ id }, { claim_code: id }],
      },
      include: {
        form_i_claim_plot: true,
      },
    })

    if (!claim) {
      return notFound('Claim not found')
    }

    // 2. Citizen ownership check
    if (citizen) {
      const panHash = (citizen.pan_hash || '').toLowerCase()
      const panLast4 = citizen.pan_last4 || (citizen.pan_number ? citizen.pan_number.slice(-4) : '')
      const cPanHash = (claim.citizen_id_hash || '').toLowerCase()
      const cPanLast4 = (claim as any).pan_last4 || ''
      const isOwner =
        (cPanHash && cPanHash === panHash) ||
        (claim.citizen_id && claim.citizen_id.toLowerCase() === citizen.id.toLowerCase()) ||
        (claim.entry_by && claim.entry_by.toLowerCase() === citizen.id.toLowerCase()) ||
        (panLast4 && cPanLast4 && cPanLast4 === panLast4)

      if (!isOwner) {
        return forbidden('Access denied: claim does not belong to authenticated citizen')
      }
    }

    // 3. Check possession records linked to this claim or proposal
    const possessionRecord = await db.record.findFirst({
      where: {
        OR: [
          { claim_id: claim.id },
          ...(claim.proposal_id ? [{ proposal_id: claim.proposal_id }] : []),
        ],
      },
      orderBy: { entry_ts: 'desc' },
    })

    // 4. Check encroachment records for the proposal or plots
    const plotNumbers = (claim.form_i_claim_plot || []).map((p) => p.plot_no).filter(Boolean)
    const encroachments = claim.proposal_id
      ? await db.encroachment.findMany({
          where: {
            proposal_id: claim.proposal_id,
            eviction_status: { notIn: ['DEMOLISHED_VACATED', 'CLOSED'] },
          },
        }).catch?.(() => []) ?? []
      : []

    // 5. Check Form-IV document instance
    const formIvDoc = await db.document_instance.findFirst({
      where: {
        template_code: { in: ['FORM_IV', 'FORM_IV_POSSESSION'] },
        application_id: claim.id,
      },
    }).catch?.(() => null) ?? null

    const isSurveyCompleted = Boolean(
      possessionRecord &&
      (possessionRecord.status === 'COMPLETED' ||
        possessionRecord.status === 'SIGNED_LOCKED' ||
        possessionRecord.geofence_valid)
    )

    const isDemarcationCompleted = Boolean(
      possessionRecord &&
      (possessionRecord.pillars && Array.isArray(possessionRecord.pillars) && possessionRecord.pillars.length > 0)
    )

    const formIvIssuedAt = possessionRecord?.seller_signed_date
      ? possessionRecord.seller_signed_date.toISOString()
      : possessionRecord?.collector_signed_date
      ? possessionRecord.collector_signed_date.toISOString()
      : formIvDoc?.entry_ts
      ? formIvDoc.entry_ts.toISOString()
      : null

    const hasEncroachment = encroachments.length > 0
    const mutationReady = isSurveyCompleted && !hasEncroachment && Boolean(formIvIssuedAt)

    return ok({
      success: true,
      claim_id: claim.id,
      claim_code: claim.claim_code,
      proposal_id: claim.proposal_id,
      survey_status: isSurveyCompleted ? 'COMPLETED' : possessionRecord ? 'IN_PROGRESS' : 'PENDING',
      demarcation_status: isDemarcationCompleted ? 'DEMARCATED' : 'PENDING_SURVEY',
      form_iv_issue_date: formIvIssuedAt,
      encroachment_status: hasEncroachment ? 'ENCROACHMENT_FLAGGED' : 'CLEAR',
      encroachment_count: encroachments.length,
      mutation_readiness: mutationReady ? 'READY_FOR_S11_MUTATION' : 'AWAITING_PREREQUISITES',
      possession_status: possessionRecord?.status || 'AWAITING_FIELD_VISIT',
      plots: (claim.form_i_claim_plot || []).map((p) => ({
        plot_no: p.plot_no,
        khatian_no: p.khatian_no,
        own_share_acres: p.own_share_acres ? Number(p.own_share_acres) : 0,
      })),
    })
  } catch (err: any) {
    console.error('[GET /api/citizen/claims/[id]/possession] Error:', err)
    return serverError('Failed to fetch cadastral plot possession status', err.message)
  }
}
