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
   * DB-backed: queries disbursement.order (ctx.tx ?? db) for convergence flags or candidate fallback.
   * Fail-closed: returns passed: false on error or missing order.
   */
  pillarsConverged: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      // 1. If candidate is explicitly supplied in metadata, evaluate via ConvergenceGate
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
        return { passed: true }
      }

      // 2. Query disbursement.order from DB via ctx.tx or imported db
      const { db } = await import('@/lib/db')
      const client = (ctx.tx ?? db) as any

      if (!ctx.entityId) {
        return {
          passed: false,
          reason: 'PILLARS_NOT_CONVERGED: Entity ID missing for convergence evaluation',
        }
      }

      // Check disbursement.order for convergence columns or evaluate via ConvergenceService
      const orders = await client.$queryRaw<any[]>`
        SELECT 
          order_id, 
          status, 
          proposal_id,
          title_converged,
          possession_converged,
          award_converged,
          demarcation_converged
        FROM disbursement.order
        WHERE order_id = ${ctx.entityId}::uuid
        LIMIT 1;
      `.catch(async () => {
        // Fallback query if individual boolean columns are not present in physical table
        return client.$queryRaw<any[]>`
          SELECT order_id, status, proposal_id
          FROM disbursement.order
          WHERE order_id = ${ctx.entityId}::uuid
          LIMIT 1;
        `
      })

      if (!orders || orders.length === 0) {
        return {
          passed: false,
          reason: 'PILLARS_NOT_CONVERGED: Disbursement order record not found in database',
        }
      }

      const order = orders[0]

      // If explicit pillar columns are defined on the record, evaluate them directly
      if (
        'title_converged' in order ||
        'possession_converged' in order ||
        'award_converged' in order ||
        'demarcation_converged' in order
      ) {
        const titleOk = Boolean(order.title_converged)
        const possessionOk = Boolean(order.possession_converged)
        const awardOk = Boolean(order.award_converged)
        const demarcationOk = Boolean(order.demarcation_converged)

        if (!titleOk || !possessionOk || !awardOk || !demarcationOk) {
          const missing: string[] = []
          if (!titleOk) missing.push('Title')
          if (!possessionOk) missing.push('Possession')
          if (!awardOk) missing.push('Award')
          if (!demarcationOk) missing.push('Demarcation')

          return {
            passed: false,
            reason: `PILLARS_NOT_CONVERGED: Missing pillars: ${missing.join(', ')}`,
            metadata: { missing_pillars: missing },
          }
        }

        return { passed: true }
      }

      // Fallback: If status is already CONVERGENCE_VERIFIED or FINANCE_APPROVED, pillars were verified
      if (
        order.status === 'CONVERGENCE_VERIFIED' ||
        order.status === 'FINANCE_APPROVED' ||
        order.status === 'RELEASED' ||
        order.status === 'SETTLED' ||
        order.status === 'RECONCILED'
      ) {
        return { passed: true }
      }

      // Otherwise, call check_convergence procedure in disbursement schema
      const checkResults = await client.$queryRaw<any[]>`
        SELECT * FROM disbursement.check_convergence(${ctx.entityId}::uuid);
      `.catch(() => [])

      if (checkResults && checkResults.length > 0) {
        const cr = checkResults[0]
        if (!cr.can_proceed) {
          const failures = Array.isArray(cr.failures) ? cr.failures.join(', ') : 'Unconverged'
          return {
            passed: false,
            reason: `PILLARS_NOT_CONVERGED: ${failures}`,
          }
        }
        return { passed: true }
      }

      return {
        passed: false,
        reason: 'PILLARS_NOT_CONVERGED: 4-way statutory convergence has not been verified',
      }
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
   * DB-backed: queries disbursement.order (or banking verification status in DB).
   * Fail-closed: returns passed: false on error, missing order, or unverified account.
   */
  beneficiaryAccountVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (ctx.meta?.bankAccountVerified === false) {
        return {
          passed: false,
          reason: 'Beneficiary bank account details have not been verified with PFMS/NPCI',
        }
      }

      if (!ctx.entityId) {
        return {
          passed: false,
          reason: 'Beneficiary account verification failed: missing entityId',
        }
      }

      const { db } = await import('@/lib/db')
      const client = (ctx.tx ?? db) as any

      const rows = await client.$queryRaw<any[]>`
        SELECT 
          order_id, 
          beneficiary_account_verified, 
          bank_details_enc
        FROM disbursement.order
        WHERE order_id = ${ctx.entityId}::uuid
        LIMIT 1;
      `.catch(async () => {
        // Fallback query if beneficiary_account_verified column is not directly present
        return client.$queryRaw<any[]>`
          SELECT order_id, bank_details_enc
          FROM disbursement.order
          WHERE order_id = ${ctx.entityId}::uuid
          LIMIT 1;
        `
      })

      if (!rows || rows.length === 0) {
        return {
          passed: false,
          reason: 'Beneficiary account verification failed: Order not found',
        }
      }

      const order = rows[0]

      if ('beneficiary_account_verified' in order && order.beneficiary_account_verified !== null) {
        if (!order.beneficiary_account_verified) {
          return {
            passed: false,
            reason: 'Beneficiary bank account details have not been verified with PFMS/NPCI',
          }
        }
        return { passed: true }
      }

      // If beneficiary_account_verified column exists and is true → pass
      if ('beneficiary_account_verified' in order && order.beneficiary_account_verified !== null) {
        if (!order.beneficiary_account_verified) {
          return {
            passed: false,
            reason: 'Beneficiary bank account details have not been verified with PFMS/NPCI',
          }
        }
        return { passed: true }
      }

      // Fail-closed: remove bank_details_enc presence check and meta bypass.
      // Only an explicit DB-verified beneficiary account passes.
      return {
        passed: false,
        reason: 'Beneficiary bank account details have not been verified with PFMS/NPCI',
      }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Beneficiary account verification error: ${err.message}`,
      }
    }
  },
}
