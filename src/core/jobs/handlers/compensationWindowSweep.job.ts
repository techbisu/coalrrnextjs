import { db } from '@/lib/db';
import Decimal from 'decimal.js';
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config';
import { EventBus } from '@/core/notifications/EventBus';
import { Audit } from '@/core/audit/services/AuditService';

export interface CompensationWindowSweepResult {
  swept_count: number;
  total_unclaimed_amount: string;
  payroll_ids: string[];
}

/**
 * Compensation Window Sweep Background Job (M4 / Checklist CL-1.1)
 *
 * Runs periodically to sweep compensation payrolls whose statutory 60-day
 * claim window has expired:
 * 1. Checks public.deadline_tracker for active 'CLAIM_WINDOW_60_DAYS' past due date.
 * 2. Identifies unclaimed payee lines (claim_id is NULL).
 * 3. Prepares tribunal deposit routing metadata.
 * 4. Closes the deadline tracker record.
 * 5. Emits COMPENSATION_WINDOW_EXPIRED event and creates audit trail.
 */
export async function compensationWindowSweepJob(
  payload?: any
): Promise<CompensationWindowSweepResult> {
  const expiredRows = await db.$queryRaw<any[]>`
    SELECT 
      dt.id as deadline_id,
      dt.entity_id as payroll_id,
      cp.payroll_code,
      cp.project_id,
      cp.meta
    FROM public.deadline_tracker dt
    JOIN payroll.compensation_payroll cp ON cp.id = dt.entity_id
    WHERE dt.entity_type = ${CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL}
      AND dt.deadline_type = 'CLAIM_WINDOW_60_DAYS'
      AND dt.due_date <= CURRENT_DATE
      AND dt.closed_at IS NULL
      AND cp.state = 'AWARD_PUBLISHED'
  `;

  let sweptCount = 0;
  let overallUnclaimed = new Decimal(0);
  const sweptPayrollIds: string[] = [];

  for (const row of expiredRows) {
    const payrollId = String(row.payroll_id);

    // Fetch unclaimed payee lines
    const unclaimedLines = await db.compensation_payroll_line.findMany({
      where: {
        payroll_id: payrollId,
        claim_id: null,
      },
    });

    let payrollUnclaimed = new Decimal(0);
    for (const line of unclaimedLines) {
      if (line.total_award != null) {
        payrollUnclaimed = payrollUnclaimed.plus(new Decimal(String(line.total_award)));
      }
    }

    // Parse and update metadata
    let metaObj: Record<string, any> = {};
    if (row.meta) {
      try {
        metaObj = typeof row.meta === 'string' ? JSON.parse(row.meta) : row.meta;
      } catch {
        metaObj = {};
      }
    }

    const nowIso = new Date().toISOString();
    if (metaObj.award_publication) {
      metaObj.award_publication.window_expired_at = nowIso;
    }

    metaObj.tribunal_deposit = {
      window_expired_at: nowIso,
      unclaimed_line_count: unclaimedLines.length,
      unclaimed_total_amount: payrollUnclaimed.toFixed(2),
      status: unclaimedLines.length > 0 ? 'PENDING_DEPOSIT' : 'ALL_CLAIMED',
      routed_to: 'disbursement.tribunal_deposit',
    };

    // Close the deadline tracker
    await db.$executeRaw`
      UPDATE public.deadline_tracker
      SET closed_at = NOW(),
          updt_ts = NOW(),
          updt_by = 'SYSTEM:compensationWindowSweep'
      WHERE id = ${row.deadline_id}::uuid
    `;

    // Persist updated metadata on compensation_payroll
    await db.compensation_payroll.update({
      where: { id: payrollId },
      data: {
        meta: JSON.stringify(metaObj),
        updt_ts: new Date(),
        updt_by: 'SYSTEM:compensationWindowSweep',
      },
    });

    // Emit domain event to outbox
    await EventBus.publish({
      event_name: 'COMPENSATION_WINDOW_EXPIRED',
      module: MODULE_CODES.COMPENSATION_PAYROLL,
      entity_id: payrollId,
      user_id: 'SYSTEM',
      data: {
        payroll_id: payrollId,
        payroll_code: row.payroll_code,
        project_id: row.project_id,
        unclaimed_count: unclaimedLines.length,
        unclaimed_amount: payrollUnclaimed.toFixed(2),
      },
    });

    await Audit.logCustomAction({
      activity: `COMPENSATION_WINDOW_EXPIRED: 60-day claim window expired for payroll ${row.payroll_code}. Unclaimed lines: ${unclaimedLines.length}, Amount: ₹${payrollUnclaimed.toFixed(2)}`,
      userId: 'SYSTEM',
    });

    sweptCount++;
    overallUnclaimed = overallUnclaimed.plus(payrollUnclaimed);
    sweptPayrollIds.push(payrollId);
  }

  return {
    swept_count: sweptCount,
    total_unclaimed_amount: overallUnclaimed.toFixed(2),
    payroll_ids: sweptPayrollIds,
  };
}
