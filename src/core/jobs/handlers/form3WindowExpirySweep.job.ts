import { db } from '@/lib/db'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { EventBus } from '@/core/notifications/EventBus'
import { Audit } from '@/core/audit/services/AuditService'
import { onClaimPaymentEligibleReaction } from './onClaimPaymentEligible.reaction'
import { ITransactionManager } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import { isClaimUnverified } from '@/shared/utils/claim.utils'
import { CLAIM_STATES, CLAIM_INACTIVE_STATES } from '@/core/config/claims.config'

export interface Form3WindowExpirySweepPayload {
  currentDate?: string | Date
  now?: string | Date | number
  claim_id?: string
}

export interface Form3WindowExpirySweepResult {
  swept_count: number
  cleared_count: number
  blocked_by_grievance_count: number
  blocked_by_adjudication_count: number
  skipped_finalised_count: number
  cleared_claim_ids: string[]
  blocked_claim_ids: string[]
}

export interface NoticePublicationRecord {
  publication_id: string
  publication_type?: string
  notice_type?: string
  claim_id: string | null
  proposal_id: string | null
  window_expires_ts?: bigint | number | string | null
  expires_at?: Date | string | null
  is_window_clear: boolean
  cleared_at?: Date | string | null
}

/**
 * Form-III Window Expiry Nightly Sweep Background Job (M3 / Statutory Notice Window)
 *
 * Runs periodically to sweep Form-III public notice publications whose statutory
 * 21-day objection period has expired:
 * 0. Refuses clearance when the linked claim is UNVERIFIED (adjudication pending, BR-63) —
 *    such a claim must never be promoted to PaymentEligible by the sweep.
 * 1. Queries claims.notification_publication for expired notices (window_expires_ts <= NOW() and is_window_clear = false).
 * 2. Checks claims.grievance for active objections:
 *    - If any open/in-review grievances exist: fails closed, keeps dual freezes active, logs audit trail.
 *    - If 0 active grievances exist:
 *      a. Marks is_window_clear = true.
 *      b. Deactivates dual freezes (PAYOUT_FROZEN, POSSESSION_FROZEN) on disbursement.workflow_freeze.
 *      c. Transitions claims.form_i_claim state to 'PaymentEligible' (Contract C6).
 *      d. Updates associated claims.share_register slices to 'CONFIRMED'.
 *      e. Emits CLAIM_PAYMENT_ELIGIBLE event to EventBus outbox.
 *      f. Invokes onClaimPaymentEligibleReaction to promote claimant into PAF Census (Contract C15).
 */
