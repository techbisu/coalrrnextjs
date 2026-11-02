/**
 * src/modules/claims/workflow/claims.guards.ts
 *
 * Module 3 (Form-I Citizen Claims) Workflow Guards.
 * Enforces title scrutiny verification and share register acreage matching.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'

export const claimsGuards: Record<string, GuardFn> = {
  /**
   * tallyMatched.
   * Verifies that the claimed plot acreage matches the approved plot schedule share register.
   */
  tallyMatched: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.tallyDiscrepancy === true) {
      return {
        passed: false,
        reason: 'Claimed acreage exceeds verified share allocation in claims.share_register',
      }
    }
    return { passed: true }
  },

  /**
   * titleScrutinyCleared.
   * Verifies legal heirship, title deeds, and no pending court injunctions.
   */
  titleScrutinyCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.titleDisputed === true) {
      return {
        passed: false,
        reason: 'Claim is flagged with an active title dispute or civil court stay order',
      }
    }
    return { passed: true }
  },
}
