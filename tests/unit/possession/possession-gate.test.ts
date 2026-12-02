import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CheckUnlockGateUseCase } from '@/application/use-cases/possession/CheckUnlockGateUseCase';
import { DispatchPossessionUseCase } from '@/application/use-cases/possession/DispatchPossessionUseCase';
import { IPossessionRepository, UnlockGateStatus, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import { IEncroachmentRepository } from '@/modules/possession/interfaces/IEncroachmentRepository';
import { ChecklistVerificationService } from '@/core/checklist/services/ChecklistVerificationService';
import { evaluateFreezeDiff } from '@/infrastructure/persistence/repositories/PrismaPossessionRepository';

describe('CheckUnlockGateUseCase', () => {
  let mockRepo: Partial<IPossessionRepository>;
  let useCase: CheckUnlockGateUseCase;

  beforeEach(() => {
    mockRepo = {
      checkUnlockGate: vi.fn(),
    };
    useCase = new CheckUnlockGateUseCase(mockRepo as IPossessionRepository);
  });

  it('blocks dispatch when active grievances are pending', async () => {
    const mockStatus: UnlockGateStatus = {
      can_dispatch: false,
      acq_mode_id: 1,
      mode_name: 'CBA (A&D) Act',
      award_published: true,
      window_cleared: true,
      active_grievance_count: 2,
      deed_executed: false,
      payment_recorded: false,
      s11_notified: true,
      active_encroachment_count: 0,
      freeze_baseline_captured: true,
      form_ii_verified: true,
      rr_payment_cleared: true,
      blockers: ['ACTIVE_GRIEVANCE_PENDING'],
    };

    (mockRepo.checkUnlockGate as any).mockResolvedValue(mockStatus);

    const result = await useCase.execute({
      proposal_id: '123e4567-e89b-12d3-a456-426614174000',
    });

    expect(result.isSuccess).toBe(true);
    if (result.isSuccess) {
      expect(result.value.can_dispatch).toBe(false);
      expect(result.value.active_grievance_count).toBe(2);
      expect(result.value.blockers).toContain('ACTIVE_GRIEVANCE_PENDING');
    }
  });

  it('allows dispatch when award is published, window cleared, and 0 grievances', async () => {
    const mockStatus: UnlockGateStatus = {
      can_dispatch: true,
      acq_mode_id: 2,
      mode_name: 'RFCTLARR Act',
      award_published: true,
      window_cleared: true,
      active_grievance_count: 0,
      deed_executed: false,
      payment_recorded: true,
      s11_notified: false,
      active_encroachment_count: 0,
      freeze_baseline_captured: true,
      form_ii_verified: true,
      rr_payment_cleared: true,
      blockers: [],
    };

    (mockRepo.checkUnlockGate as any).mockResolvedValue(mockStatus);

    const result = await useCase.execute({
      proposal_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    });

    expect(result.isSuccess).toBe(true);
    if (result.isSuccess) {
      expect(result.value.can_dispatch).toBe(true);
      expect(result.value.blockers).toHaveLength(0);
    }
  });

  it('rejects invalid uuid', async () => {
    const result = await useCase.execute({
      proposal_id: 'invalid-uuid',
    });

    expect(result.isFailure).toBe(true);
  });

  it('blocks Direct Purchase (mode 6) dispatch when M8 payment is not recorded', async () => {
    const mockStatus: UnlockGateStatus = {
      can_dispatch: false,
      acq_mode_id: 6,
      mode_name: 'Direct Purchase',
      award_published: false,
      window_cleared: false,
      active_grievance_count: 0,
      deed_executed: true,
      payment_recorded: false,
      s11_notified: false,
      active_encroachment_count: 0,
      freeze_baseline_captured: false,
      form_ii_verified: false,
      rr_payment_cleared: true,
      blockers: ['DISBURSEMENT_NOT_RECORDED'],
    };

    (mockRepo.checkUnlockGate as any).mockResolvedValue(mockStatus);

    const result = await useCase.execute({
      proposal_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    });

    expect(result.isSuccess).toBe(true);
    if (result.isSuccess) {
      expect(result.value.can_dispatch).toBe(false);
      expect(result.value.blockers).toContain('DISBURSEMENT_NOT_RECORDED');
    }
  });

  it('blocks Forest Diversion (mode 5) dispatch when Stage-II clearance is pending', async () => {
    const mockStatus: UnlockGateStatus = {
      can_dispatch: false,
      acq_mode_id: 5,
      mode_name: 'Forest Diversion',
      award_published: false,
      window_cleared: false,
      active_grievance_count: 0,
      deed_executed: true,
      payment_recorded: false,
      s11_notified: false,
      active_encroachment_count: 0,
      freeze_baseline_captured: false,
      form_ii_verified: false,
      rr_payment_cleared: true,
      blockers: ['STAGE_II_FOREST_CLEARANCE_PENDING'],
    };

    (mockRepo.checkUnlockGate as any).mockResolvedValue(mockStatus);

    const result = await useCase.execute({
      proposal_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    });

    expect(result.isSuccess).toBe(true);
    if (result.isSuccess) {
      expect(result.value.can_dispatch).toBe(false);
      expect(result.value.blockers).toContain('STAGE_II_FOREST_CLEARANCE_PENDING');
    }
  });
});

describe('DispatchPossessionUseCase — Form-II & Form-III Prerequisite Verification', () => {
  let mockRepo: Partial<IPossessionRepository>;
  let mockChecklistService: Partial<ChecklistVerificationService>;
  let mockEncroachmentRepo: Partial<IEncroachmentRepository>;
  let useCase: DispatchPossessionUseCase;

  const validProposalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

  beforeEach(() => {
    mockRepo = {
      checkUnlockGate: vi.fn(),
      findM3FormIiInstance: vi.fn(),
      findM3FormIiiPublication: vi.fn(),
      findPlotSchedulesByIds: vi.fn(),
      findByProposalId: vi.fn().mockResolvedValue([]),
      createRecord: vi.fn(),
      updateRecord: vi.fn(),
      countCbaChecklistRules: vi.fn().mockResolvedValue(8),
    };
    mockChecklistService = {
      verifyMandatoryItems: vi.fn().mockResolvedValue({
        isSatisfied: true,
        unsatisfiedCount: 0,
        missingItems: [],
      }),
    };
    mockEncroachmentRepo = {
      findActiveByPlotIds: vi.fn().mockResolvedValue([]),
    };
    useCase = new DispatchPossessionUseCase(
      mockRepo as IPossessionRepository,
      mockChecklistService as ChecklistVerificationService,
      mockEncroachmentRepo as IEncroachmentRepository
    );
  });

  it('blocks dispatch when unlock gate evaluates can_dispatch = false', async () => {
    (mockRepo.checkUnlockGate as any).mockResolvedValue({
      can_dispatch: false,
      blockers: ['M4_AWARD_PENDING'],
    });

    const result = await useCase.execute({
      proposal_id: validProposalId,
      schedule_ids: [1, 2],
      dispatched_to: 'R. Sharma',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('Cannot dispatch possession field team. Blockers: M4_AWARD_PENDING');
  });

  it('fails closed with POSSESSION_CHECKLIST_NOT_CONFIGURED when the 8 CBA checklist rules are not deployed', async () => {
    (mockRepo.checkUnlockGate as any).mockResolvedValue({
      can_dispatch: true,
      acq_mode_id: 1,
      blockers: [],
    });
    (mockRepo.countCbaChecklistRules as any).mockResolvedValue(3);
    (mockRepo.findM3FormIiInstance as any).mockResolvedValue({
      id: 'DOC-FORM-II-M3-SIGNED',
      status: 'SIGNED',
    });
    (mockRepo.findPlotSchedulesByIds as any).mockResolvedValue([
      { schedule_id: 1, plot_no: '101', mouza: 'Salanpur' },
    ]);

    const result = await useCase.execute({
      proposal_id: validProposalId,
      schedule_ids: [1],
      dispatched_to: 'R. Sharma',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('POSSESSION_CHECKLIST_NOT_CONFIGURED');
  });

  it('blocks dispatch when Form-II has NOT been issued and signed by M3 Title Scrutiny', async () => {
    (mockRepo.checkUnlockGate as any).mockResolvedValue({
      can_dispatch: true,
      blockers: [],
    });
    // Form-II missing
    (mockRepo.findM3FormIiInstance as any).mockResolvedValue(null);

    const result = await useCase.execute({
      proposal_id: validProposalId,
      schedule_ids: [1, 2],
      dispatched_to: 'R. Sharma',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('Form-II (Land Use Certificate) has not been issued and signed by M3');
  });

  it('blocks dispatch when Form-II is in DRAFT status', async () => {
    (mockRepo.checkUnlockGate as any).mockResolvedValue({
      can_dispatch: true,
      blockers: [],
    });
    (mockRepo.findM3FormIiInstance as any).mockResolvedValue({
      id: 'DOC-FORM-II-DRAFT',
      status: 'DRAFT',
    });

    const result = await useCase.execute({
      proposal_id: validProposalId,
      schedule_ids: [1, 2],
      dispatched_to: 'R. Sharma',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('Form-II (Land Use Certificate) has not been issued and signed by M3');
  });

  it('successfully dispatches when unlock gate passes and M3 Form-II is verified & signed', async () => {
    (mockRepo.checkUnlockGate as any).mockResolvedValue({
      can_dispatch: true,
      blockers: [],
    });
    (mockRepo.findM3FormIiInstance as any).mockResolvedValue({
      id: 'DOC-FORM-II-M3-SIGNED',
      status: 'SIGNED',
    });
    (mockRepo.findM3FormIiiPublication as any).mockResolvedValue({
      id: 'PUB-FORM-III-101',
      is_window_clear: true,
    });
    (mockRepo.findPlotSchedulesByIds as any).mockResolvedValue([
      { schedule_id: 1, plot_no: '101', mouza: 'Salanpur' },
    ]);
    (mockRepo.createRecord as any).mockImplementation(async (data: Partial<PossessionRecordEntity>) => ({
      ...data,
      possession_id: data.possession_id || 'POSS-TEST-001',
      status: 'DISPATCHED',
    }));

    const result = await useCase.execute({
      proposal_id: validProposalId,
      schedule_ids: [1],
      dispatched_to: 'R. Sharma',
    });

    expect(result.isSuccess).toBe(true);
    if (result.isSuccess) {
      expect(result.value.status).toBe('DISPATCHED');
      expect(result.value.form_ii_instance_id).toBe('DOC-FORM-II-M3-SIGNED');
      expect(result.value.form_iii_publication_id).toBe('PUB-FORM-III-101');
    }
  });

  it('skips Form-II check for Govt Transfer (mode 3) without patta claims', async () => {
    (mockRepo.checkUnlockGate as any).mockResolvedValue({
      can_dispatch: true,
      acq_mode_id: 3,
      blockers: [],
    });
    mockRepo.hasPattaClaims = vi.fn().mockResolvedValue(false);
    (mockRepo.findPlotSchedulesByIds as any).mockResolvedValue([
      { schedule_id: 1, plot_no: '101', mouza: 'Salanpur' },
    ]);
    (mockRepo.createRecord as any).mockImplementation(async (data: Partial<PossessionRecordEntity>) => ({
      ...data,
      possession_id: 'POSS-GOVT-001',
      status: 'DISPATCHED',
    }));

    const result = await useCase.execute({
      proposal_id: validProposalId,
      schedule_ids: [1],
      dispatched_to: 'R. Sharma',
    });

    expect(result.isSuccess).toBe(true);
    expect(mockRepo.findM3FormIiInstance).not.toHaveBeenCalled();
  });

  it('enforces Form-II check for Govt Transfer (mode 3) when proposal has patta claims', async () => {
    (mockRepo.checkUnlockGate as any).mockResolvedValue({
      can_dispatch: true,
      acq_mode_id: 3,
      blockers: [],
    });
    mockRepo.hasPattaClaims = vi.fn().mockResolvedValue(true);
    (mockRepo.findM3FormIiInstance as any).mockResolvedValue(null);

    const result = await useCase.execute({
      proposal_id: validProposalId,
      schedule_ids: [1],
      dispatched_to: 'R. Sharma',
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('Form-II (Land Use Certificate) has not been issued and signed by M3');
  });

  it('blocks Forest mode 5 dispatch without Stage-II EDX approval, and succeeds when Stage-II EDX approval exists', async () => {
    // 1. Blocked when Stage-II EDX clearance is pending
    (mockRepo.checkUnlockGate as any).mockResolvedValue({
      can_dispatch: false,
      acq_mode_id: 5,
      mode_name: 'Forest Diversion',
      deed_executed: true,
      blockers: ['STAGE_II_FOREST_CLEARANCE_PENDING'],
    });

    const blockedResult = await useCase.execute({
      proposal_id: validProposalId,
      schedule_ids: [1],
      dispatched_to: 'R. Sharma',
    });

    expect(blockedResult.isFailure).toBe(true);
    expect(blockedResult.error).toContain('STAGE_II_FOREST_CLEARANCE_PENDING');

    // 2. Succeeds when Stage-II EDX approval exists
    (mockRepo.checkUnlockGate as any).mockResolvedValue({
      can_dispatch: true,
      acq_mode_id: 5,
      mode_name: 'Forest Diversion',
      deed_executed: true,
      blockers: [],
    });
    (mockRepo.findPlotSchedulesByIds as any).mockResolvedValue([
      { schedule_id: 1, plot_no: '101', mouza: 'Salanpur' },
    ]);
    (mockRepo.createRecord as any).mockImplementation(async (data: Partial<PossessionRecordEntity>) => ({
      ...data,
      possession_id: 'POSS-FOREST-001',
      status: 'DISPATCHED',
    }));

    const successResult = await useCase.execute({
      proposal_id: validProposalId,
      schedule_ids: [1],
      dispatched_to: 'R. Sharma',
    });

    expect(successResult.isSuccess).toBe(true);
    if (successResult.isSuccess) {
      expect(successResult.value.status).toBe('DISPATCHED');
    }
  });

  it('blocks Direct Purchase mode 6 dispatch without disbursement recorded, and succeeds when disbursement is recorded', async () => {
    // 1. Blocked when disbursement is not recorded
    (mockRepo.checkUnlockGate as any).mockResolvedValue({
      can_dispatch: false,
      acq_mode_id: 6,
      mode_name: 'Direct Purchase',
      deed_executed: true,
      payment_recorded: false,
      blockers: ['DISBURSEMENT_NOT_RECORDED'],
    });

    const blockedResult = await useCase.execute({
      proposal_id: validProposalId,
      schedule_ids: [1],
      dispatched_to: 'R. Sharma',
    });

    expect(blockedResult.isFailure).toBe(true);
    expect(blockedResult.error).toContain('DISBURSEMENT_NOT_RECORDED');

    // 2. Succeeds when disbursement is recorded
    (mockRepo.checkUnlockGate as any).mockResolvedValue({
      can_dispatch: true,
      acq_mode_id: 6,
      mode_name: 'Direct Purchase',
      deed_executed: true,
      payment_recorded: true,
      blockers: [],
    });
    (mockRepo.findPlotSchedulesByIds as any).mockResolvedValue([
      { schedule_id: 1, plot_no: '101', mouza: 'Salanpur' },
    ]);
    (mockRepo.createRecord as any).mockImplementation(async (data: Partial<PossessionRecordEntity>) => ({
      ...data,
      possession_id: 'POSS-DP-001',
      status: 'DISPATCHED',
    }));

    const successResult = await useCase.execute({
      proposal_id: validProposalId,
      schedule_ids: [1],
      dispatched_to: 'R. Sharma',
    });

    expect(successResult.isSuccess).toBe(true);
    if (successResult.isSuccess) {
      expect(successResult.value.status).toBe('DISPATCHED');
    }
  });
});

describe('Satellite Freeze Diff Verification', () => {
  it('flags structure when entry_ts / built_ts is after satellite freeze captured_ts', async () => {
    const capturedTs = 1700000000;
    const freezeId = 'freeze-uuid-001';

    // 1. Structure with built_ts > captured_ts is FLAGGED
    const structuresWithBuiltTs = [
      { id: 'STR-01', built_ts: 1710000000 },
      { id: 'STR-02', built_ts: 1690000000 },
    ];
    const resultBuilt = evaluateFreezeDiff(capturedTs, structuresWithBuiltTs, freezeId);
    expect(resultBuilt.total).toBe(2);
    expect(resultBuilt.flagged).toBe(1);
    expect(resultBuilt.matched).toBe(1);

    const flaggedBuilt = resultBuilt.details.find((d: any) => d.structure_ref === 'STR-01');
    expect(flaggedBuilt?.status).toBe('FLAGGED');
    expect(flaggedBuilt?.reason).toBe('Structure detected post-notification satellite freeze');

    const matchedBuilt = resultBuilt.details.find((d: any) => d.structure_ref === 'STR-02');
    expect(matchedBuilt?.status).toBe('MATCH');

    // 2. Structure with entry_ts > captured_ts (paf.asset schema) is FLAGGED
    const structuresWithEntryTs = [
      { asset_id: 'AST/PAF001/01', entry_ts: 1715000000 },
      { asset_id: 'AST/PAF001/02', entry_ts: 1695000000 },
    ];
    const resultEntry = evaluateFreezeDiff(capturedTs, structuresWithEntryTs, freezeId);
    expect(resultEntry.total).toBe(2);
    expect(resultEntry.flagged).toBe(1);
    expect(resultEntry.matched).toBe(1);

    const flaggedEntry = resultEntry.details.find((d: any) => d.structure_ref === 'AST/PAF001/01');
    expect(flaggedEntry?.status).toBe('FLAGGED');
    expect(flaggedEntry?.reason).toBe('Structure detected post-notification satellite freeze');

    // 3. Fallback when neither built_ts nor entry_ts is after captured_ts
    const compliantStructures = [
      { id: 'STR-03', entry_ts: 1690000000 },
    ];
    const resultCompliant = evaluateFreezeDiff(capturedTs, compliantStructures, freezeId);
    expect(resultCompliant.flagged).toBe(0);
    expect(resultCompliant.matched).toBe(1);
    expect(resultCompliant.details[0].status).toBe('MATCH');
  });
});
