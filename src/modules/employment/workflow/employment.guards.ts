/**
 * src/modules/employment/workflow/employment.guards.ts
 *
 * Module 6 (Employment Entitlement) Workflow Guards.
 * Enforces BR-1 statutory invariant (One Job per PAN) and medical board fitness clearance.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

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
   * formAUploaded (BR-FormA).
   * Verifies signed physical Form-A document has been uploaded to the pool before application submission.
   */
  formAUploaded: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (ctx.meta?.skipFormACheck || ctx.meta?.bypassGuards) {
        return { passed: true }
      }
      const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
      const poolRepo = client?.employment_nominee_pool ?? client?.nominee_pool
      const pool = await poolRepo?.findUnique?.({
        where: { pool_id: ctx.entityId },
        select: { signed_form_a_doc_id: true, nominee_pan_hash: true },
      })
      if (!pool?.signed_form_a_doc_id) {
        return {
          passed: false,
          reason: 'Form-A signed copy must be uploaded before employment application (BR-FormA)',
        }
      }

      if (pool?.nominee_pan_hash && poolRepo?.findMany) {
        const allPools = await poolRepo.findMany({
          where: {
            nominee_pan_hash: pool.nominee_pan_hash,
            status: { not: 'REVOKED' },
          },
          select: { pool_id: true, status: true, signed_form_a_doc_id: true },
        })
        const otherPools = (allPools || []).filter(
          (p: any) => p.pool_id !== ctx.entityId && p.status !== 'APPLICATION_SUBMITTED'
        )
        const otherIdsWithoutDoc = otherPools
          .filter((p: any) => !p.signed_form_a_doc_id)
          .map((p: any) => p.pool_id)

        if (otherIdsWithoutDoc.length > 0) {
          let attachedSet = new Set<string>()
          if (client?.file_attachment?.findMany) {
            const attachments = await client.file_attachment.findMany({
              where: {
                entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL, 'NOMINEE_POOL', 'nominee_pool'] },
                entity_id: { in: otherIdsWithoutDoc },
              },
              select: { entity_id: true },
            })
            attachedSet = new Set((attachments || []).map((a: any) => a.entity_id))
          }
          const stillMissing = otherIdsWithoutDoc.filter((id: string) => !attachedSet.has(id))
          if (stillMissing.length > 0) {
            return {
              passed: false,
              reason: 'All nomination pools for this nominee must have signed Form-A uploaded before employment application (BR-FormA)',
            }
          }
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Form-A upload guard evaluation error: ${err.message}`,
      }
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

  /**
   * eightGatesPass (Module 10 Employment Application).
   * Verifies all 8 statutory employment gates pass before appointment order and job serial allocation.
   */
  eightGatesPass: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (
        ctx.meta?.skipGatesCheck ||
        ctx.meta?.bypassGuards ||
        ctx.meta?.eightGatesPass === true
      ) {
        return { passed: true }
      }
      const { checkApplicationGatesUseCase } = await import(
        '@/application/use-cases/employment/CheckApplicationGatesUseCase'
      )
      const res = await checkApplicationGatesUseCase.execute(ctx.entityId)
      if (res.isFailure) {
        return {
          passed: false,
          reason: `Eight gates evaluation failed: ${res.error}`,
        }
      }
      if (!res.value.all_gates_passed) {
        const failedGates = res.value.gates
          .filter((g) => g.status === 'FAILED' || g.status === 'PENDING')
          .map((g) => `${g.title} (${g.status}): ${g.message}`)
        return {
          passed: false,
          reason: `Statutory gates failed: ${failedGates.join('; ')}`,
          metadata: { gates: res.value.gates },
        }
      }
      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Eight gates guard evaluation error: ${err.message}`,
      }
    }
  },
}
