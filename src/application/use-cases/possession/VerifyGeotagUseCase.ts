import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import { VerifyGeotagSchema, VerifyGeotagInput } from '@/shared/schemas/possession.schema';
import { Audit } from '@/core/audit/services/AuditService';

export class VerifyGeotagUseCase implements IUseCase<VerifyGeotagInput, PossessionRecordEntity> {
  constructor(private repo: IPossessionRepository) {}

  async execute(request: VerifyGeotagInput): Promise<Result<PossessionRecordEntity>> {
    try {
      const parsed = VerifyGeotagSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const input = parsed.data;

      const record = await this.repo.findById(input.possession_id);
      if (!record) {
        return Fail(`Possession record ${input.possession_id} not found`);
      }

      if (record.status === 'SIGNED_LOCKED') {
        return Fail('Possession record is already locked and immutable');
      }

      // Validates that possession record is in CAPTURED or INCOMPLETE state (or DISPATCHED / SUBMITTED)
      const eligibleStatuses = ['CAPTURED', 'INCOMPLETE', 'DISPATCHED', 'AWAITING_DISPATCH'];
      if (!eligibleStatuses.includes(record.status)) {
        return Fail(`Possession record must be in CAPTURED or INCOMPLETE state to verify geotag, currently: ${record.status}`);
      }

      // Check standing structures
      const standingStructures = (record.structure_check || []).filter((s) => s.status === 'STANDING');
      if (standingStructures.length > 0 && !input.force_override) {
        return Fail(`Cannot verify geotag: ${standingStructures.length} standing structures remain unvacated. Use force override with justification to bypass.`);
      }

      // Validate boundary if GPS points exist
      let geofenceValid = record.geofence_valid;
      if (record.gps_trace && record.gps_trace.length > 0) {
        const boundaryGeoJson = await this.repo.findProjectBoundaryByProposalId(record.proposal_id);
        if (boundaryGeoJson) {
          geofenceValid = await this.repo.validateGeofence(record.gps_trace, boundaryGeoJson);
        }
      } else {
        geofenceValid = true; // Manual entry / unforced GPS accepted
      }

      if (!geofenceValid && !input.force_override) {
        return Fail('Geofence boundary verification failed: coordinates fall outside project boundary. Justification required to override.');
      }

      const updated = await this.repo.updateRecord(record.possession_id, {
        status: 'GEOTAG_VERIFIED',
        geofence_valid: geofenceValid,
        rejection_reason: null,
        updt_by: input.verified_by || 'system_surveyor',
      });

      await Audit.logCustomAction({
        activity: `POSSESSION_GEOTAG_VERIFIED: Record ${record.possession_id} geofence validated and advanced to GEOTAG_VERIFIED. Remarks: ${input.remarks || 'None'}`,
        userId: input.verified_by || 'system_surveyor',
      }).catch((err) => console.warn('[VerifyGeotagUseCase] Audit error:', err));

      return Ok(updated);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
