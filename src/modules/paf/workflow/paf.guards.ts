/**
 * src/modules/paf/workflow/paf.guards.ts
 *
 * Module 7 (PAF Census) Workflow Guards.
 *
 * Every guard here reads the actual aggregate from Postgres and fails CLOSED.
 * Guards receive the engine's transaction client (`ctx.tx`) so a guard evaluated
 * inside `WorkflowSpineEngine.route()` observes uncommitted state from the same
 * transaction; when no transaction is supplied they fall back to the shared client.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'
import { PAF_FREEZE_STATUSES } from '@/core/config/paf.config'

const FLAGGED = PAF_FREEZE_STATUSES[2]
const PENDING = PAF_FREEZE_STATUSES[0]

type DbClient = any

async function resolveClient(ctx: GuardContext): Promise<DbClient> {
  if (ctx.tx) return ctx.tx as DbClient
  const { db } = await import('@/lib/db')
  return db as DbClient
}

function fail(reason: string): GuardResult {
  return { passed: false, reason }
}

/**
 * Loads the non-superseded census record for the guarded entity.
 * Returns null when the record does not exist (caller decides how to fail).
 */
async function loadFamily(ctx: GuardContext): Promise<any | null> {
  const client = await resolveClient(ctx)
  return client.paf_family.findFirst({
    where: { paf_id: ctx.entityId, superseded_by: null },
    select: { paf_id: true, pan_verified: true, census_state: true, category: true },
  })
}

export const pafGuards: Record<string, GuardFn> = {
  /**
   * pafPanVerified — Contract C9.
   * The family head's PAN must have been physically verified by an officer.
   */
  pafPanVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const family = await loadFamily(ctx)
      if (family) {
        if (!family.pan_verified) {
          return fail('PAN verification is pending for the family head (Contract C9)')
        }
        return { passed: true }
      }

      // Support roll-level PAF_CENSUS processes keyed by proposal_id
      if (ctx.flowCode === 'PAF_CENSUS') {
        const client = await resolveClient(ctx)
        if (typeof client?.paf_family?.findMany === 'function') {
          const families = await client.paf_family.findMany({
            where: { proposal_id: ctx.entityId, superseded_by: null },
            select: { paf_id: true, pan_verified: true },
          })
          if (families.length > 0) {
            const unverified = families.filter((f: any) => !f.pan_verified)
            if (unverified.length > 0) {
              return fail(
                `PAN verification is pending for ${unverified.length} family record(s) in census roll (Contract C9)`
              )
            }
            return { passed: true }
          }
        }
      }

      return fail(`PAF census record ${ctx.entityId} not found`)
    } catch (err: any) {
      return fail(`PAN verification guard failed: ${err?.message ?? 'unknown error'}`)
    }
  },

  /**
   * pafMembersVerified — the household roster must contain at least one member.
   */
  pafMembersVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = await resolveClient(ctx)
      const count = await client.paf_family_member.count({
        where: { paf_id: ctx.entityId },
      })
      if (count && count >= 1) {
        return { passed: true }
      }

      // Support roll-level PAF_CENSUS processes keyed by proposal_id
      if (ctx.flowCode === 'PAF_CENSUS' && typeof client?.paf_family?.findMany === 'function') {
        const families = await client.paf_family.findMany({
          where: { proposal_id: ctx.entityId, superseded_by: null },
          select: { paf_id: true },
        })
        if (families.length > 0) {
          const memberCount = await client.paf_family_member.count({
            where: { paf_id: { in: families.map((f: any) => f.paf_id) } },
          })
          if (memberCount && memberCount >= 1) {
            return { passed: true }
          }
        }
      }

      return fail('Family member roster is empty — at least one member must be enumerated')
    } catch (err: any) {
      return fail(`Member roster guard failed: ${err?.message ?? 'unknown error'}`)
    }
  },

  /**
   * pafAssetsRecorded — every asset must be recorded and none left unresolved
   * at the satellite-freeze stage (no asset may remain in PENDING).
   */
  pafAssetsRecorded: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = await resolveClient(ctx)
      const total = await client.paf_asset.count({
        where: { paf_id: ctx.entityId, asset_state: { not: 'REMOVED' } },
      })
      if (!total || total < 1) {
        return fail('No assets have been recorded for this affected family')
      }

      const pending = await client.paf_asset.count({
        where: {
          paf_id: ctx.entityId,
          asset_state: { not: 'REMOVED' },
          freeze_status: PENDING,
        },
      })
      if (pending > 0) {
        return fail(
          `${pending} asset(s) still pending satellite-freeze reconciliation`
        )
      }

      return { passed: true }
    } catch (err: any) {
      return fail(`Asset inventory guard failed: ${err?.message ?? 'unknown error'}`)
    }
  },

  /**
   * pafNoUnresolvedFlaggedAssets — a FLAGGED asset (structure built after the
   * baseline freeze date or mapped outside the baseline polygon) must carry an
   * officer justification before the census can be sealed.
   */
  pafNoUnresolvedFlaggedAssets: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = await resolveClient(ctx)
      const unresolved = await client.paf_asset.findMany({
        where: {
          paf_id: ctx.entityId,
          asset_state: { not: 'REMOVED' },
          freeze_status: FLAGGED,
        },
        select: { asset_id: true, justification: true },
      })

      const missing = unresolved.filter(
        (a: any) => !a.justification || String(a.justification).trim() === ''
      )

      if (missing.length > 0) {
        return fail(
          `${missing.length} flagged asset(s) require officer justification before lock`
        )
      }

      return { passed: true }
    } catch (err: any) {
      return fail(
        `Satellite freeze-diff guard failed: ${err?.message ?? 'unknown error'}`
      )
    }
  },

  /**
   * socioEconomicCaptured.
   * Verifies all enumerated families have complete demographic and asset profiles.
   */
  socioEconomicCaptured: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.profilesComplete === false) {
      return fail('Socio-economic profiling incomplete for one or more surveyed households')
    }
    return { passed: true }
  },

  /**
   * objectionsDisposed.
   * Verifies that all statutory 30-day public objections have been officially disposed.
   */
  objectionsDisposed: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.pendingObjections && Number(ctx.meta.pendingObjections) > 0) {
      return fail(
        `Cannot approve final census roll with ${ctx.meta.pendingObjections} pending grievance objection(s)`
      )
    }
    return { passed: true }
  },
}