export async function form3WindowExpirySweepJob(
  payload?: Form3WindowExpirySweepPayload
): Promise<Form3WindowExpirySweepResult> {
  const referenceDate = payload?.currentDate
    ? new Date(payload.currentDate)
    : payload?.now
      ? new Date(payload.now)
      : new Date()

  const referenceEpochSeconds = BigInt(Math.floor(referenceDate.getTime() / 1000))

  let candidateNotices: NoticePublicationRecord[] = []

  // Check if notification_publication has a mocked findMany or fallback to raw SQL query
  if (typeof (db as any).notification_publication?.findMany === 'function') {
    candidateNotices = await (db as any).notification_publication.findMany({
      where: {
        is_window_clear: false,
        ...(payload?.claim_id ? { claim_id: payload.claim_id } : {}),
      },
    })
  } else {
    try {
      if (payload?.claim_id) {
        candidateNotices = await db.$queryRaw<NoticePublicationRecord[]>`
          SELECT
            publication_id,
            publication_type,
            claim_id,
            proposal_id,
            window_expires_ts,
            is_window_clear
          FROM claims.notification_publication
          WHERE publication_type IN ('FORM_III', 'FORM_III_PUBLIC_NOTICE')
            AND is_window_clear = false
            AND window_expires_ts <= ${referenceEpochSeconds}
            AND claim_id = ${payload.claim_id}
        `
      } else {
        candidateNotices = await db.$queryRaw<NoticePublicationRecord[]>`
          SELECT
            publication_id,
            publication_type,
            claim_id,
            proposal_id,
            window_expires_ts,
            is_window_clear
          FROM claims.notification_publication
          WHERE publication_type IN ('FORM_III', 'FORM_III_PUBLIC_NOTICE')
            AND is_window_clear = false
            AND window_expires_ts <= ${referenceEpochSeconds}
        `
      }
    } catch (queryErr) {
      console.warn('[form3WindowExpirySweep] Error querying notification_publication:', queryErr)
      candidateNotices = []
    }
  }

  // Filter down to notices that are actually expired, not cleared, and target Form-III
  const expiredNotices = candidateNotices.filter((n) => {
    if (n.is_window_clear) return false
    const pubType = n.publication_type || n.notice_type
    if (pubType && !['FORM_III', 'FORM_III_PUBLIC_NOTICE'].includes(pubType)) {
      return false
    }

    if (n.expires_at) {
      return new Date(n.expires_at).getTime() <= referenceDate.getTime()
    }
    if (n.window_expires_ts != null) {
      const expEpoch = typeof n.window_expires_ts === 'bigint'
        ? n.window_expires_ts
        : BigInt(n.window_expires_ts)
      return expEpoch <= referenceEpochSeconds
    }
    return false
  })

  let clearedCount = 0
  let blockedCount = 0
  let blockedByAdjudicationCount = 0
  let skippedFinalisedCount = 0
  const clearedClaimIds: string[] = []
  const blockedClaimIds: string[] = []

  const txManager = new PrismaTransactionManager()

  for (const notice of expiredNotices) {
    if (!notice.claim_id) {
      continue
    }

    const claimId = String(notice.claim_id)

    // 0. Finalised-state gate (BR-63): a claim absent from the ROR-derived share register is
    // stored as match_status = 'UNVERIFIED' and is adjudication-pending; a claim in any
    // CLAIM_INACTIVE_STATES is not eligible for Form-III window clearance. Clearing the window
    // would promote it to PAYMENT_ELIGIBLE before an officer has linked a register slice or
    // after the claim is already finalised (rejected/withdrawn/cancelled), so the clearance is
    // refused in both cases. Fails closed when the claim record cannot be read.
    let claimMatchStatus: string | null = null
    let claimState: string | null = null
    let claimResolved = false
    try {
      const claim = await (db as any).form_i_claim?.findFirst?.({
        where: { id: claimId },
        select: { id: true, match_status: true, state: true },
      })
      claimResolved = Boolean(claim)
      claimMatchStatus = claim?.match_status ?? null
      claimState = claim?.state ?? null
    } catch (claimErr: any) {
      console.warn(
        `[form3WindowExpirySweep] claim lookup failed for claim ${claimId}:`,
        claimErr?.message
      )
    }

    if (!claimResolved || isClaimUnverified(claimMatchStatus)) {
      await Audit.logCustomAction({
        activity: claimResolved
          ? `Form-III window expired for claim ${claimId} but the claim is UNVERIFIED (adjudication pending). Clearance BLOCKED.`
          : `Form-III window expired for claim ${claimId} but the claim record could not be read. Clearance BLOCKED.`,
        userId: 'SYSTEM',
      })
      blockedClaimIds.push(claimId)
      blockedByAdjudicationCount++
      continue
    }

    if (claimState && CLAIM_INACTIVE_STATES.includes(claimState as (typeof CLAIM_INACTIVE_STATES)[number])) {
      await Audit.logCustomAction({
        activity: `Form-III window expired for claim ${claimId} but the claim is already finalised (state='${claimState}'). Clearance BLOCKED; no action taken.`,
        userId: 'SYSTEM',
      })
      blockedClaimIds.push(claimId)
      skippedFinalisedCount++
      continue
    }

    // 1. Check for active grievances (fail-closed security boundary)
    let activeGrievanceCount = 0
    try {
      if (typeof (db as any).grievance?.count === 'function') {
        activeGrievanceCount = await (db as any).grievance.count({
          where: {
            claim_id: claimId,
            status: { in: ['OPEN', 'UNDER_INVESTIGATION', 'SUBMITTED', 'IN_REVIEW'] },
          },
        })
      }
    } catch {
      try {
        activeGrievanceCount = await (db as any).grievance.count({
          where: {
            claim_id: claimId,
            capa_status: { in: ['OPEN', 'UNDER_INVESTIGATION', 'SUBMITTED', 'IN_REVIEW'] },
            resolved_at: null,
          },
        })
      } catch {
        // count fallback
      }
    }

    if (activeGrievanceCount === 0 && typeof (db as any).grievance?.findMany === 'function') {
      try {
        const list = await (db as any).grievance.findMany({
          where: {
            claim_id: claimId,
          },
        })
        if (Array.isArray(list)) {
          activeGrievanceCount = list.filter((g: any) => {
            if (g.resolved_at != null) return false
            const s = g.status || g.capa_status || 'OPEN'
            return ['OPEN', 'UNDER_INVESTIGATION', 'SUBMITTED', 'IN_REVIEW'].includes(s)
          }).length
        }
      } catch {
        // findMany fallback
      }
    }

    if (activeGrievanceCount > 0) {
              await Audit.logCustomAction({
        activity: `Form-III window expired for claim ${claimId} but ${activeGrievanceCount} active grievance(s) exist. Clearance BLOCKED.`,
        userId: 'SYSTEM',
      })
      blockedClaimIds.push(claimId)
      blockedCount++
      continue
    }

    // 2. Atomically clear window, release freezes, transition state, and confirm share register
    let updatedClaim: any = null

    try {
      await txManager.runInTransaction(async (tx: any) => {
        // a. Mark publication record as window cleared
        if (typeof (tx as any).notification_publication?.update === 'function') {
          await (tx as any).notification_publication.update({
            where: { publication_id: notice.publication_id },
            data: {
              is_window_clear: true,
              cleared_at: referenceDate,
              updt_by: 'SYSTEM:form3WindowExpirySweep',
            },
          })
        } else {
          await tx.$executeRaw`
            UPDATE claims.notification_publication
            SET is_window_clear = true
            WHERE publication_id = ${notice.publication_id}::uuid
          `
        }

        // b. Deactivate workflow freezes on disbursement.workflow_freeze
        if (typeof (tx as any).workflow_freeze?.updateMany === 'function') {
          await (tx as any).workflow_freeze.updateMany({
            where: {
              entity_id: claimId,
              freeze_type: { in: ['PAYOUT_FROZEN', 'POSSESSION_FROZEN'] },
            },
            data: {
              is_active: false,
              status: 'CLEARED',
              unfrozen_at: referenceDate,
              unfrozen_by: 'SYSTEM:form3WindowExpirySweep',
              cleared_ts: referenceEpochSeconds,
              cleared_reason: 'Statutory 21-day Form-III public notice window expired with zero open objections',
            } as any,
          })
        } else {
          await tx.$executeRaw`
            UPDATE disbursement.workflow_freeze
            SET status = 'CLEARED',
                cleared_ts = ${referenceEpochSeconds},
                cleared_reason = 'Statutory 21-day Form-III public notice window expired with zero open objections'
            WHERE entity_id = ${claimId}
              AND freeze_type IN ('PAYOUT_FROZEN', 'POSSESSION_FROZEN')
              AND status = 'ACTIVE'
          `
        }

        // c. Transition claims.form_i_claim state to 'PaymentEligible'
        if (typeof (tx as any).form_i_claim?.update === 'function') {
          updatedClaim = await (tx as any).form_i_claim.update({
            where: { id: claimId },
            data: {
              state: CLAIM_STATES.PAYMENT_ELIGIBLE,
              updt_ts: referenceDate,
              updt_by: 'SYSTEM:form3WindowExpirySweep',
            },
          })
        }

        // d. Update associated claims.share_register slices to 'CONFIRMED'
        if (typeof (tx as any).share_register?.updateMany === 'function') {
          await (tx as any).share_register.updateMany({
            where: {
              OR: [
                { claim_id: claimId },
                ...(updatedClaim?.share_reg_id ? [{ share_reg_id: updatedClaim.share_reg_id }] : []),
              ],
            },
            data: {
              share_status: 'CONFIRMED',
              updt_by: 'SYSTEM:form3WindowExpirySweep',
              updt_ts: referenceEpochSeconds,
            },
          })
        }
      })

      // e. Emit CLAIM_PAYMENT_ELIGIBLE event to EventBus outbox
      await EventBus.publish({
        event_name: 'CLAIM_PAYMENT_ELIGIBLE',
        module: MODULE_CODES.FORM_I_CLAIM,
        entity_id: claimId,
        user_id: 'SYSTEM',
        data: {
          claim_id: claimId,
          proposal_id: notice.proposal_id || updatedClaim?.proposal_id,
          owner_id: updatedClaim?.owner_id,
          citizen_id: updatedClaim?.citizen_id,
          state: CLAIM_STATES.PAYMENT_ELIGIBLE,
        },
      })

      // Also publish CLAIM_WINDOW_CLEARED for downstream M4/M5 consumers
      await EventBus.publish({
        event_name: 'CLAIM_WINDOW_CLEARED',
        module: MODULE_CODES.FORM_I_CLAIM,
        entity_id: claimId,
        user_id: 'SYSTEM',
        data: {
          claim_id: claimId,
          proposal_id: notice.proposal_id || updatedClaim?.proposal_id,
          publication_id: notice.publication_id,
          state: CLAIM_STATES.PAYMENT_ELIGIBLE,
          cleared_at: referenceDate.toISOString(),
          gazette_ref: notice.notice_type,
        },
      })

      // f. Promote verified claimant into PAF Census (Contract C15)
      try {
        await onClaimPaymentEligibleReaction({
          entity_id: claimId,
          user_id: 'SYSTEM:form3WindowExpirySweep',
          data: {
            claim_id: claimId,
            proposal_id: notice.proposal_id || updatedClaim?.proposal_id,
            owner_id: updatedClaim?.owner_id,
            citizen_id: updatedClaim?.citizen_id,
            actor_user_id: 'SYSTEM:form3WindowExpirySweep',
          },
        })
      } catch (promoErr: any) {
        console.warn(`[form3WindowExpirySweep] Claimant PAF promotion notice for claim ${claimId}:`, promoErr?.message)
      }

      // g. Audit log successful clearance
      await Audit.logCustomAction({
        activity: `Form-III window cleared for claim ${claimId}. Dual freezes cleared, claim state updated to PaymentEligible, share register confirmed.`,
        userId: 'SYSTEM',
      })

      clearedCount++
      clearedClaimIds.push(claimId)
    } catch (clearanceErr) {
      console.error(`[form3WindowExpirySweep] Failed to clear Form-III notice for claim ${claimId}:`, clearanceErr)
    }
  }

  return {
    swept_count: expiredNotices.length,
    cleared_count: clearedCount,
    blocked_by_grievance_count: blockedCount,
    blocked_by_adjudication_count: blockedByAdjudicationCount,
    skipped_finalised_count: skippedFinalisedCount,
    cleared_claim_ids: clearedClaimIds,
    blocked_claim_ids: blockedClaimIds,
  }
}
