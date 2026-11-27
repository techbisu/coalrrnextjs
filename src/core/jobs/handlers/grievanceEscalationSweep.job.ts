import { db } from '@/lib/db'
import { EventBus } from '@/core/notifications/EventBus'
import { Audit } from '@/core/audit/services/AuditService'

export interface GrievanceEscalationSweepResult {
  escalated_count: number
  grievance_codes: string[]
}

/**
 * Statutory 30-Day Grievance Escalation Sweep (M1 / S3)
 *
 * Scans open grievances in claims.grievance where sla_due_at <= NOW()
 * and escalates capa_status from 'OPEN' to 'ESCALATED' for Area/HQ intervention.
 */
export async function grievanceEscalationSweepJob(): Promise<GrievanceEscalationSweepResult> {
  const now = new Date()

  const overdueGrievances = await db.grievance.findMany({
    where: {
      capa_status: 'OPEN',
      sla_due_at: { lte: now },
    },
    take: 100,
  })

  let escalatedCount = 0
  const escalatedCodes: string[] = []

  for (const grv of overdueGrievances) {
    await db.grievance.update({
      where: { id: grv.id },
      data: {
        capa_status: 'ESCALATED',
        resolution_type: 'ESCALATED',
        resolution_note: 'Automatically escalated to Area Redressal Committee: statutory 30-day SLA elapsed without colliery resolution.',
        updt_ts: new Date(),
        updt_by: 'SYSTEM:grievanceEscalationSweep',
      },
    })

    await EventBus.publish({
      event_name: 'GRIEVANCE_ESCALATED',
      module: 'FORM_I_CLAIM',
      entity_id: grv.id,
      user_id: 'SYSTEM',
      data: {
        grievance_code: grv.grievance_code,
        complainant_name: grv.complainant_name,
        sla_due_at: grv.sla_due_at.toISOString(),
      },
    })

    await Audit.logCustomAction({
      activity: `GRIEVANCE_ESCALATED: Statutory SLA elapsed for grievance ${grv.grievance_code}. Escalated to Area committee.`,
      userId: 'SYSTEM',
    })

    escalatedCount++
    escalatedCodes.push(grv.grievance_code)
  }

  return {
    escalated_count: escalatedCount,
    grievance_codes: escalatedCodes,
  }
}
