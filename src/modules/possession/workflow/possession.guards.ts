/**
 * src/modules/possession/workflow/possession.guards.ts
 *
 * Module 8 (Physical Possession) Workflow Guards.
 * Enforces WGS84 geodesic perimeter closure (<= 0.50m DEC-35/BR-45) and zero active encroachments (BR-47).
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'

export const possessionGuards: Record<string, GuardFn> = {
  /**
   * geodesicValidated (DEC-35 / BR-45).
   * Validates geodesic survey coordinates and perimeter closure error.
   */
  geodesicValidated: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      let pillars = ctx.meta?.pillars
      if (!pillars && ctx.entityId) {
        const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
        const rec = await client?.possession_record?.findUnique?.({
          where: { possession_id: ctx.entityId },
          select: { pillars: true },
        })
        if (rec?.pillars) {
          pillars = rec.pillars
        }
      }

      if (pillars && Array.isArray(pillars) && pillars.length > 0) {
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
   */
  zeroEncroachments: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.activeEncroachments && Number(ctx.meta.activeEncroachments) > 0) {
      return {
        passed: false,
        reason: `BR-47: Cannot lock possession parcel with ${ctx.meta.activeEncroachments} active encroachment(s) pending eviction`,
      }
    }
    return { passed: true }
  },
}
