/**
 * src/modules/project-master/workflow/projectMaster.guards.ts
 *
 * Module 1 (Project Master) Workflow Guards.
 * Enforces baseline capital budget caps and total land requirement lock.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'

export const projectMasterGuards: Record<string, GuardFn> = {
  /**
   * baselineCapLocked.
   * Verifies that the project's financial budget and area caps are locked before approval.
   */
  baselineCapLocked: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.baselineLocked === false) {
      return {
        passed: false,
        reason: 'Project master baseline caps (land area and sanctioned budget) are not locked',
      }
    }
    return { passed: true }
  },
}
