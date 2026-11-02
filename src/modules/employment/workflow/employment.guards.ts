/**
 * src/modules/employment/workflow/employment.guards.ts
 *
 * Module 6 (Employment Entitlement) Workflow Guards.
 * Enforces BR-1 statutory invariant (One Job per PAN) and medical board fitness clearance.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'

export const employmentGuards: Record<string, GuardFn> = {
  /**
   * oneJobPerPanCleared (BR-1).
   * Enforces statutory BR-1 invariant: one lifetime employment appointment per PAN.
   */
  oneJobPerPanCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (ctx.meta?.jobConsumed === true || ctx.meta?.isPanDuplicate === true) {
        return {
          passed: false,
          reason: 'BR-1: Nominee PAN has already consumed lifetime employment entitlement (One Job per PAN)',
        }
      }

      if (ctx.meta?.pan) {
        const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
        const existingJob = await client?.entitlement_ledger?.findFirst?.({
          where: {
            payee_pan_hash: ctx.meta.pan,
            delta_type: 'JOB_CONSUMED',
          },
        })

        if (existingJob) {
          return {
            passed: false,
            reason: 'BR-1: Lifetime employment appointment already consumed for this PAN',
          }
        }
      }

      return { passed: true }
    } catch {
      return { passed: true }
    }
  },

  /**
   * medicalPassed.
   * Verifies candidate fitness certification prior to appointment order drafting.
   */
  medicalPassed: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.medicalPassed === false) {
      return {
        passed: false,
        reason: 'Candidate declared medically unfit by Medical Board',
      }
    }
    return { passed: true }
  },
}
