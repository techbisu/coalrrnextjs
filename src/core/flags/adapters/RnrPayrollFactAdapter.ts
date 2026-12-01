import { IFactSourceAdapter } from '../interfaces/IFactSourceAdapter'
import { CHECKABLE_ENTITY_TYPES, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { db } from '@/lib/db'
import { WORKFLOW_STAGE, dbValueToWorkflowStage } from '@/core/config/workflow-stages'

/**
 * RnrPayrollFactAdapter
 *
 * Resolves authoritative domain data, derived facts, and statutory parameters
 * for Rehabilitation & Resettlement (R&R) Asset Payrolls (rnr_payroll).
 * Primary key `entityId` is the `rnr.payroll.id` or `public.rnr_asset_payroll.id` UUID/text.
 */
export class RnrPayrollFactAdapter implements IFactSourceAdapter {
  readonly entityType = CHECKABLE_ENTITY_TYPES.RNR_PAYROLL

  async resolveDomainFacts(entityId: string): Promise<Record<string, any>> {
    // 1. Primary Strategy: Query canonical rnr.payroll & rnr.payroll_line via raw query
    const rawRows =
      typeof (db as any)?.$queryRaw === 'function'
        ? await db.$queryRaw<any[]>`
      SELECT 
        p.id,
        p.payroll_code,
        p.proposal_id,
        ap.proj_cd,
        p.acq_mode_id,
        p.rr_award_no,
        p.state,
        p.family_count,
        p.total_award,
        p.is_rfctlarr_mode,
        p.meta,
        COUNT(l.id)::int AS line_count,
        COALESCE(SUM(l.amount), 0)::numeric AS line_total,
        COUNT(CASE WHEN l.payee_pan_hash IS NULL OR pf.pan_verified IS NOT TRUE THEN 1 END)::int AS unverified_pan_count
      FROM rnr.payroll p
      LEFT JOIN acquisition.acq_proposal ap ON ap.proposal_id = p.proposal_id
      LEFT JOIN rnr.payroll_line l ON l.payroll_id = p.id
      LEFT JOIN paf.paf_family pf ON l.paf_id = pf.paf_id
      WHERE p.id = ${entityId}
      GROUP BY p.id, p.payroll_code, p.proposal_id, ap.proj_cd, p.acq_mode_id, p.rr_award_no, p.state, p.family_count, p.total_award, p.is_rfctlarr_mode, p.meta
    `.catch(() => [] as any[])
        : []

    if (rawRows.length > 0) {
      const r = rawRows[0]
      const headerTotal = Number(r.total_award || 0)
      const linesSum = Number(r.line_total || 0)
      const lineCount = Number(r.line_count || 0)
      const unverifiedPanCount = Number(r.unverified_pan_count || 0)
      const isReconciled = lineCount > 0 && Math.abs(linesSum - headerTotal) < 0.01
      const acqModeId = r.acq_mode_id
        ? Number(r.acq_mode_id)
        : Boolean(r.is_rfctlarr_mode)
          ? ACQ_MODE_ID.RFCTLARR
          : 0
      const isRfctlarr = Boolean(r.is_rfctlarr_mode || acqModeId === ACQ_MODE_ID.RFCTLARR)
      const hasAwardNo = Boolean(r.rr_award_no)
      const isApproved = dbValueToWorkflowStage(r.state) === WORKFLOW_STAGE.RNR_AWARD_APPROVED || dbValueToWorkflowStage(r.state) === WORKFLOW_STAGE.APPROVED
      const hasUnverifiedPan = unverifiedPanCount > 0

      let metaObj: Record<string, any> = {}
      if (r.meta) {
        try {
          metaObj = typeof r.meta === 'string' ? JSON.parse(r.meta) : (r.meta as Record<string, any>)
        } catch {
          metaObj = {}
        }
      }

      return {
        payroll_id: r.id,
        payroll_code: r.payroll_code,
        proposal_id: r.proposal_id,
        proj_cd: r.proj_cd,
        state: r.state,
        status: r.state,
        stage: r.state,
        current_state: r.state,
        // Legacy show_if compatibility key backed by rnr.payroll.state
        current_stage_cd: r.state,
        is_approved: isApproved,
        has_award_no: hasAwardNo,
        award_no: r.rr_award_no,
        rr_award_no: r.rr_award_no,
        total_award_amount: headerTotal,
        total_award: headerTotal,
        family_count: Number(r.family_count || 0),
        line_count: lineCount,
        valuation_reconciled: isReconciled,
        has_unverified_pan: hasUnverifiedPan,
        is_rfctlarr_mode: isRfctlarr,
        acq_mode_id: acqModeId,
        ...metaObj,
      }
    }

    // 2. Fallback Strategy: typed Prisma models rnr.payroll (model `payroll`) + rnr.payroll_line (model `payroll_line`)
    //    The previous `(db as any).rnr_asset_payroll` delegate never existed (only a compatibility VIEW does) and crashed.
    try {
      const payroll = await db.payroll.findUnique({
        where: { id: entityId },
        include: { acq_proposal: { select: { proj_cd: true } } },
      })

      if (payroll) {
        // No Prisma relation payroll->payroll_line; query lines directly.
        const lines = await db.payroll_line.findMany({
          where: { payroll_id: entityId },
        })
        const lineTotal = lines.reduce(
          (acc, l) => acc + Number(l.amount ?? 0),
          0
        )
        const headerTotal = Number(payroll.total_award ?? 0)
        const isReconciled = lines.length > 0 && Math.abs(lineTotal - headerTotal) < 0.01

        let metaObj: Record<string, any> = {}
        if (payroll.meta) {
          try {
            metaObj =
              typeof payroll.meta === 'string'
                ? JSON.parse(payroll.meta)
                : (payroll.meta as Record<string, any>)
          } catch {
            metaObj = {}
          }
        }

        const acqModeId = payroll.acq_mode_id
          ? Number(payroll.acq_mode_id)
          : payroll.is_rfctlarr_mode
            ? ACQ_MODE_ID.RFCTLARR
            : 0
        const isRfctlarr = Boolean(payroll.is_rfctlarr_mode || acqModeId === ACQ_MODE_ID.RFCTLARR)
        const hasAwardNo = Boolean(payroll.rr_award_no)
        const isApproved = dbValueToWorkflowStage(payroll.state) === WORKFLOW_STAGE.RNR_AWARD_APPROVED || dbValueToWorkflowStage(payroll.state) === WORKFLOW_STAGE.APPROVED

        const hasUnverifiedPan = lines.some(
          (l) => l.payee_pan_hash === null
        )

        return {
          payroll_id: payroll.id,
          payroll_code: payroll.payroll_code,
          proposal_id: payroll.proposal_id,
          proj_cd: payroll.acq_proposal?.proj_cd || undefined,
          state: payroll.state,
          status: payroll.state,
          stage: payroll.state,
          current_state: payroll.state,
          // Legacy show_if compatibility key backed by rnr.payroll.state
          current_stage_cd: payroll.state,
          is_approved: isApproved,
          has_award_no: hasAwardNo,
          award_no: payroll.rr_award_no,
          rr_award_no: payroll.rr_award_no,
          total_award_amount: headerTotal,
          total_award: headerTotal,
          family_count: Number(payroll.family_count ?? 0),
          line_count: lines.length,
          valuation_reconciled: isReconciled,
          has_unverified_pan: hasUnverifiedPan,
          is_rfctlarr_mode: isRfctlarr,
          acq_mode_id: acqModeId,
          ...metaObj,
        }
      }
    } catch {
      // Prisma query fallback silently failed
    }

    return {}
  }
}
