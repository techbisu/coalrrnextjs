/**
 * src/modules/rnr-payrolls/workflow/rnr.guards.ts
 *
 * Module 9 (R&R Entitlements & Allotment) Workflow Guards.
 * Enforces DEC-36 / BR-46 (One colony plot per PAF), displaced + PLOT option eligibility,
 * colony plot availability, and civic amenities certification before possession handover.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'
import { RNR_ALLOTMENT_STATES } from '@/core/workflow/flows/rnr.flow'
import { RnrEntitlementCalculationService } from '@/domain/services/rnr/RnrEntitlementCalculationService'
import { PrismaColonyPlotRepository } from '@/infrastructure/persistence/repositories/PrismaColonyPlotRepository'

const colonyPlotRepo = new PrismaColonyPlotRepository()

function hasDbClientCapability(client: any): boolean {
  if (!client) return false
  return Boolean(client.plot_allotment || client.colony_plot || client.colony)
}

async function resolveGuardDbContext(
  ctx: GuardContext
): Promise<{ tx: unknown; isMockFallback: boolean }> {
  if (ctx.tx !== undefined && ctx.tx !== null) {
    return {
      tx: ctx.tx,
      isMockFallback: !hasDbClientCapability(ctx.tx),
    }
  }
  const { db } = await import('@/lib/db')
  return {
    tx: db,
    isMockFallback: !hasDbClientCapability(db),
  }
}

export const rnrGuards: Record<string, GuardFn> = {
  /**
   * onePlotPerPafCleared (DEC-36 / BR-46).
   * Enforces that a displaced family has not already been allotted or reserved another residential plot.
   */
  onePlotPerPafCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const { tx, isMockFallback } = await resolveGuardDbContext(ctx)
      if (isMockFallback) {
        if (ctx.meta?.alreadyAllotted === true) {
          return {
            passed: false,
            reason:
              'DEC-36 / BR-46: Displaced PAF has already been allotted a resettlement colony plot',
          }
        }
        return { passed: true }
      }

      const allotment = await colonyPlotRepo.findAllotmentById(ctx.entityId, tx)
      if (!allotment) {
        return {
          passed: false,
          reason: `Allotment docket '${ctx.entityId}' not found for BR-46 uniqueness check`,
        }
      }

      const conflicts = await colonyPlotRepo.findPafActiveAllotmentConflicts(
        allotment.paf_id,
        ctx.entityId,
        tx
      )

      if (conflicts.otherAllotments.length > 0) {
        return {
          passed: false,
          reason: `DEC-36 / BR-46: Displaced PAF '${allotment.paf_id}' already holds active allotment ${conflicts.otherAllotments[0].allotment_ref}`,
        }
      }

      const isPostPlotSelection =
        ctx.fromState === RNR_ALLOTMENT_STATES.PLOT_SELECTED ||
        ctx.fromState === RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED

      const blockingPlots = conflicts.occupiedPlots.filter((plot) => {
        const plotStatus = plot.status.toUpperCase()
        const isThisDocketReservedPlot =
          isPostPlotSelection &&
          plotStatus === 'RESERVED' &&
          plot.colony_code.toUpperCase() === allotment.colony_code.toUpperCase() &&
          plot.plot_no.toUpperCase() === allotment.plot_no.toUpperCase() &&
          (!plot.allotment_ref || plot.allotment_ref === allotment.allotment_ref)
        return !isThisDocketReservedPlot
      })

      if (blockingPlots.length > 0) {
        return {
          passed: false,
          reason: `DEC-36 / BR-46: Displaced PAF '${allotment.paf_id}' already holds colony plot ${blockingPlots[0].colony_code}/${blockingPlots[0].plot_no} (${blockingPlots[0].status})`,
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `onePlotPerPafCleared guard failed: ${err?.message ?? String(err)}`,
      }
    }
  },

  /**
   * pafEligibilityVerified.
   * Verifies that the family is displaced, opted for PLOT (not CASH_IN_LIEU/LUMP_SUM),
   * exists in rnr.resettlement_candidate ('ELIGIBLE' | 'DOCKET_DRAFTED'), and has no HOUSE_CASH_IN_LIEU line.
   */
  pafEligibilityVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const { tx, isMockFallback } = await resolveGuardDbContext(ctx)
      if (isMockFallback) {
        if (ctx.meta?.isDisplaced !== true) {
          return {
            passed: false,
            reason:
              'Colony plot allotment is restricted to Category-1 (Displaced) PAFs whose homestead was acquired',
          }
        }
        return { passed: true }
      }

      const allotment = await colonyPlotRepo.findAllotmentById(ctx.entityId, tx)
      if (!allotment) {
        return {
          passed: false,
          reason: `Allotment docket '${ctx.entityId}' not found for PAF eligibility verification`,
        }
      }

      const facts = await colonyPlotRepo.getPafAllotmentEligibilityFacts(allotment.paf_id, tx)
      if (!facts.family) {
        return {
          passed: false,
          reason: `PAF family '${allotment.paf_id}' not found or superseded`,
        }
      }

      const isDisplaced = RnrEntitlementCalculationService.isDisplaced({
        paf_id: facts.family.paf_id,
        category: facts.family.category,
        paf_assets: facts.assets.map((a) => ({
          asset_id: a.asset_id,
          asset_class: a.asset_class,
          asset_type: a.asset_type,
          description: a.description,
          asset_state: a.asset_state ?? undefined,
        })),
      })
      if (!isDisplaced) {
        return {
          passed: false,
          reason:
            'Colony plot allotment is restricted to Category-1 (Displaced) PAFs whose homestead was acquired',
        }
      }

      const resettlementOption = RnrEntitlementCalculationService.normalizeResettlementOption(
        facts.family.resettlement_option,
        facts.family.housing_option,
        facts.family.socioeconomic
      )
      if (resettlementOption !== 'PLOT') {
        return {
          passed: false,
          reason: `PAF '${allotment.paf_id}' resettlement option is '${resettlementOption ?? 'UNSET'}' — must be 'PLOT' (CASH_IN_LIEU / LUMP_SUM families are ineligible)`,
        }
      }

      if (!facts.hasEligibleCandidate) {
        return {
          passed: false,
          reason: `PAF '${allotment.paf_id}' is not in rnr.resettlement_candidate as ELIGIBLE or DOCKET_DRAFTED`,
        }
      }

      if (facts.hasCashInLieuLine) {
        return {
          passed: false,
          reason: `DEC-36: PAF '${allotment.paf_id}' has a HOUSE_CASH_IN_LIEU payroll line and cannot be allotted a physical colony plot`,
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `pafEligibilityVerified guard failed: ${err?.message ?? String(err)}`,
      }
    }
  },

  /**
   * plotVacant.
   * Verifies colony is ACTIVE and selected plot is VACANT (or RESERVED exclusively for this PAF past PLOT_SELECTED).
   */
  plotVacant: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const { tx, isMockFallback } = await resolveGuardDbContext(ctx)
      if (isMockFallback) {
        if (
          ctx.meta?.plotVacant === false ||
          (ctx.meta?.colonyStatus && String(ctx.meta.colonyStatus).toUpperCase() !== 'ACTIVE')
        ) {
          return {
            passed: false,
            reason: 'Selected colony plot is not available or colony is not ACTIVE',
          }
        }
        return { passed: true }
      }

      const allotment = await colonyPlotRepo.findAllotmentById(ctx.entityId, tx)
      if (!allotment) {
        return {
          passed: false,
          reason: `Allotment docket '${ctx.entityId}' not found for plot availability check`,
        }
      }

      const colonyCode = String(
        ctx.meta?.colony_code ?? ctx.meta?.colonyCode ?? allotment.colony_code ?? ''
      )
        .trim()
        .toUpperCase()
      const plotNo = String(
        ctx.meta?.plot_no ?? ctx.meta?.plotNo ?? allotment.plot_no ?? ''
      ).trim()

      if (!colonyCode || !plotNo) {
        return {
          passed: false,
          reason: 'Colony code and plot number must be selected before advancing',
        }
      }

      const statusInfo = await colonyPlotRepo.getColonyPlotAndAmenitiesStatus(
        colonyCode,
        plotNo,
        tx
      )

      if (!statusInfo.colony) {
        return {
          passed: false,
          reason: `Resettlement colony '${colonyCode}' not found`,
        }
      }

      if (statusInfo.colony.status.toUpperCase() !== 'ACTIVE') {
        return {
          passed: false,
          reason: `Resettlement colony '${colonyCode}' is '${statusInfo.colony.status}' — must be 'ACTIVE'`,
        }
      }

      if (!statusInfo.plot) {
        return {
          passed: false,
          reason: `Colony plot '${colonyCode}/${plotNo}' does not exist`,
        }
      }

      const plotStatus = statusInfo.plot.status.toUpperCase()
      if (plotStatus === 'VACANT') {
        return { passed: true }
      }

      const isPostPlotSelection =
        ctx.fromState === RNR_ALLOTMENT_STATES.PLOT_SELECTED ||
        ctx.fromState === RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED

      if (
        isPostPlotSelection &&
        plotStatus === 'RESERVED' &&
        statusInfo.plot.allotted_paf_id === allotment.paf_id &&
        (!statusInfo.plot.allotment_ref || statusInfo.plot.allotment_ref === allotment.allotment_ref)
      ) {
        return { passed: true }
      }

      return {
        passed: false,
        reason: `Colony plot '${colonyCode}/${plotNo}' is '${statusInfo.plot.status}' (taken by ${statusInfo.plot.allotted_paf_id ?? 'another docket'})`,
      }
    } catch (err: any) {
      return {
        passed: false,
        reason: `plotVacant guard failed: ${err?.message ?? String(err)}`,
      }
    }
  },

  /**
   * civicAmenitiesCertified.
   * Verifies rnr.colony.civic_amenities_certified = true before handing over plot possession.
   */
  civicAmenitiesCertified: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const { tx, isMockFallback } = await resolveGuardDbContext(ctx)
      if (isMockFallback) {
        if (ctx.meta?.civicAmenitiesCertified === false) {
          return {
            passed: false,
            reason: 'Colony civic amenities must be certified before handing over plot possession',
          }
        }
        return { passed: true }
      }

      const allotment = await colonyPlotRepo.findAllotmentById(ctx.entityId, tx)
      const colonyCode = String(
        allotment?.colony_code ?? ctx.meta?.colony_code ?? ctx.meta?.colonyCode ?? ''
      )
        .trim()
        .toUpperCase()

      if (!colonyCode) {
        return {
          passed: false,
          reason: `Colony code unavailable for allotment '${ctx.entityId}'; cannot verify civic amenities certification`,
        }
      }

      const statusInfo = await colonyPlotRepo.getColonyPlotAndAmenitiesStatus(colonyCode, null, tx)
      if (!statusInfo.colony || statusInfo.colony.civic_amenities_certified !== true) {
        return {
          passed: false,
          reason: `Colony '${colonyCode}' civic amenities are not certified (civic_amenities_certified = true required before POSSESSION_GIVEN)`,
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `civicAmenitiesCertified guard failed: ${err?.message ?? String(err)}`,
      }
    }
  },

  /**
   * boardMilestoneIfRelaxation.
   * When policy_relaxation_required is flagged on the colony/transition, requires offline
   * Corporate Board approval recorded as statutory milestone 'RNR_BOARD_APPROVAL' (COMPLETED).
   */
  boardMilestoneIfRelaxation: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const txClient = ctx.tx as any
      const client =
        txClient?.manual_milestone || txClient?.$queryRaw
          ? txClient
          : ((await import('@/lib/db')).db as any)

      let relaxationRequired =
        ctx.meta?.policy_relaxation_required === true ||
        ctx.meta?.policyRelaxationRequired === true

      if (!relaxationRequired && typeof client?.entity_flag?.findFirst === 'function') {
        const flag = await client.entity_flag.findFirst({
          where: {
            entity_id: ctx.entityId,
            flag_code: 'POLICY_RELAXATION_REQUIRED',
          },
        })
        if (flag && (flag.status === 'OPEN' || flag.status === 'ACTIVE')) {
          relaxationRequired = true
        }
      }

      if (!relaxationRequired) {
        return { passed: true }
      }

      if (typeof client?.manual_milestone?.findFirst === 'function') {
        const boardMilestone = await client.manual_milestone.findFirst({
          where: {
            entity_id: ctx.entityId,
            milestone_type: 'RNR_BOARD_APPROVAL',
            outcome: 'COMPLETED',
            ...(ctx.entityType ? { entity_type: ctx.entityType } : {}),
          },
        })
        if (!boardMilestone) {
          return {
            passed: false,
            reason: `Policy relaxation requires offline Corporate Board milestone 'RNR_BOARD_APPROVAL' (COMPLETED) for colony '${ctx.entityId}'`,
          }
        }
        return { passed: true }
      }

      if (typeof client?.$queryRaw === 'function') {
        const rows = await client.$queryRaw<Array<{ id: string }>>`
          SELECT id::text AS id
          FROM public.manual_milestone
          WHERE entity_id = ${ctx.entityId}
            AND milestone_type = 'RNR_BOARD_APPROVAL'
            AND outcome = 'COMPLETED'
          LIMIT 1
        `
        if (!rows || rows.length === 0) {
          return {
            passed: false,
            reason: `Policy relaxation requires offline Corporate Board milestone 'RNR_BOARD_APPROVAL' (COMPLETED) for colony '${ctx.entityId}'`,
          }
        }
        return { passed: true }
      }

      return {
        passed: false,
        reason: 'Milestone repository unavailable; cannot verify RNR_BOARD_APPROVAL milestone',
      }
    } catch (err: any) {
      return {
        passed: false,
        reason: `boardMilestoneIfRelaxation guard failed: ${err?.message ?? String(err)}`,
      }
    }
  },
}
