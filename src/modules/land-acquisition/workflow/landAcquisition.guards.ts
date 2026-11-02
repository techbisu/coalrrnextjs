/**
 * src/modules/land-acquisition/workflow/landAcquisition.guards.ts
 *
 * Module 2 (Land Acquisition Proposals) Workflow Guards.
 * Encapsulates statutory domain rules: BR-9 (Plot Schedule Balance), BR-21 (Dossier Sealing),
 * and Direct Purchase Deed Registration Verification.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export const landAcquisitionGuards: Record<string, GuardFn> = {
  /**
   * plotsValidated (BR-9 Golden Invariant: B + C == T).
   * Verifies that total RoR area equals previously purchased area + available area.
   */
  plotsValidated: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
      if (!client?.plot_schedule?.findMany) {
        return { passed: true }
      }

      const plots = await client.plot_schedule.findMany({
        where: {
          proposal_id: ctx.entityId,
        },
        select: {
          schedule_id: true,
          total_ror_area: true,
          previously_purchased_area: true,
          available_area: true,
        },
      })

      if (!plots || plots.length === 0) {
        return { passed: true }
      }

      for (const plot of plots) {
        const total = Number(plot.total_ror_area ?? 0)
        const prior = Number(plot.previously_purchased_area ?? 0)
        const avail = Number(plot.available_area ?? (total - prior))

        if (Math.abs(prior + avail - total) > 0.0001) {
          return {
            passed: false,
            reason: `BR-9 Golden Invariant violated on plot schedule ${plot.schedule_id}: Prior (${prior}) + Available (${avail}) != Total (${total})`,
            metadata: { scheduleId: plot.schedule_id },
          }
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Plot validation guard failed: ${err.message}`,
      }
    }
  },

  /**
   * dossierSealed (DEC-9 / BR-21).
   * Verifies that the case docket is cryptographically sealed before apex sanction.
   */
  dossierSealed: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const { sealDossierUseCase } = await import('@/core/workflow/services/SealDossierUseCase')
      const sealResult = await sealDossierUseCase.verifySeal({
        entityType: ctx.entityType || CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: ctx.entityId,
      })

      if (!sealResult.isSuccess || !sealResult.value.intact) {
        return {
          passed: false,
          reason: `Dossier seal broken or missing: ${sealResult.error ?? 'Unsealed docket'}`,
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Dossier seal evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * deedVerified.
   * Direct Purchase Deed Verification Gate (deed_reg_no required before DeedExecuted).
   */
  deedVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (ctx.meta?.deed_reg_no || ctx.meta?.deedRegNo) {
        return { passed: true }
      }

      const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
      if (!client?.acq_proposal?.findUnique) {
        return { passed: true }
      }

      const proposal = await client.acq_proposal.findUnique({
        where: { proposal_id: ctx.entityId },
        select: { deed_reg_no: true },
      })

      if (!proposal?.deed_reg_no) {
        return {
          passed: false,
          reason: 'Direct Purchase conveyance deed registration number (deed_reg_no) is missing',
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Deed verification guard failed: ${err.message}`,
      }
    }
  },
}
