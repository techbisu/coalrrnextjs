import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LockPossessionUseCase } from '@/application/use-cases/possession/LockPossessionUseCase';
import { GenerateFormIvCertificateUseCase } from '@/application/use-cases/possession/GenerateFormIvCertificateUseCase';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import { EventBus } from '@/core/notifications/EventBus';
import { ACQ_MODE_ID, CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config';
import { Ok, Fail } from '@/core/result/Result';
import { domainEventRegistry } from '@/core/jobs/handlers/processDomainEvent.job';
import { manualMilestoneService } from '@/core/workflow/services/ManualMilestoneService';

describe('LockPossessionUseCase', () => {
  let mockRepo: Partial<IPossessionRepository>;
  let mockGenerateFormIv: Pick<GenerateFormIvCertificateUseCase, 'execute'>;
  let eventPublishSpy: any;
  let useCase: LockPossessionUseCase;

  const proposalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

  const validRecord: PossessionRecordEntity = {
    possession_id: 'POSS-REC-001',
    proposal_id: proposalId,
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
    vi.restoreAllMocks();

    mockRepo = {
      findById: vi.fn().mockResolvedValue({ ...validRecord }),
      findProposalById: vi.fn().mockResolvedValue({
        proposal_id: proposalId,
        proposal_no: 'PROP-CBA-01',
        acq_mode_id: ACQ_MODE_ID.CBA,
        deed_reg_no: null,
        gazette_s11_ref: 'GAZETTE-S11-2026-001',
      }),
      findProposalAcqMode: vi.fn().mockResolvedValue(ACQ_MODE_ID.CBA),
      lockRecord: vi.fn().mockImplementation(async (id, data) => ({
        ...validRecord,
        ...data,
        possession_id: id,
        status: 'SIGNED_LOCKED',
        locked_ts: data.locked_ts ?? BigInt(1700000500),
      })),
      updateRecord: vi.fn().mockImplementation(async (id, data) => ({
        ...validRecord,
        ...data,
        status: data.status || validRecord.status,
      })),
    };

    mockGenerateFormIv = {
      execute: vi.fn().mockResolvedValue(
        Ok({
          skipped: false,
          handoverType: 'PHYSICAL',
          instanceId: 'doc-inst-uuid-001',
          documentInstanceId: 'doc-inst-uuid-001',
          fileId: 'file-uuid-001',
          templateCode: 'FORM_IV_POSSESSION',
          certificateUrl: '/api/files/file-uuid-001/download',
          closureErrorMeters: 0.12,
        })
      ),
    };

    eventPublishSpy = vi
      .spyOn(EventBus, 'publish')
      .mockResolvedValue(undefined);

    useCase = new LockPossessionUseCase(
      mockRepo as IPossessionRepository,
      mockGenerateFormIv as unknown as GenerateFormIvCertificateUseCase
    );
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
    expect(result.error).toContain(
      'Cannot lock physical possession: 1 structure(s) remain STANDING. Land must be unencumbered.'
    );
    expect(mockGenerateFormIv.execute).not.toHaveBeenCalled();
    expect(mockRepo.lockRecord).not.toHaveBeenCalled();
    expect(eventPublishSpy).not.toHaveBeenCalled();
  });

  it('allows SIGNED_LOCKED when all structures are cleared and invokes real Form-IV generation + publishes POSSESSION_VERIFIED', async () => {
    const result = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      collector_signed: true,
      collector_signed_name: 'District Collector',
      collector_proof_file_id: 'proof-pdf-1',
      actor_id: 'user-42',
    });

    expect(result.isSuccess).toBe(true);
    expect(mockGenerateFormIv.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        possessionId: 'POSS-REC-001',
        actorId: 'user-42',
        handoverType: 'PHYSICAL',
        managerSignatureText: 'Mine Manager Digisign',
        collectorName: 'District Collector',
      })
    );

    if (result.isSuccess) {
      expect(result.value.status).toBe('SIGNED_LOCKED');
      expect(result.value.manager_signed).toBe(true);
      expect(result.value.collector_signed).toBe(true);
      expect(result.value.form_iv_instance_id).toBe('doc-inst-uuid-001');
      expect(result.value.handover_type).toBe('PHYSICAL');
    }

    expect(eventPublishSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'POSSESSION_VERIFIED',
        module: MODULE_CODES.POSSESSION,
        entity_id: 'POSS-REC-001',
        user_id: 'user-42',
        data: expect.objectContaining({
          proposal_id: proposalId,
          possession_id: 'POSS-REC-001',
          acq_mode_id: ACQ_MODE_ID.CBA,
          schedule_ids: ['101'],
          locked_ts: expect.any(Number),
          actor: 'user-42',
          handover_type: 'PHYSICAL',
          form_iv_instance_id: 'doc-inst-uuid-001',
        }),
      }),
      // EventBus.publish(payload, tx) — the transactional outbox client is the 2nd arg
      expect.anything()
    );
  });

  it('rejects CBA mode (mode 1) without collector signature, name, or proof', async () => {
    (mockRepo.findProposalById as any).mockResolvedValue({
      proposal_id: proposalId,
      acq_mode_id: ACQ_MODE_ID.CBA,
      gazette_s11_ref: 'GAZETTE-S11-2026-001',
    });

    const result = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      collector_signed: false,
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain(
      'Collector signature, name, and proof file are mandatory for CBA/RFCTLARR physical possession'
    );
    expect(mockGenerateFormIv.execute).not.toHaveBeenCalled();
    expect(eventPublishSpy).not.toHaveBeenCalled();
  });

  it('blocks CBA/RFCTLARR lock fail-closed if Form-IV generation fails', async () => {
    vi.mocked(mockGenerateFormIv.execute).mockResolvedValue(
      Fail({
        code: 'TEMPLATE_MISSING',
        message: 'FORM_IV_POSSESSION template missing or inactive',
      })
    );

    (mockRepo.findProposalById as any).mockResolvedValue({
      proposal_id: proposalId,
      acq_mode_id: ACQ_MODE_ID.CBA,
      gazette_s11_ref: 'GAZETTE-S11-2026-001',
    });

    const result = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      collector_signed: true,
      collector_signed_name: 'Shri A.K. Sen, IAS',
      collector_proof_file_id: 'file-collector-signed-pdf-001',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('FORM_IV_POSSESSION template missing or inactive');
    expect(mockRepo.lockRecord).not.toHaveBeenCalled();
    expect(mockRepo.updateRecord).not.toHaveBeenCalled();
    expect(eventPublishSpy).not.toHaveBeenCalled();
  });

  it('enforces collector_memo_no for RFCTLARR (mode 2) and succeeds when provided', async () => {
    (mockRepo.findProposalById as any).mockResolvedValue({
      proposal_id: proposalId,
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
    });

    const missingMemoResult = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      collector_signed: true,
      collector_signed_name: 'District Collector',
      collector_proof_file_id: 'proof-pdf-rft',
      payment_recorded: true,
    });

    expect(missingMemoResult.isFailure).toBe(true);
    expect(missingMemoResult.error).toContain('collector_memo_no');
    expect(mockGenerateFormIv.execute).not.toHaveBeenCalled();

    const successResult = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      collector_signed: true,
      collector_signed_name: 'District Collector',
      collector_proof_file_id: 'proof-pdf-rft',
      collector_memo_no: 'LA/RFCTLARR/2026/88',
      payment_recorded: true,
    });

    expect(successResult.isSuccess).toBe(true);
    expect(mockGenerateFormIv.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        acqModeId: ACQ_MODE_ID.RFCTLARR,
        collectorMemoNo: 'LA/RFCTLARR/2026/88',
        handoverType: 'PHYSICAL',
      })
    );
    expect(eventPublishSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'POSSESSION_VERIFIED',
        data: expect.objectContaining({
          acq_mode_id: ACQ_MODE_ID.RFCTLARR,
          collector_memo_no: 'LA/RFCTLARR/2026/88',
          form_iv_instance_id: 'doc-inst-uuid-001',
        }),
      }),
      // EventBus.publish(payload, tx) — the transactional outbox client is the 2nd arg
      expect.anything()
    );
  });

  it('Direct Purchase (mode 6): enforces deed_reference, skips Form-IV, sets SYMBOLIC, and publishes POSSESSION_VERIFIED', async () => {
    (mockRepo.findProposalById as any).mockResolvedValue({
      proposal_id: proposalId,
      acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
      deed_reg_no: null,
    });

    // 1. Missing deed reference fails closed
    const missingDeedResult = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      seller_acknowledged: true,
      seller_signed_name: 'Biren Mondal (Seller)',
    });

    expect(missingDeedResult.isFailure).toBe(true);
    expect(missingDeedResult.error).toContain('Registered sale deed reference');
    expect(mockGenerateFormIv.execute).not.toHaveBeenCalled();

    // 2. Missing seller acknowledgment and missing refusal note fails closed
    const missingAckResult = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      deed_reference: 'DEED-WB-2026-501',
      seller_acknowledged: false,
    });

    expect(missingAckResult.isFailure).toBe(true);
    expect(missingAckResult.error).toContain(
      'Seller acknowledgment and seller signed name are mandatory for Direct Purchase physical possession'
    );

    // 3. Valid seller acknowledgment + deed_reference succeeds with SYMBOLIC bypass
    const successResult = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      deed_reference: 'DEED-WB-2026-501',
      seller_acknowledged: true,
      seller_signed_name: 'Biren Mondal (Seller)',
      seller_proof_file_id: 'file-seller-deed-001',
      actor_id: 'dp-officer-1',
    });

    expect(successResult.isSuccess).toBe(true);
    expect(mockGenerateFormIv.execute).not.toHaveBeenCalled();

    if (successResult.isSuccess) {
      expect(successResult.value.status).toBe('SIGNED_LOCKED');
      expect(successResult.value.handover_type).toBe('SYMBOLIC');
      expect(successResult.value.form_iv_instance_id).toBeNull();
      expect(successResult.value.deed_reference).toBe('DEED-WB-2026-501');
    }

    expect(mockRepo.lockRecord).toHaveBeenCalledWith(
      'POSS-REC-001',
      expect.objectContaining({
        status: 'SIGNED_LOCKED',
        handover_type: 'SYMBOLIC',
        form_iv_instance_id: null,
        deed_reference: 'DEED-WB-2026-501',
        manager_signed: true,
      })
    );

    expect(eventPublishSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'POSSESSION_VERIFIED',
        module: MODULE_CODES.POSSESSION,
        entity_id: 'POSS-REC-001',
        user_id: 'dp-officer-1',
        data: expect.objectContaining({
          proposal_id: proposalId,
          possession_id: 'POSS-REC-001',
          acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
          schedule_ids: ['101'],
          locked_ts: expect.any(Number),
          actor: 'dp-officer-1',
          handover_type: 'SYMBOLIC',
          form_iv_instance_id: null,
          deed_reference: 'DEED-WB-2026-501',
        }),
      }),
      expect.anything()
    );
  });

  it('Direct Purchase (mode 6): supports documented seller refusal/unavailability with >= 20 char justification & witness note', async () => {
    (mockRepo.findProposalById as any).mockResolvedValue({
      proposal_id: proposalId,
      acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
      deed_reg_no: 'DEED-REG-909',
    });

    // Short justification (< 20 chars) fails BR-29
    const shortNoteResult = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      seller_acknowledged: false,
      remarks: 'Refused to sign',
      witness_note: 'Witnessed by Amin Clerk',
    });
    expect(shortNoteResult.isFailure).toBe(true);
    expect(shortNoteResult.error).toContain('at least 20 characters');

    // Valid documented refusal with deed_reg_no from proposal succeeds without geofence_valid=true
    (mockRepo.findById as any).mockResolvedValue({
      ...validRecord,
      geofence_valid: false,
      pillars: [],
      gps_trace: [],
    });

    const documentedRefusalResult = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      seller_acknowledged: false,
      remarks:
        'Seller unavailable on site after registered sale deed payment settlement; symbolic possession recorded.',
      witness_note: 'Witnessed by Shri D. Chatterjee (Kanungo) and Gram Pradhan',
    });

    expect(documentedRefusalResult.isSuccess).toBe(true);
    expect(mockGenerateFormIv.execute).not.toHaveBeenCalled();
    expect(eventPublishSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'POSSESSION_VERIFIED',
        data: expect.objectContaining({
          acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
          handover_type: 'SYMBOLIC',
          deed_reference: 'DEED-REG-909',
          seller_refusal_documented: true,
        }),
      }),
      expect.anything()
    );
  });

  it('fails closed when proposal acq_mode_id is missing', async () => {
    (mockRepo.findProposalById as any).mockResolvedValue({
      proposal_id: proposalId,
      acq_mode_id: null,
    });
    (mockRepo.findProposalAcqMode as any).mockResolvedValue(null);

    const result = await useCase.execute({
      possession_id: 'POSS-REC-001',
      manager_signature_text: 'Mine Manager Digisign',
      collector_signed: true,
      collector_signed_name: 'Collector',
      collector_proof_file_id: 'proof-1',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('acq_mode_id');
    expect(mockRepo.lockRecord).not.toHaveBeenCalled();
    expect(eventPublishSpy).not.toHaveBeenCalled();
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
    expect(eventPublishSpy).not.toHaveBeenCalled();
  });

  it('routes POSSESSION_VERIFIED handler to ManualMilestoneService.recordMilestone for POSSESSION_TAKEN across DP and CBA', async () => {
    const recordSpy = vi
      .spyOn(manualMilestoneService, 'recordMilestone')
      .mockResolvedValue({
        isSuccess: true,
        isFailure: false,
        value: { id: 'ms-001' },
      } as any);

    const dpOutcome = await domainEventRegistry.POSSESSION_VERIFIED({
      event_name: 'POSSESSION_VERIFIED',
      entity_id: 'POSS-REC-001',
      user_id: 'dp-officer-1',
      proposal_id: proposalId,
      possession_id: 'POSS-REC-001',
      acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
      handover_type: 'SYMBOLIC',
      deed_reference: 'DEED-WB-2026-501',
      actor: 'dp-officer-1',
    });

    expect(dpOutcome.handled).toBe(true);
    expect(dpOutcome.action).toBe('POSSESSION_MILESTONE_SYNCED');
    expect(recordSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: proposalId,
        milestone_type: 'POSSESSION_TAKEN',
        reference_no: 'DEED-WB-2026-501',
        outcome: 'COMPLETED',
      })
    );

    // Failure in recordMilestone surfaces as handled: false rather than swallowing
    recordSpy.mockResolvedValueOnce({
      isSuccess: false,
      isFailure: true,
      error: 'Milestone definition not found',
    } as any);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failOutcome = await domainEventRegistry.POSSESSION_VERIFIED({
      event_name: 'POSSESSION_VERIFIED',
      data: { proposal_id: proposalId },
    });

    expect(failOutcome.handled).toBe(false);
    expect(failOutcome.action).toBe('POSSESSION_MILESTONE_SYNC_FAILED');
    expect(warnSpy).toHaveBeenCalled();

    // Missing proposal_id returns handled: false instead of silent success
    const missingOutcome = await domainEventRegistry.POSSESSION_VERIFIED({
      event_name: 'POSSESSION_VERIFIED',
      data: {},
    });
    expect(missingOutcome.handled).toBe(false);
    expect(missingOutcome.action).toBe('POSSESSION_MILESTONE_MISSING_PROPOSAL_ID');
  });
});
