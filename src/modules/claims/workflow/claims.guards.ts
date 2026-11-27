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
   *
   * C10 FIX: Fail-closed by default. This guard only passes when `meta.tallyMatched === true`
   * is explicitly supplied by the verified use-case output from the database. If `meta` is
   * absent or `tallyMatched` is anything other than `true`, the guard blocks the transition.
   * This prevents workflow advancement when the tally check was never performed.
   */
  tallyMatched: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.tallyMatched !== true) {
      return {
        passed: false,
        reason:
          ctx.meta?.tallyMatched === false
            ? 'Claimed acreage exceeds verified share allocation in claims.share_register'
            : 'Acreage tally verification has not been performed. Run the share-register tally check before proceeding.',
      }
    }
    return { passed: true }
  },

  /**
   * titleScrutinyCleared.
   * Verifies legal heirship, title deeds, and no pending court injunctions.
   *
   * C10 FIX: Fail-closed by default. This guard only passes when `meta.titleScrutinyCleared === true`
   * is explicitly supplied from the verified use-case output. If `meta` is absent or the flag is
   * anything other than `true`, the guard blocks the transition. This ensures title scrutiny is
   * never bypassed due to a missing or incomplete meta payload.
   */
  titleScrutinyCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.titleScrutinyCleared !== true) {
      return {
        passed: false,
        reason:
          ctx.meta?.titleScrutinyCleared === false
            ? 'Claim is flagged with an active title dispute or civil court stay order'
            : 'Title scrutiny clearance has not been confirmed. Complete the title scrutiny check before proceeding.',
      }
    }
    return { passed: true }
  },
}
