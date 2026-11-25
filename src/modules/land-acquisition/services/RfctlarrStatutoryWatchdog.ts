/**
 * src/modules/land-acquisition/services/RfctlarrStatutoryWatchdog.ts
 *
 * RFCTLARR Section 25 Statutory Lapsing Watchdog Service (Module 2 / R6).
 *
 * Statutory Rule (RFCTLARR Act 2013, Section 25):
 * "Period within which declaration is to be made under section 19:
 * (1) The Collector shall make declaration under Section 19 within 12 months
 * from the date of publication of the preliminary notification under section 11:
 * Provided that where no declaration is made within twelve months aforesaid,
 * the entire proceedings for the acquisition of the land shall lapse."
 */

export type StatutoryLapsingStatus =
  | 'NOT_APPLICABLE'
  | 'PENDING_S11'
  | 'DECLARED'
  | 'ON_TRACK'
  | 'WARNING'
  | 'CRITICAL'
  | 'LAPSED'

export interface StatutoryLapsingEvaluation {
  proposalId?: string
  proposalNo?: string
  acqModeId?: number
  isRfctlarr: boolean
  s11NotifiedDt: Date | null
  s19NotifiedDt: Date | null
  s19DeadlineDt: Date | null
  daysRemaining: number | null
  isLapsed: boolean
  isWarning: boolean
  isCritical: boolean
  status: StatutoryLapsingStatus
  message: string
}

export class RfctlarrStatutoryWatchdog {
  /** Statutory timeframe: 12 calendar months under Section 25 */
  static readonly S25_STATUTORY_MONTHS = 12
  /** Warning threshold: alert raised within 60 days of lapsing */
  static readonly WARNING_THRESHOLD_DAYS = 60
  /** Critical threshold: urgent alarm within 30 days of lapsing */
  static readonly CRITICAL_THRESHOLD_DAYS = 30

  /**
   * Calculate statutory Section 19 declaration deadline (Section 11 date + 12 months).
   */
  static calculateS19Deadline(s11Date: Date): Date {
    const deadline = new Date(s11Date.getTime())
    deadline.setFullYear(deadline.getFullYear() + 1)
    return deadline
  }

  /**
   * Pure deterministic evaluator for proposal statutory lapsing status.
   */
  static evaluateProposal(
    proposal: {
      proposal_id?: string
      proposal_no?: string
      acq_mode_id?: number | bigint | null
      gazette_s11_dt?: Date | string | null
      s19_notified_dt?: Date | string | null
    },
    asOfDate: Date = new Date()
  ): StatutoryLapsingEvaluation {
    const acqModeId = proposal.acq_mode_id != null ? Number(proposal.acq_mode_id) : undefined
    // Mode 2 is RFCTLARR
    const isRfctlarr = acqModeId === 2

    if (!isRfctlarr) {
      return {
        proposalId: proposal.proposal_id,
        proposalNo: proposal.proposal_no,
        acqModeId,
        isRfctlarr: false,
        s11NotifiedDt: null,
        s19NotifiedDt: null,
        s19DeadlineDt: null,
        daysRemaining: null,
        isLapsed: false,
        isWarning: false,
        isCritical: false,
        status: 'NOT_APPLICABLE',
        message: 'Non-RFCTLARR regime; Section 25 lapsing clock not applicable.',
      }
    }

    const s11Raw = proposal.gazette_s11_dt
    if (!s11Raw) {
      return {
        proposalId: proposal.proposal_id,
        proposalNo: proposal.proposal_no,
        acqModeId,
        isRfctlarr: true,
        s11NotifiedDt: null,
        s19NotifiedDt: null,
        s19DeadlineDt: null,
        daysRemaining: null,
        isLapsed: false,
        isWarning: false,
        isCritical: false,
        status: 'PENDING_S11',
        message: 'Section 11 preliminary notification not yet published.',
      }
    }

    const s11Date = s11Raw instanceof Date ? s11Raw : new Date(s11Raw)
    const s19Raw = proposal.s19_notified_dt
    const s19Date = s19Raw ? (s19Raw instanceof Date ? s19Raw : new Date(s19Raw)) : null

    // If Section 19 already declared, the proceeding is safe from Section 25 lapsing
    if (s19Date) {
      return {
        proposalId: proposal.proposal_id,
        proposalNo: proposal.proposal_no,
        acqModeId,
        isRfctlarr: true,
        s11NotifiedDt: s11Date,
        s19NotifiedDt: s19Date,
        s19DeadlineDt: this.calculateS19Deadline(s11Date),
        daysRemaining: null,
        isLapsed: false,
        isWarning: false,
        isCritical: false,
        status: 'DECLARED',
        message: `Section 19 declaration declared on ${s11Date.toISOString().slice(0, 10)}. Statutory requirement satisfied.`,
      }
    }

    const deadline = this.calculateS19Deadline(s11Date)
    const diffMs = deadline.getTime() - asOfDate.getTime()
    const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24))

    if (daysRemaining < 0) {
      return {
        proposalId: proposal.proposal_id,
        proposalNo: proposal.proposal_no,
        acqModeId,
        isRfctlarr: true,
        s11NotifiedDt: s11Date,
        s19NotifiedDt: null,
        s19DeadlineDt: deadline,
        daysRemaining,
        isLapsed: true,
        isWarning: true,
        isCritical: true,
        status: 'LAPSED',
        message: `STATUTORY LAPSE: 12 months expired since Section 11 publication without Section 19 declaration. Statutory proceeding has LAPSED under Section 25! (Expired by ${Math.abs(daysRemaining)} days)`,
      }
    }

    if (daysRemaining <= this.CRITICAL_THRESHOLD_DAYS) {
      return {
        proposalId: proposal.proposal_id,
        proposalNo: proposal.proposal_no,
        acqModeId,
        isRfctlarr: true,
        s11NotifiedDt: s11Date,
        s19NotifiedDt: null,
        s19DeadlineDt: deadline,
        daysRemaining,
        isLapsed: false,
        isWarning: true,
        isCritical: true,
        status: 'CRITICAL',
        message: `CRITICAL STATUTORY DEADLINE: Only ${daysRemaining} days remaining before Section 19 declaration deadline (${deadline.toISOString().slice(0, 10)}). Proceedings will lapse under Section 25 if not published!`,
      }
    }

    if (daysRemaining <= this.WARNING_THRESHOLD_DAYS) {
      return {
        proposalId: proposal.proposal_id,
        proposalNo: proposal.proposal_no,
        acqModeId,
        isRfctlarr: true,
        s11NotifiedDt: s11Date,
        s19NotifiedDt: null,
        s19DeadlineDt: deadline,
        daysRemaining,
        isLapsed: false,
        isWarning: true,
        isCritical: false,
        status: 'WARNING',
        message: `STATUTORY WARNING: ${daysRemaining} days remaining before Section 19 declaration deadline (${deadline.toISOString().slice(0, 10)}). Expedite Collector application and cost deposit.`,
      }
    }

    return {
      proposalId: proposal.proposal_id,
      proposalNo: proposal.proposal_no,
      acqModeId,
      isRfctlarr: true,
      s11NotifiedDt: s11Date,
      s19NotifiedDt: null,
      s19DeadlineDt: deadline,
      daysRemaining,
      isLapsed: false,
      isWarning: false,
      isCritical: false,
      status: 'ON_TRACK',
      message: `Section 19 declaration on track. ${daysRemaining} days remaining until statutory deadline (${deadline.toISOString().slice(0, 10)}).`,
    }
  }
}
