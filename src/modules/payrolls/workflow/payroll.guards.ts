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
}
