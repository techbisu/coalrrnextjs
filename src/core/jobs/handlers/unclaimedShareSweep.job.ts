import { db } from '@/lib/db'
import { nowEpoch } from '@/shared/utils/epoch'
import { EventBus } from '@/core/notifications/EventBus'
import { Audit } from '@/core/audit/services/AuditService'

export interface UnclaimedShareSweepResult {
  swept_count: number
  total_acres: number
  share_reg_ids: string[]
}

/**
 * 60-Day Unclaimed Share Statutory Background Sweep Job (B6 / M3)
 *
 * Scans claims.share_register for UNCLAIMED shares where register_locked_ts was set
 * more than 60 days ago (60 * 86400 seconds).
 * Routes these shares to State Land Revenue Escrow / Tribunal allocation.
 */
export async function unclaimedShareSweepJob(): Promise<UnclaimedShareSweepResult> {
  const currentEpoch = Number(nowEpoch())
  const sixtyDaysSeconds = 60 * 24 * 60 * 60
  const cutoffEpoch = currentEpoch - sixtyDaysSeconds

  const expiredShares = await db.share_register.findMany({
    where: {
      share_status: 'UNCLAIMED',
      register_locked_ts: {
        not: null,
        lte: BigInt(cutoffEpoch),
      },
      claim_id: null,
    },
    include: {
      khatian_share: true,
    },
    take: 100,
  })

  let sweptCount = 0
  let totalAcres = 0
  const sweptIds: string[] = []

  for (const share of expiredShares) {
    const acres = Number(share.khatian_share?.share_acres || 0)

    await db.share_register.update({
      where: { share_reg_id: share.share_reg_id },
      data: {
        share_status: 'ESCROW_TRIBUNAL',
        updt_by: 'SYSTEM:unclaimedShareSweep',
        updt_ts: nowEpoch(),
      },
    })

    await EventBus.publish({
      event_name: 'SHARE_ROUTED_TO_ESCROW',
      module: 'FORM_I_CLAIM',
      entity_id: share.share_reg_id,
      user_id: 'SYSTEM',
      data: {
        share_reg_id: share.share_reg_id,
        proposal_id: share.proposal_id,
        plot_id: String(share.plot_id),
        acres,
      },
    })

    await Audit.logCustomAction({
      activity: `UNCLAIMED_SHARE_ESCROW: Share ${share.share_reg_id} (plot: ${share.plot_id}, ${acres} acres) past 60-day window routed to State Escrow/Tribunal`,
      userId: 'SYSTEM',
    })

    sweptCount++
    totalAcres += acres
    sweptIds.push(share.share_reg_id)
  }

  return {
    swept_count: sweptCount,
    total_acres: totalAcres,
    share_reg_ids: sweptIds,
  }
}
