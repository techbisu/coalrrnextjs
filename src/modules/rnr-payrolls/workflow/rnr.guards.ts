/**
 * src/modules/rnr-payrolls/workflow/rnr.guards.ts
 *
 * Module 9 (R&R Entitlements & Allotment) Workflow Guards.
 * Enforces DEC-36 / BR-46 (One colony plot per PAF) and displaced family verification.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'

export const rnrGuards: Record<string, GuardFn> = {
  /**
   * onePlotPerPafCleared (DEC-36 / BR-46).
   * Enforces that a displaced family has not already been allotted a residential plot.
   */
  onePlotPerPafCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.alreadyAllotted === true) {
      return {
        passed: false,
        reason: 'DEC-36 / BR-46: Displaced PAF has already been allotted a resettlement colony plot',
      }
    }
    return { passed: true }
  },

  /**
   * pafEligibilityVerified.
   * Verifies that the family is confirmed as displaced (not merely affected) in the approved census.
   */
  pafEligibilityVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.isDisplaced === false) {
      return {
        passed: false,
        reason: 'Colony plot allotment is restricted to Category-1 (Displaced) PAFs whose homestead was acquired',
      }
    }
    return { passed: true }
  },
}
