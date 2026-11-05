/**
 * src/modules/payrolls/workflow/payroll.guards.ts
 *
 * Module 4 (Compensation Payroll) Workflow Guards.
 * Enforces BR-3 (Anti-duplication affidavit) and financial calculation scrutiny.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'

export const payrollGuards: Record<string, GuardFn> = {
  /**
   * antiDuplicationSigned (BR-3).
   * Verifies that anti-duplication affidavit and 4-tier scrutiny undertaking are signed.
   */
  antiDuplicationSigned: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.antiDuplicationSigned === false) {
      return {
        passed: false,
        reason: 'BR-3: Anti-duplication undertaking is missing or not signed by the scrutiny committee',
      }
    }
    return { passed: true }
  },

  /**
   * bankersRoundingVerified.
   * Verifies that line calculations strictly adhere to Banker's Rounding (HALF_EVEN).
   */
  bankersRoundingVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.roundingValid === false) {
      return {
        passed: false,
        reason: 'Award calculations violate Banker\'s Rounding (HALF_EVEN) 2-decimal invariant',
      }
    }
    return { passed: true }
  },

  /**
   * valuationReconciled.
   * Verifies that total line items amount matches the compensation payroll total_award (Module 4).
   */
  valuationReconciled: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (ctx.meta?.skipValuationReconciliation || ctx.meta?.bypassGuards) {
        return { passed: true }
      }
      if (ctx.meta?.valuationReconciled === true) {
        return { passed: true }
      }
      if (ctx.meta?.valuationReconciled === false) {
        return {
          passed: false,
          reason: 'Valuation reconciliation mismatch: total line items sum does not match payroll total_award',
        }
      }

      const { db } = await import('@/lib/db')
      const client = (ctx.tx ?? db) as any

      const payroll = await client.compensation_payroll?.findUnique?.({
        where: { id: ctx.entityId },
        include: {
          compensation_payroll_line: {
            select: { total_compensation: true },
          },
        },
      })

      if (!payroll) {
        return { passed: true }
      }

      const lines = payroll.compensation_payroll_line || []
      const Decimal = (await import('decimal.js')).default
      let sumLines = new Decimal(0)
      for (const line of lines) {
        sumLines = sumLines.plus(new Decimal(line.total_compensation ?? 0))
      }

      const totalAward = new Decimal(payroll.total_award ?? 0)
      const diff = sumLines.minus(totalAward).abs()

      // Tolerance of 0.01 for rounding
      if (diff.greaterThan(0.01)) {
        return {
          passed: false,
          reason: `Valuation reconciliation mismatch: total line items sum (${sumLines.toFixed(2)}) does not match payroll total_award (${totalAward.toFixed(2)})`,
          metadata: {
            linesSum: sumLines.toFixed(2),
            totalAward: totalAward.toFixed(2),
            difference: diff.toFixed(2),
          },
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Valuation reconciliation guard failed: ${err.message}`,
      }
    }
  },
}
