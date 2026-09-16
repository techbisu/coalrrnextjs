import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LockPossessionUseCase } from '@/application/use-cases/possession/LockPossessionUseCase';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';

describe('LockPossessionUseCase', () => {
  let mockRepo: Partial<IPossessionRepository>;
  let useCase: LockPossessionUseCase;

  const validRecord: PossessionRecordEntity = {
    possession_id: 'POSS-REC-001',
    proposal_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    schedule_ids: [BigInt(101)],
    gps_trace: [{ lat: 23.5, lon: 87.2 }],
    geofence_valid: true,
    photo_file_ids: ['photo-1'],
    structure_check: [
      { id: '1', paf_code: 'PAF-001', structure_type: 'House', status: 'DEMOLISHED' },
      { id: '2', paf_code: 'PAF-002', structure_type: 'Cattle Shed', status: 'VACATED' },
    ],
    manager_signed: false,
    collector_signed: false,
    status: 'GEOTAG_VERIFIED',
    taken_by: 'surveyor-1',
    taken_ts: BigInt(1700000000),
    client_ts: BigInt(1700000000),
    entry_by: 'system',
    entry_ts: BigInt(1700000000),
  };

  beforeEach(() => {
    mockRepo = {
      findById: vi.fn().mockResolvedValue({ ...validRecord }),
      updateRecord: vi.fn().mockImplementation(async (id, data) => ({
        ...validRecord,
        ...data,
        status: data.status || validRecord.status,
      })),
      findProposalAcqMode: vi.fn().mockResolvedValue(1), // Default CBA mode
      createFormIvDocumentInstance: vi.fn().mockResolvedValue(undefined),
    };
    useCase = new LockPossessionUseCase(mockRepo as IPossessionRepository);
  });

  it('blocks SIGNED_LOCKED when any standing structure remains', async () => {
    (mockRepo.findById as any).mockResolvedValue({
      ...validRecord,
      structure_check: [
        { id: '1', paf_code: 'PAF-001', structure_type: 'House', status: 'DEMOLISHED' },
        { id: '2', paf_code: 'PAF-002', structure_type: 'Cattle Shed', status: 'STANDING' },
      ],
    });

    const result = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      collector_signed: true,
      collector_signed_name: 'District Collector',
      collector_proof_file_id: 'proof-pdf-1',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('Cannot lock physical possession: 1 structure(s) remain STANDING. Land must be unencumbered.');
  });

  it('allows SIGNED_LOCKED when all structures are cleared (DEMOLISHED/VACATED)', async () => {
    const result = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      collector_signed: true,
      collector_signed_name: 'District Collector',
      collector_proof_file_id: 'proof-pdf-1',
    });

    expect(result.isSuccess).toBe(true);
    if (result.isSuccess) {
      expect(result.value.status).toBe('SIGNED_LOCKED');
      expect(result.value.manager_signed).toBe(true);
      expect(result.value.collector_signed).toBe(true);
    }
  });

  it('rejects CBA mode (mode 1) without collector signature, name, or proof', async () => {
    (mockRepo.findProposalAcqMode as any).mockResolvedValue(1);

    const result = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      collector_signed: false,
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('Collector signature, name, and proof file are mandatory for CBA/RFCTLARR physical possession');
  });

  it('passes CBA mode with collector signature, name, and proof file', async () => {
    (mockRepo.findProposalAcqMode as any).mockResolvedValue(1);

    const result = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      collector_signed: true,
      collector_signed_name: 'Shri A.K. Sen, IAS',
      collector_signed_designation: 'District Magistrate & Collector',
      collector_proof_file_id: 'file-collector-signed-pdf-001',
    });

    expect(result.isSuccess).toBe(true);
    if (result.isSuccess) {
      expect(result.value.status).toBe('SIGNED_LOCKED');
      expect(result.value.collector_signed_name).toBe('Shri A.K. Sen, IAS');
      expect(result.value.collector_proof_file_id).toBe('file-collector-signed-pdf-001');
    }
  });

  it('requires seller acknowledgment and does not require collector signature for Direct Purchase (mode 6)', async () => {
    (mockRepo.findProposalAcqMode as any).mockResolvedValue(6);

    // Missing seller acknowledgment
    const failedResult = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      seller_acknowledged: false,
    });

    expect(failedResult.isFailure).toBe(true);
    expect(failedResult.error).toContain('Seller acknowledgment and seller signed name are mandatory for Direct Purchase physical possession');

    // With seller acknowledgment, no collector signature required
    const successResult = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      seller_acknowledged: true,
      seller_signed_name: 'Biren Mondal (Seller)',
      seller_proof_file_id: 'file-seller-deed-001',
    });

    expect(successResult.isSuccess).toBe(true);
    if (successResult.isSuccess) {
      expect(successResult.value.status).toBe('SIGNED_LOCKED');
      expect(mockRepo.updateRecord).toHaveBeenCalledWith(
        'POSS-REC-001',
        expect.objectContaining({
          status: 'SIGNED_LOCKED',
          manager_signed: true,
        })
      );
    }
  });

  it('cannot lock already SIGNED_LOCKED record (immutable)', async () => {
    (mockRepo.findById as any).mockResolvedValue({
      ...validRecord,
      status: 'SIGNED_LOCKED',
    });

    const result = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      collector_signed: true,
      collector_signed_name: 'District Collector',
      collector_proof_file_id: 'proof-pdf-1',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('already signed and locked');
  });
});
