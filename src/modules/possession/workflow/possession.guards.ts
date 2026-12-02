/**
 * src/modules/possession/workflow/possession.guards.ts
 *
 * Module 5 (Physical Possession) Workflow Guards.
 * Enforces WGS84 geodesic perimeter closure (<= 0.50m DEC-35/BR-45), GPS accuracy (<= 3.0m),
 * and zero active encroachments (BR-47).
 *
 * Single source of truth for possession guard evaluation; `src/core/workflow/spine/guards.ts`
 * delegates `geodesicValidated` and `zeroEncroachments` here.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'
import { RESOLVED_EVICTION_STATUSES } from '@/shared/schemas/encroachment.schema'
import type { PillarCoordinate } from '@/shared/schemas/possession.schema'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Normalizes either PillarCoordinate[] or raw gps_trace[] ({ lat, lon, accuracy_m })
 * into PillarCoordinate[] for BoundaryDemarcationService verification.
 */
export function normalizePossessionGeodesicPoints(rawPoints: unknown): PillarCoordinate[] | null {
  if (!Array.isArray(rawPoints) || rawPoints.length === 0) {
    return null
  }

  const normalized: PillarCoordinate[] = []
  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i] as Record<string, any> | null | undefined
    if (!pt || typeof pt !== 'object') return null

    const latitude = pt.latitude ?? pt.lat
    const longitude = pt.longitude ?? pt.lon
    if (typeof latitude !== 'number' || typeof longitude !== 'number' || Number.isNaN(latitude) || Number.isNaN(longitude)) {
      return null
    }

    const accuracy = pt.accuracy_meters ?? pt.accuracy_m ?? 1.0
    normalized.push({
      pillar_id: String(pt.pillar_id || pt.pillar_name || `P-${i + 1}`),
      sequence_no: typeof pt.sequence_no === 'number' ? pt.sequence_no : i + 1,
      latitude,
      longitude,
      accuracy_meters: typeof accuracy === 'number' ? accuracy : Number(accuracy),
      status: pt.status || 'INSTALLED_INTACT',
      elevation_meters: pt.elevation_meters ?? null,
      photo_file_id: pt.photo_file_id ?? null,
      timestamp: pt.timestamp ?? pt.ts ?? null,
    })
  }

  return normalized
}

