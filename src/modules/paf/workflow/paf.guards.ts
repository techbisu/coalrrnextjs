/**
 * src/modules/paf/workflow/paf.guards.ts
 *
 * Module 7 (PAF Census) Workflow Guards.
 * Enforces census validation, enumeration checks, and statutory publication gates.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'

export const pafGuards: Record<string, GuardFn> = {
  /**
   * socioEconomicCaptured.
   * Verifies all enumerated families have complete demographic and asset profiles.
   */
  socioEconomicCaptured: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.profilesComplete === false) {
      return {
        passed: false,
        reason: 'Socio-economic profiling incomplete for one or more surveyed households',
      }
    }
    return { passed: true }
  },

  /**
   * objectionsDisposed.
   * Verifies that all statutory 30-day public objections have been officially disposed.
   */
  objectionsDisposed: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.pendingObjections && Number(ctx.meta.pendingObjections) > 0) {
      return {
        passed: false,
        reason: `Cannot approve final census roll with ${ctx.meta.pendingObjections} pending grievance objection(s)`,
      }
    }
    return { passed: true }
  },
}
