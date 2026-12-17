import { nowEpoch } from '@/shared/utils/epoch';
import crypto from 'crypto'
import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core'
import { Audit } from '@/core/audit/services/AuditService'
import { timelineService } from '@/core/workflow/services/TimelineService'
import { normalizeFreezeTriggerEvent } from '@/lib/utils/acq-mode'

export class SatelliteFreezeService {
  /**
   * Captures an immutable satellite baseline freeze snapshot for an acquisition proposal.
   * Loads plot schedule, hashes the geometry/area payload deterministically, records in master.satellite_freeze,
   * stamps freeze_dt on acq_proposal, logs audit event, and appends to timeline_event if active instance exists.
   *
   * Computation Details:
   * Deterministically orders and serializes plot schedule vector attributes (mouza_lgd, plot_no, to_be_acquired_area)
   * into a standardized JSON payload, then generates a SHA-256 hex digest to establish an unalterable baseline.
   * Handles proposals with plots gracefully (as well as edge cases with zero plots).
   */
  async captureFreezeSnapshot(
    proposalId: string,
    eventCode: string,
    actor: string = 'system'
  ): Promise<Result<{ hash: string; plotsCount: number }>> {
    try {
      // 1. Load plot schedules sorted deterministically
      const plots = await db.plot_schedule.findMany({
        where: { proposal_id: proposalId },
        select: {
          plot_no: true,
          mouza_lgd: true,
          to_be_acquired_area: true,
        },
        orderBy: [{ mouza_lgd: 'asc' }, { plot_no: 'asc' }],
      })

      // 2. Deterministic SHA-256 hash calculation
      // TODO (PRODUCTION_GIS): Currently computing deterministic baseline from vector plot geometry and schedule attributes. In production with satellite imagery pipeline (ISRO Bhuvan / Planet / Sentinel), ingest geoTIFF/raster buffer into crypto SHA-256 for true raster pixel hash.
      const plotData = JSON.stringify(
        plots.map((p) => ({
          plot_no: p.plot_no,
          mouza_lgd: p.mouza_lgd != null ? String(p.mouza_lgd) : null,
          to_be_acquired_area: p.to_be_acquired_area != null ? String(p.to_be_acquired_area) : null,
        }))
      )
      const canonicalEvent = normalizeFreezeTriggerEvent(eventCode)
      const imageryHash = crypto.createHash('sha256').update(plotData).digest('hex')
      const imageryPath = `/storage/satellite/${proposalId}/${canonicalEvent}.tif`
      const capturedTs = nowEpoch()

      // 3. Upsert into master.satellite_freeze
      try {
        await db.satellite_freeze.upsert({
          where: {
            proposal_id_trigger_event: {
              proposal_id: proposalId,
              trigger_event: canonicalEvent,
            },
          },
          create: {
            proposal_id: proposalId,
            trigger_event: canonicalEvent,
            imagery_path: imageryPath,
            imagery_hash: imageryHash,
            captured_ts: capturedTs,
            created_by: actor,
          },
          update: {
            imagery_path: imageryPath,
            imagery_hash: imageryHash,
            captured_ts: capturedTs,
            created_by: actor,
          },
        })
      } catch (err: any) {
        // Defensive: retry with canonical chk_sf_event value ('S9_NOTIFIED' / 'S19_NOTIFIED' / 'DEED_EXECUTED')
        if (err?.message?.includes('chk_sf_event') || err?.code === 'P2010') {
          console.warn(
            `[SatelliteFreezeService] chk_sf_event check constraint fallback triggered for event ${eventCode}`
          )
          const fallbackEvent = normalizeFreezeTriggerEvent(eventCode)
          await db.satellite_freeze.upsert({
            where: {
              proposal_id_trigger_event: {
                proposal_id: proposalId,
                trigger_event: fallbackEvent,
              },
            },
            create: {
              proposal_id: proposalId,
              trigger_event: fallbackEvent,
              imagery_path: imageryPath,
              imagery_hash: imageryHash,
              captured_ts: capturedTs,
              created_by: actor,
            },
            update: {
              imagery_path: imageryPath,
              imagery_hash: imageryHash,
              captured_ts: capturedTs,
              created_by: actor,
            },
          })
        } else {
          throw err
        }
      }

      // 4. Update acq_proposal freeze date
      await db.acq_proposal.update({
        where: { proposal_id: proposalId },
        data: { freeze_dt: new Date() },
      })

      // 5. Audit log
      await Audit.logCustomAction({
        activity: `[SATELLITE_FREEZE] Proposal ${proposalId} frozen on event ${canonicalEvent} (hash: ${imageryHash})`,
        userId: actor || 'system',
      }).catch(console.error)

      // 6. Record timeline event if active process exists
      const activeProcess = await db.process.findFirst({
        where: {
          entity_id: proposalId,
        },
        select: { id: true, state: true },
      })

      if (activeProcess) {
        const numericActor = parseInt(String(actor), 10)
        await timelineService.recordEvent({
          processInstanceId: activeProcess.id,
          eventType: 'SATELLITE_FREEZE_CAPTURED',
          eventCategory: 'WORKFLOW',
          actorUserId: Number.isFinite(numericActor) && numericActor > 0 ? numericActor : undefined,
          fromPhase: activeProcess.state,
          toPhase: activeProcess.state,
          message: `Satellite freeze baseline captured for event ${canonicalEvent}`,
          metadataJson: {
            proposal_id: proposalId,
            trigger_event: canonicalEvent,
            imagery_hash: imageryHash,
            plot_count: plots.length,
          },
        })
      }

      return Ok({ hash: imageryHash, plotsCount: plots.length })
    } catch (e: any) {
      console.error('[SatelliteFreezeService] captureFreezeSnapshot error:', e)
      return Fail(e.message ?? 'Failed to capture satellite freeze snapshot')
    }
  }
}

export const satelliteFreezeService = new SatelliteFreezeService()