export const possessionGuards: Record<string, GuardFn> = {
  /**
   * geodesicValidated (DEC-35 / BR-45).
   * Validates geodesic survey coordinates and perimeter closure error.
   * Queries possession.record (Prisma model: `record`) selecting
   * { pillars, gps_trace, closure_error_meters, geofence_valid, schedule_ids, proposal_id }.
   */
  geodesicValidated: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const hasExplicitMeta = ctx.meta?.pillars !== undefined || ctx.meta?.gps_trace !== undefined
      let rawPoints: unknown = hasExplicitMeta
        ? (ctx.meta?.pillars ?? ctx.meta?.gps_trace)
        : null

      if (!hasExplicitMeta && ctx.entityId) {
        const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
        const rec = await client?.record?.findUnique?.({
          where: { possession_id: ctx.entityId },
          select: {
            pillars: true,
            gps_trace: true,
            closure_error_meters: true,
            geofence_valid: true,
            schedule_ids: true,
            proposal_id: true,
          },
        })

        // Fast-fail: pre-computed closure error already exceeds statutory tolerance
        if (rec?.closure_error_meters != null && Number(rec.closure_error_meters) > 0.50) {
          return {
            passed: false,
            reason: `Perimeter closure error ${rec.closure_error_meters}m exceeds statutory 0.50m limit (DEC-35/BR-45)`,
            metadata: { closureErrorMeters: rec.closure_error_meters },
          }
        }

        if (rec?.geofence_valid === false && !ctx.meta?.forceOverride) {
          return {
            passed: false,
            reason: 'Geofence validation flag is false on possession record (DEC-35/BR-45)',
          }
        }

        const dbPillars = Array.isArray(rec?.pillars) && rec.pillars.length > 0 ? rec.pillars : null
        const dbTrace = Array.isArray(rec?.gps_trace) && rec.gps_trace.length > 0 ? rec.gps_trace : null
        rawPoints = dbPillars ?? dbTrace ?? null
      }

      const pillars = normalizePossessionGeodesicPoints(rawPoints)
      if (!pillars || pillars.length === 0) {
        return {
          passed: false,
          reason: 'NO_GEODESIC_DATA: No boundary pillars or GPS trace found for possession record',
        }
      }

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
      if (verification.closureErrorMeters > BoundaryDemarcationService.MAX_CLOSURE_ERROR_METERS) {
        return {
          passed: false,
          reason: `Perimeter closure error ${verification.closureErrorMeters}m exceeds statutory 0.50m limit (DEC-35/BR-45)`,
          metadata: { closureErrorMeters: verification.closureErrorMeters },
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
   * Checks ctx.meta.activeEncroachments / hasActiveEncroachments first, then resolves
   * proposal_id and schedule_ids from possession.record and queries possession.encroachment
   * (where proposal_id matches and eviction_status not in RESOLVED_EVICTION_STATUSES).
   */
  zeroEncroachments: async (ctx: GuardContext): Promise<GuardResult> => {
    // Fast-fail from meta
    if (
      ctx.meta?.hasActiveEncroachments === true ||
      (ctx.meta?.activeEncroachments && Number(ctx.meta.activeEncroachments) > 0)
    ) {
      return {
        passed: false,
        reason: `BR-47: Cannot lock possession parcel with ${ctx.meta.activeEncroachments || 1} active encroachment(s) pending eviction`,
      }
    }

    // DB-backed check when entityId or proposalId is available
    const metaProposalId = (ctx.meta?.proposalId || ctx.meta?.proposal_id) as string | undefined
    if (ctx.entityId || metaProposalId) {
      try {
        const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
        let proposalId: string | undefined = metaProposalId
        let scheduleIds: unknown = ctx.meta?.scheduleIds ?? ctx.meta?.schedule_ids

        if ((!proposalId || !scheduleIds) && ctx.entityId && typeof client?.record?.findUnique === 'function') {
          const rec = await client.record.findUnique({
            where: { possession_id: ctx.entityId },
            select: { proposal_id: true, schedule_ids: true },
          })
          proposalId = proposalId ?? rec?.proposal_id
          scheduleIds = scheduleIds ?? rec?.schedule_ids
        }

        if (!proposalId && ctx.entityId && UUID_REGEX.test(ctx.entityId)) {
          proposalId = ctx.entityId
        }

        if (typeof client?.encroachment?.count === 'function' && proposalId) {
          const where: Record<string, unknown> = {
            proposal_id: proposalId,
            eviction_status: { notIn: [...RESOLVED_EVICTION_STATUSES] },
          }
          if (Array.isArray(scheduleIds) && scheduleIds.length > 0) {
            where.OR = [{ schedule_id: { in: scheduleIds } }, { schedule_id: null }]
          }

          const count = await client.encroachment.count({ where })
          if (count != null && Number(count) > 0) {
            return {
              passed: false,
              reason: `BR-47: ${count} active encroachment(s) detected on parcel. Eviction must be resolved before possession lock`,
            }
          }
        }
      } catch (err: any) {
        return {
          passed: false,
          reason: `BR-47: Encroachment verification failed: ${err?.message || 'Database error'}`,
        }
      }
    }

    return { passed: true }
  },

  /** 11. cbaChecklistComplete — CBA §11 + checklist gate (Fix 9 part 2)
   * Verifies that for CBA acquisition mode, Section 11 gazette notification is published
   * and CBA checklist items (prior-purchase attestation, Form-VII concurrence) are verified
   * before dispatching the field team. Passes through for non-CBA modes.
   */
  cbaChecklistComplete: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const acqModeId = ctx.meta?.acq_mode_id != null ? Number(ctx.meta.acq_mode_id) : undefined

      // Non-CBA modes pass through
      if (acqModeId !== ACQ_MODE_ID.CBA) {
        return { passed: true }
      }

      // CBA: require §11 gazette notification
      const s11Notified =
        ctx.meta?.s11_notified === true ||
        ctx.meta?.gazette_s11_ref != null ||
        ctx.meta?.section_11_notified === true

      if (!s11Notified) {
        return {
          passed: false,
          reason: 'CBA_SECTION_11_NOT_NOTIFIED: CBA Section 11 gazette notification must be published before field team dispatch (M5 §11 checklist gate)',
        }
      }

      // CBA: require checklist items verified (prior-purchase attestation, Form-VII concurrence, etc.)
      const checklistVerified =
        ctx.meta?.cba_checklist_complete === true ||
        ctx.meta?.checklistComplete === true ||
        ctx.meta?.cbaChecklistComplete === true

      if (!checklistVerified) {
        return {
          passed: false,
          reason: 'CBA_CHECKLIST_INCOMPLETE: CBA statutory checklist items (prior-purchase attestation, Form-VII concurrence) not yet verified (M5 checklist gate)',
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `CBA checklist guard evaluation failed: ${err.message}`,
      }
    }
  },
}
