import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import {
  CapturePossessionSchema,
  CapturePossessionInput,
} from '@/shared/schemas/possession.schema';
import { Audit } from '@/core/audit/services/AuditService';
import { nowEpoch } from '@/shared/utils/epoch';

export interface CaptureResult {
  possession_id: string;
  geofence_valid: boolean;
  status: string;
  rejection_reason?: string | null;
  freeze_diff?: any;
}

export class CapturePossessionUseCase
  implements IUseCase<CapturePossessionInput, CaptureResult>
{
  constructor(private repo: IPossessionRepository) {}

  async execute(request: CapturePossessionInput): Promise<Result<CaptureResult>> {
    try {
      const parsed = CapturePossessionSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const {
        possession_id,
        proposal_id,
        schedule_ids,
        claim_id,
        gps_trace,
        photo_file_ids,
        structure_check,
        incomplete_reason,
        follow_up_date,
        captured_by = 'system_officer',
      } = parsed.data;

      // 1. Immutability check: if possession_id provided, verify existing is not already SIGNED_LOCKED
      if (possession_id) {
        const existing = await this.repo.findById(possession_id);
        if (existing && existing.status === 'SIGNED_LOCKED') {
          return Fail('Cannot capture: Possession record is already SIGNED_LOCKED and immutable');
        }
      }

      // 2. Geofence polygon boundary check (if coordinates provided)
      let isGeofenceValid = true;
      let rejectionReason: string | null = null;

      if (gps_trace && gps_trace.length > 0) {
        const boundaryGeoJson = await this.repo.findProjectBoundaryByProposalId(proposal_id);
        if (boundaryGeoJson) {
          isGeofenceValid = await this.repo.validateGeofence(gps_trace, boundaryGeoJson);
          if (!isGeofenceValid) {
            rejectionReason = 'Captured coordinates fall outside authorized project boundary';
          }
        }
      }

      // 3. Freeze diff check against pre-notification satellite freeze
      const freezeDiffResult = await this.repo.checkFreezeDiff(proposal_id, structure_check);

      // 4. Determine state
      let newStatus: string;
      if (!isGeofenceValid) {
        newStatus = 'REJECTED';
      } else if (
        incomplete_reason ||
        structure_check.some((s) => s.status === 'STANDING')
      ) {
        newStatus = 'INCOMPLETE';
      } else {
        newStatus = 'GEOTAG_VERIFIED';
      }

      // 5. Update or create the possession record
      let record: PossessionRecordEntity;
      const epochTs = nowEpoch();

      if (possession_id) {
        record = await this.repo.updateRecord(possession_id, {
          gps_trace,
          geofence_valid: isGeofenceValid,
          photo_file_ids,
          structure_check,
          freeze_diff: freezeDiffResult,
          status: newStatus,
          rejection_reason: rejectionReason,
          incomplete_reason: incomplete_reason || null,
          follow_up_date: follow_up_date ? new Date(follow_up_date) : null,
          taken_by: captured_by,
          taken_ts: epochTs,
        });
      } else {
        const generatedId = `POSS-${proposal_id.slice(0, 8)}-${Date.now().toString().slice(-6)}`;
        record = await this.repo.createRecord({
          possession_id: generatedId,
          proposal_id,
          schedule_ids: schedule_ids as bigint[],
          claim_id,
          gps_trace,
          geofence_valid: isGeofenceValid,
          photo_file_ids,
          structure_check,
          freeze_diff: freezeDiffResult,
          status: newStatus,
          rejection_reason: rejectionReason,
          incomplete_reason: incomplete_reason || null,
          follow_up_date: follow_up_date ? new Date(follow_up_date) : null,
          client_ts: epochTs,
          taken_by: captured_by,
          taken_ts: epochTs,
          entry_by: captured_by,
        });
      }

      // 6. Audit log
      await Audit.logCustomAction({
        activity: `POSSESSION_CAPTURED: Web-based field capture completed for record ${record.possession_id} (Proposal: ${proposal_id}, Status: ${newStatus}, Photos: ${photo_file_ids.length}, Coordinates: ${gps_trace.length})`,
        userId: captured_by,
      }).catch((err) => console.warn('[CapturePossessionUseCase] Audit error:', err));

      return Ok({
        possession_id: record.possession_id,
        geofence_valid: isGeofenceValid,
        status: newStatus,
        rejection_reason: rejectionReason,
        freeze_diff: freezeDiffResult,
      });
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
