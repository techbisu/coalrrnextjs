// GET /api/citizen/claims/form-iii-batch — Citizen-safe endpoint for Form-III statutory notice batches
// Uses citizen session (getCurrentCitizen) and verifies citizen session ownership or public notices.
import { ok, badRequest, notFound, forbidden, serverError, unauthorized } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'
import { hasRole } from '@/core/authorization/utils/auth-user-guards'
import { CLAIM_STATES } from '@/core/config/claims.config'

export async function GET(req: NextRequest) {
  try {
    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = await getCurrentUser().catch(() => null)
    const activeCitizen = citizen || (empUser && (empUser.tenant_id === 'public' || hasRole(empUser, 'citizen')) ? empUser : null)

    if (!activeCitizen && !empUser) {
      return unauthorized('Citizen authentication required to view Form-III notices')
    }

    // 1. Fetch published claims (never expose DRAFTING / UNIT_SUBMITTED claims as Form-III public notices)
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
        citizen_id_hash: true,
        citizen_id: true,
        entry_by: true,
        form_i_claim_plot: {
          select: {
            plot_no: true,
          },
        },
      },
      orderBy: { updt_ts: 'desc' },
      take: 100,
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
    console.error('[GET /api/citizen/claims/form-iii-batch] Error:', err)
    return serverError('Failed to fetch public notices', err.message)
  }
}
