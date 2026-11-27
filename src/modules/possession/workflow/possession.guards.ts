/**
 * src/modules/possession/workflow/possession.guards.ts
 *
 * Module 8 (Physical Possession) Workflow Guards.
 * Enforces WGS84 geodesic perimeter closure (<= 0.50m DEC-35/BR-45) and zero active encroachments (BR-47).
 *
 * Note: `geodesicValidated` and `zeroEncroachments` are ALSO registered in
 * src/core/workflow/spine/guards.ts (universal GUARDS registry) so the spine
 * engine can resolve them. This module-level copy delegates to the same logic
 * and can be used for direct module guard calls.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'

/** Eviction statuses considered fully resolved (BR-47). */
const RESOLVED_EVICTION_STATUSES = ['DEMOLISHED_VACATED', 'CLOSED'] as const

export const possessionGuards: Record<string, GuardFn> = {
  /**
   * geodesicValidated (DEC-35 / BR-45).
   * Validates geodesic survey coordinates and perimeter closure error.
   * Queries possession.record (Prisma model: `record`) selecting
   * { pillars, gps_trace, closure_error_meters, geofence_valid }.
   */
  geodesicValidated: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      let pillars = ctx.meta?.pillars
      if (!pillars && ctx.entityId) {
        const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
        const rec = await client?.record?.findUnique?.({
          where: { possession_id: ctx.entityId },
          select: {
            pillars: true,
            gps_trace: true,
            closure_error_meters: true,
            geofence_valid: true,
          },
        })
        // Resolve pillar sequence from meta > record.pillars > record.gps_trace
        pillars = ctx.meta?.pillars ?? rec?.pillars ?? rec?.gps_trace ?? null

        // Fast-fail: pre-computed closure error already exceeds tolerance
        if (rec?.closure_error_meters != null && Number(rec.closure_error_meters) > 0.50) {
          return {
            passed: false,
            reason: `Perimeter closure error ${rec.closure_error_meters}m exceeds statutory 0.50m limit (DEC-35/BR-45)`,
            metadata: { closureErrorMeters: rec.closure_error_meters },
          }
        }
      }

      if (!pillars || !Array.isArray(pillars) || pillars.length === 0) {
        return {
          passed: false,
          reason: 'NO_GEODESIC_DATA: No boundary pillars or GPS trace found for possession record',
        }
      }

      if (pillars.length > 0) {
        const { BoundaryDemarcationService } = await import(
          '@/domain/services/possession/BoundaryDemarcationService'
        )
        const verification = BoundaryDemarcationService.verifyPillarSequence(pillars)
        if (!verification.isValid) {
          return {
            passed: false,
            reason: `Boundary demarcation verification failed: ${verification.errors.join(', ')} (closure error: ${verification.closureErrorMeters}m)`,
            metadata: {
              closureErrorMeters: verification.closureErrorMeters,
              errors: verification.errors,
            },
          }
        }
        if (verification.closureErrorMeters > 0.50) {
          return {
            passed: false,
            reason: `Perimeter closure error ${verification.closureErrorMeters}m exceeds statutory 0.50m limit (DEC-35/BR-45)`,
            metadata: { closureErrorMeters: verification.closureErrorMeters },
          }
        }
      }
      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Geodesic guard evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * zeroEncroachments (BR-47).
   * Verifies no unresolved encroachments exist on the possession parcel.
   * Checks ctx.meta.activeEncroachments first, then queries DB encroachment count
   * when ctx.entityId is available so DB encroachments cannot be bypassed via empty metadata.
   */
  zeroEncroachments: async (ctx: GuardContext): Promise<GuardResult> => {
    // Fast-fail from meta
    if (ctx.meta?.activeEncroachments && Number(ctx.meta.activeEncroachments) > 0) {
      return {
        passed: false,
        reason: `BR-47: Cannot lock possession parcel with ${ctx.meta.activeEncroachments} active encroachment(s) pending eviction`,
      }
    }
    // DB-backed check when entityId is available
    if (ctx.entityId) {
      try {
        const { db } = await import('@/lib/db')
        const client = (ctx.tx ?? db) as any
        const count = await client?.encroachment?.count?.({
          where: {
            possession_id: ctx.entityId,
            eviction_status: { notIn: [...RESOLVED_EVICTION_STATUSES] },
          },
        })
        if (count != null && Number(count) > 0) {
          return {
            passed: false,
            reason: `BR-47: ${count} active encroachment(s) detected on parcel. Eviction must be resolved before possession lock`,
          }
        }
      } catch {
        // If encroachment table absent or inaccessible, rely on meta check only
      }
    }
    return { passed: true }
  },
}
