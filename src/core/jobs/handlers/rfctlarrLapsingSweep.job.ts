/**
 * src/core/jobs/handlers/rfctlarrLapsingSweep.job.ts
 *
 * RFCTLARR Section 25 Statutory Lapsing Watchdog Background Job (DEC-5, R6).
 *
 * Runs periodically to sweep open RFCTLARR proposals where Section 11 has been
 * published, monitoring the statutory 12-month deadline for Section 19 declaration.
 * Dispatches early warnings (60 days), critical alerts (30 days), and statutory lapse notifications.
 */

import { db } from '@/lib/db'
import { proposalConfig } from '@/core/config/proposal.config'
import { Audit } from '@/core/audit/services/AuditService'
import { processNotificationEvent } from './processNotificationEvent.job'
import { RfctlarrStatutoryWatchdog } from '@/modules/land-acquisition/services/RfctlarrStatutoryWatchdog'

export interface RfctlarrLapsingSweepPayload {
  asOfDate?: Date | string
}

export interface RfctlarrLapsingSweepResult {
  swept_count: number
  warned_count: number
  critical_count: number
  lapsed_count: number
  proposals: Array<{
    proposal_id: string
    proposal_no: string
    status: string
    days_remaining: number | null
  }>
}

export async function rfctlarrLapsingSweepJob(
  payload?: RfctlarrLapsingSweepPayload
): Promise<RfctlarrLapsingSweepResult> {
  const asOf = payload?.asOfDate ? new Date(payload.asOfDate) : new Date()

  const proposals = await db.acq_proposal.findMany({
    where: {
      acq_mode_id: 2, // Mode 2: RFCTLARR
      gazette_s11_dt: { not: null },
      s19_notified_dt: null,
      del_ts: null,
      overall_status: { notIn: [...proposalConfig.inactivePlotStatuses, 'LAPSED'] },
    },
    select: {
      proposal_id: true,
      proposal_no: true,
      acq_mode_id: true,
      gazette_s11_dt: true,
      s19_notified_dt: true,
      overall_status: true,
      area_cd: true,
    },
  })

  let warnedCount = 0
  let criticalCount = 0
  let lapsedCount = 0
  const evaluatedProposals: RfctlarrLapsingSweepResult['proposals'] = []

  for (const p of proposals) {
    const evaluation = RfctlarrStatutoryWatchdog.evaluateProposal(p, asOf)

    evaluatedProposals.push({
      proposal_id: p.proposal_id,
      proposal_no: p.proposal_no,
      status: evaluation.status,
      days_remaining: evaluation.daysRemaining,
    })

    if (evaluation.isLapsed) {
      lapsedCount++
      try {
        await Audit.logCustomAction({
          activity: `RFCTLARR S25 LAPSE: Proposal ${p.proposal_no} has lapsed due to failure to declare Section 19 within 12 months of Section 11 publication.`,
          userId: 'system',
        })

        // Notify both GM L&RE and Area Land Officer
        await processNotificationEvent({
          recipient_role: 'gmlre',
          channel: 'IN_APP',
          title: `STATUTORY LAPSE: Proposal ${p.proposal_no} Lapsed under Section 25`,
          message: evaluation.message,
          entity_id: p.proposal_id,
          module: 'acquisition',
        } as any).catch(() => {})

        await processNotificationEvent({
          recipient_role: 'area_land_officer',
          channel: 'IN_APP',
          title: `STATUTORY LAPSE: Proposal ${p.proposal_no} Lapsed under Section 25`,
          message: evaluation.message,
          entity_id: p.proposal_id,
          module: 'acquisition',
        } as any).catch(() => {})
      } catch {}
    } else if (evaluation.isCritical) {
      criticalCount++
      try {
        await processNotificationEvent({
          recipient_role: 'area_land_officer',
          channel: 'IN_APP',
          title: `URGENT DEADLINE: Proposal ${p.proposal_no} Section 19 Declaration (${evaluation.daysRemaining} days left)`,
          message: evaluation.message,
          entity_id: p.proposal_id,
          module: 'acquisition',
        } as any).catch(() => {})
      } catch {}
    } else if (evaluation.isWarning) {
      warnedCount++
      try {
        await processNotificationEvent({
          recipient_role: 'area_land_officer',
          channel: 'IN_APP',
          title: `Statutory Warning: Proposal ${p.proposal_no} Section 19 Declaration (${evaluation.daysRemaining} days left)`,
          message: evaluation.message,
          entity_id: p.proposal_id,
          module: 'acquisition',
        } as any).catch(() => {})
      } catch {}
    }
  }

  return {
    swept_count: proposals.length,
    warned_count: warnedCount,
    critical_count: criticalCount,
    lapsed_count: lapsedCount,
    proposals: evaluatedProposals,
  }
}
