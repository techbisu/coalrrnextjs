/**
 * src/modules/disbursement/workflow/disbursement.guards.ts
 *
 * Module 5 (Disbursement) Workflow Guards.
 * Enforces 4-way statutory convergence (Title, Possession, Award, Demarcation) prior to batch generation.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'

export const disbursementGuards: Record<string, GuardFn> = {
  /**
   * pillarsConverged (DEC-33 / DEC-37).
   * Verifies 4-way statutory convergence (Title, Possession, Award, Demarcation).
   */
  pillarsConverged: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (ctx.meta?.candidate) {
        const { ConvergenceGate } = await import('@/modules/disbursement/services/ConvergenceGate')
        const diagnosis = ConvergenceGate.evaluate(ctx.meta.candidate)
        if (!diagnosis.is_converged) {
          return {
            passed: false,
            reason: `4-way convergence incomplete. Missing pillars: ${diagnosis.missing_pillars.join(', ')}`,
            metadata: { missing_pillars: diagnosis.missing_pillars },
          }
        }
      }
      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Convergence guard failed: ${err.message}`,
      }
    }
  },

  /**
   * beneficiaryAccountVerified.
   * Verifies beneficiary bank account status before transmission.
   */
  beneficiaryAccountVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.bankAccountVerified === false) {
      return {
        passed: false,
        reason: 'Beneficiary bank account details have not been verified with PFMS/NPCI',
      }
    }
    return { passed: true }
  },
}
