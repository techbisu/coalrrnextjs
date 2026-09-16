import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { SyncPossessionOfflineCaptureUseCase } from '@/application/use-cases/possession/SyncPossessionOfflineCaptureUseCase';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';

describe('SyncPossessionOfflineCaptureUseCase', () => {
  let mockRepo: Partial<IPossessionRepository>;
  let useCase: SyncPossessionOfflineCaptureUseCase;
  let publicKeyPem: string;
  let privateKey: crypto.KeyObject;

  const validDeviceId = '123e4567-e89b-12d3-a456-426614174000';
  const validProposalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

  beforeEach(() => {
    const keyPair = crypto.generateKeyPairSync('ed25519');
    privateKey = keyPair.privateKey;
    publicKeyPem = keyPair.publicKey.export({ type: 'spki', format: 'pem' }) as string;

    mockRepo = {
      findMobileDevice: vi.fn().mockResolvedValue({
        device_id: validDeviceId,
        public_key: publicKeyPem,
        status: 'ACTIVE',
      }),
      appendSyncOutbox: vi.fn().mockResolvedValue({ sync_id: 'sync-uuid-001' }),
      updateSyncOutbox: vi.fn().mockResolvedValue(undefined),
      findProjectBoundaryByProposalId: vi.fn().mockResolvedValue(
        JSON.stringify({
          type: 'Polygon',
          coordinates: [
            [
              [87.0, 23.0],
              [88.0, 23.0],
              [88.0, 24.0],
              [87.0, 24.0],
              [87.0, 23.0],
            ],
          ],
        })
      ),
      validateGeofence: vi.fn().mockResolvedValue(true),
      checkFreezeDiff: vi.fn().mockResolvedValue({ total: 0, matched: 0, flagged: 0, details: [] }),
      findById: vi.fn().mockResolvedValue(null),
      createRecord: vi.fn().mockImplementation(async (data) => ({
        ...data,
        possession_id: data.possession_id || 'POSS-NEW-001',
        status: data.status || 'GEOTAG_VERIFIED',
      })),
      updateRecord: vi.fn().mockImplementation(async (id, data) => ({
        ...data,
        possession_id: id,
        status: data.status || 'GEOTAG_VERIFIED',
      })),
    };

    useCase = new SyncPossessionOfflineCaptureUseCase(mockRepo as IPossessionRepository);
  });

  function signPayload(payload: any): string {
    const dataBuffer = Buffer.from(JSON.stringify(payload));
    const sig = crypto.sign(null, dataBuffer, privateKey);
    return sig.toString('hex');
  }

  it('verifies valid Ed25519 signature successfully and rejects forged signature', async () => {
    const payload = {
      proposal_id: validProposalId,
      schedule_ids: [1, 2],
      gps_trace: [{ lat: 23.5, lon: 87.5 }],
      photo_file_ids: ['photo-1'],
      structure_check: [],
    };

    const validSignature = signPayload(payload);

    // 1. Valid signature succeeds
    const successResult = await useCase.execute({
      device_id: validDeviceId,
      client_ts: 1700000000,
      signature: validSignature,
      payload,
    });

    expect(successResult.isSuccess).toBe(true);
    if (successResult.isSuccess) {
      expect(successResult.value.status).toBe('GEOTAG_VERIFIED');
      expect(successResult.value.geofence_valid).toBe(true);
    }

    // 2. Forged signature fails
    const tamperedPayload = {
      ...payload,
      gps_trace: [{ lat: 23.999, lon: 87.999 }], // tampered coordinates
    };

    const failResult = await useCase.execute({
      device_id: validDeviceId,
      client_ts: 1700000000,
      signature: validSignature, // signature over original payload, not tampered
      payload: tamperedPayload,
    });

    expect(failResult.isFailure).toBe(true);
    expect(failResult.error).toContain('Invalid device cryptographic signature: payload integrity verification failed');
  });

  it('rejects overwriting a SIGNED_LOCKED record (immutability check)', async () => {
    const existingLockedRecord: PossessionRecordEntity = {
      possession_id: 'POSS-LOCKED-001',
      proposal_id: validProposalId,
      schedule_ids: [BigInt(1)],
      gps_trace: [{ lat: 23.5, lon: 87.5 }],
      geofence_valid: true,
      photo_file_ids: [],
      structure_check: [],
      manager_signed: true,
      collector_signed: true,
      status: 'SIGNED_LOCKED',
      taken_by: 'surveyor-1',
      taken_ts: BigInt(1700000000),
      client_ts: BigInt(1700000000),
      entry_by: 'system',
      entry_ts: BigInt(1700000000),
    };

    (mockRepo.findById as any).mockResolvedValue(existingLockedRecord);

    const payload = {
      possession_id: 'POSS-LOCKED-001',
      proposal_id: validProposalId,
      schedule_ids: [1],
      gps_trace: [{ lat: 23.5, lon: 87.5 }],
      photo_file_ids: [],
      structure_check: [],
    };

    const signature = signPayload(payload);

    const result = await useCase.execute({
      device_id: validDeviceId,
      client_ts: 1700000000,
      signature,
      payload,
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('Possession record is already SIGNED_LOCKED and immutable');
  });

  it('fails closed when project boundary GeoJSON is missing', async () => {
    // Boundary returns null
    (mockRepo.findProjectBoundaryByProposalId as any).mockResolvedValue(null);

    const payload = {
      proposal_id: validProposalId,
      schedule_ids: [1],
      gps_trace: [{ lat: 23.5, lon: 87.5 }],
      photo_file_ids: [],
      structure_check: [],
    };

    const signature = signPayload(payload);

    const result = await useCase.execute({
      device_id: validDeviceId,
      client_ts: 1700000000,
      signature,
      payload,
    });

    // When boundary is missing, isGeofenceValid = false -> status becomes REJECTED
    expect(result.isSuccess).toBe(true);
    if (result.isSuccess) {
      expect(result.value.geofence_valid).toBe(false);
      expect(result.value.status).toBe('REJECTED');
      expect(result.value.rejection_reason).toContain('outside authorized project boundary');
    }
  });
});
