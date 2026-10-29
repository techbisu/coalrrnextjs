import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import {
  SyncPossessionOfflineCaptureSchema,
  SyncPossessionOfflineCaptureInput,
} from '@/shared/schemas/possession.schema';
import crypto from 'crypto';
import { Audit } from '@/core/audit/services/AuditService';
import { nowEpoch } from '@/shared/utils/epoch';

export interface SyncCaptureResult {
  possession_id: string;
  geofence_valid: boolean;
  status: string;
  rejection_reason?: string | null;
  freeze_diff?: any;
}

export class SyncPossessionOfflineCaptureUseCase
  implements IUseCase<SyncPossessionOfflineCaptureInput, SyncCaptureResult>
{
  constructor(private repo: IPossessionRepository) {}

  async execute(request: SyncPossessionOfflineCaptureInput): Promise<Result<SyncCaptureResult>> {
    try {
      const parsed = SyncPossessionOfflineCaptureSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const { device_id, client_ts, signature, payload } = parsed.data;

      // 1. Verify mobile device registration
      const device = await this.repo.findMobileDevice(device_id);
      if (!device || device.status !== 'ACTIVE') {
        return Fail('Unauthorized or revoked mobile device');
      }

      if (!device.public_key) {
        return Fail('Device public key not found or unregistered');
      }

      // 2. Cryptographic signature verification (Ed25519)
      try {
        let keyObject: crypto.KeyObject;
        if (typeof device.public_key === 'string' && device.public_key.includes('BEGIN PUBLIC KEY')) {
          keyObject = crypto.createPublicKey(device.public_key);
        } else if (typeof device.public_key === 'string' && /^[0-9a-fA-F]+$/.test(device.public_key)) {
          const rawKey = Buffer.from(device.public_key, 'hex');
          if (rawKey.length === 32) {
            // Raw 32-byte Ed25519 public key wrapped into standard SPKI ASN.1
            const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex');
            keyObject = crypto.createPublicKey({
              key: Buffer.concat([spkiPrefix, rawKey]),
              format: 'der',
              type: 'spki',
            });
          } else {
            keyObject = crypto.createPublicKey({
              key: rawKey,
              format: 'der',
              type: 'spki',
            });
          }
        } else {
          keyObject = crypto.createPublicKey(device.public_key);
        }

        let sigBuffer: Buffer;
        if (/^[0-9a-fA-F]+$/.test(signature)) {
          sigBuffer = Buffer.from(signature, 'hex');
        } else {
          sigBuffer = Buffer.from(signature, 'base64');
        }

        const rawPayload = (request as any).payload ?? payload;
        const dataBuffer = Buffer.from(
          typeof rawPayload === 'string'
            ? rawPayload
            : JSON.stringify(rawPayload, (_, v) => (typeof v === 'bigint' ? Number(v) : v))
        );
        const isValid = crypto.verify(null, dataBuffer, keyObject, sigBuffer);
        if (!isValid) {
          return Fail('Invalid device cryptographic signature: payload integrity verification failed');
        }
      } catch {
        return Fail('Invalid device cryptographic signature: payload integrity verification failed');
      }

      // 3. Immutability check: if possession_id provided, verify existing is not already SIGNED_LOCKED
      if (payload.possession_id) {
        const existing = await this.repo.findById(payload.possession_id);
        if (existing && existing.status === 'SIGNED_LOCKED') {
          return Fail('Cannot sync capture: Possession record is already SIGNED_LOCKED and immutable');
        }
      }

      // 4. Append raw sync packet to sync outbox
      const { sync_id } = await this.repo.appendSyncOutbox({
        device_id,
        payload_type: 'POSSESSION_RECORD',
        payload,
        client_ts: BigInt(client_ts),
        signature,
      });

      // 5. Geofence Validation against project boundary (fail-closed if boundary missing)
      const boundaryGeoJson = await this.repo.findProjectBoundaryByProposalId(payload.proposal_id);
      let isGeofenceValid = false;
      if (boundaryGeoJson) {
        isGeofenceValid = await this.repo.validateGeofence(payload.gps_trace, boundaryGeoJson);
      }

      // 4. Satellite Freeze comparison for structures
      let freezeDiffResult: any = {};
      if (payload.structure_check && payload.structure_check.length > 0) {
        freezeDiffResult = await this.repo.checkFreezeDiff(payload.proposal_id, payload.structure_check);
      }

      // 5. Determine status
      let newStatus = isGeofenceValid ? 'GEOTAG_VERIFIED' : 'REJECTED';
      let rejectionReason = isGeofenceValid
        ? null
        : 'GPS coordinates fall outside authorized project boundary';

      if (payload.incomplete_reason) {
        newStatus = 'INCOMPLETE';
      }

      // 6. Update or create the possession record
      let record: PossessionRecordEntity;
      if (payload.possession_id) {
        record = await this.repo.updateRecord(payload.possession_id, {
          gps_trace: payload.gps_trace,
          geofence_valid: isGeofenceValid,
          photo_file_ids: payload.photo_file_ids,
          structure_check: payload.structure_check,
          freeze_diff: freezeDiffResult,
          status: newStatus,
          rejection_reason: rejectionReason,
          incomplete_reason: payload.incomplete_reason,
          follow_up_date: payload.follow_up_date ? new Date(payload.follow_up_date) : null,
          device_id,
          sync_id,
        });
      } else {
        const generatedId = `POSS-${payload.proposal_id.slice(0, 8)}-${Date.now().toString().slice(-6)}`;
        record = await this.repo.createRecord({
          possession_id: generatedId,
          proposal_id: payload.proposal_id,
          schedule_ids: payload.schedule_ids as bigint[],
          claim_id: payload.claim_id,
          gps_trace: payload.gps_trace,
          geofence_valid: isGeofenceValid,
          photo_file_ids: payload.photo_file_ids,
          structure_check: payload.structure_check,
          freeze_diff: freezeDiffResult,
          status: newStatus,
          rejection_reason: rejectionReason,
          incomplete_reason: payload.incomplete_reason,
          follow_up_date: payload.follow_up_date ? new Date(payload.follow_up_date) : null,
          device_id,
          sync_id,
          client_ts: BigInt(client_ts),
          taken_by: device.device_id,
          taken_ts: nowEpoch(),
          entry_by: 'mobile_sync',
        });
      }

      // 7. Mark sync outbox as APPLIED or REJECTED
      await this.repo.updateSyncOutbox(
        sync_id,
        isGeofenceValid ? 'APPLIED' : 'REJECTED',
        rejectionReason || undefined,
        record.possession_id
      );

      await Audit.logCustomAction({
        activity: `POSSESSION_OFFLINE_SYNC: Packet ${sync_id} synced for record ${record.possession_id} (Geofence: ${isGeofenceValid ? 'VALID' : 'INVALID'}, Status: ${newStatus}) from device ${device_id}`,
        userId: device_id,
      }).catch((err) => console.warn('[SyncPossessionOfflineCaptureUseCase] Audit error:', err));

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
