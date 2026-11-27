import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ExecuteDirectPossessionUseCase } from '@/application/use-cases/possession/ExecuteDirectPossessionUseCase';
import { CreateCbaPossessionProposalUseCase } from '@/application/use-cases/possession/CreateCbaPossessionProposalUseCase';
import { VerifyCbaChecklistItemUseCase } from '@/application/use-cases/possession/VerifyCbaChecklistItemUseCase';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/core/jobs/services/JobDispatcherService', () => ({
  jobDispatcher: {
    dispatch: vi.fn().mockResolvedValue({ jobId: 'mock-job-1' }),
  },
}));

describe('Direct Possession & CBA Possession Use Cases', () => {
  let mockRepo: IPossessionRepository;

  const sampleProposalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const sampleScheduleId = BigInt(101);

  const mockPlots = [
    {
      schedule_id: sampleScheduleId,
      plot_no: 'Plot-402',
      to_be_acquired_area: 2.5,
      acq_status: 'PROPOSED',
      poss_status: 'PENDING',
    },
  ];

  const mockRecord: PossessionRecordEntity = {
    possession_id: 'POSS-DIR-001',
    proposal_id: sampleProposalId,
    schedule_ids: [sampleScheduleId],
    gps_trace: [],
    geofence_valid: true,
    photo_file_ids: [],
    structure_check: [],
    status: 'SIGNED_LOCKED',
    manager_signed: true,
    collector_signed: false,
    taken_by: 'Er. Rajesh Sharma',
    taken_ts: BigInt(1700000000),
    client_ts: BigInt(1700000000),
    entry_by: 'system',
    entry_ts: BigInt(1700000000),
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockRepo = {
      checkUnlockGate: vi.fn(),
      getStatus: vi.fn(),
      findById: vi.fn(),
      findByProposalId: vi.fn(),
      createRecord: vi.fn(),
      updateRecord: vi.fn(),
      findPlotSchedulesByIds: vi.fn().mockResolvedValue(mockPlots),
      findProjectBoundaryByProposalId: vi.fn(),
      validateGeofence: vi.fn(),
      findMobileDevice: vi.fn(),
      findRegisteredMobileDevices: vi.fn().mockResolvedValue([]),
      appendSyncOutbox: vi.fn(),
      updateSyncOutbox: vi.fn(),
      checkFreezeDiff: vi.fn().mockResolvedValue({ total: 1, matched: 1, flagged: 0, details: [] }),
      findM3FormIiInstance: vi.fn(),
      findM3FormIiiPublication: vi.fn(),
      findProposalAcqMode: vi.fn(),
      hasPattaClaims: vi.fn(),
      createFormIvDocumentInstance: vi.fn().mockResolvedValue(undefined),
      findProposalsForPossession: vi.fn(),
      findProposalsWithMetrics: vi.fn(),
      findPlotsForProposal: vi.fn(),
      findPlotsByProposalId: vi.fn(),
      findPafStructuresForProposal: vi.fn(),
      findPlotsWithAcquisitionDetails: vi.fn(),
      findCbaParentProposals: vi.fn(),
      executeDirectPossession: vi.fn().mockResolvedValue(mockRecord),
      createCbaPossessionProposal: vi.fn().mockResolvedValue({
        proposal_id: 'cba-poss-uuid-1',
        proposal_no: 'CBA-POSS-2026-001',
      }),
      getCbaChecklist: vi.fn().mockResolvedValue([]),
      updateCbaChecklistItem: vi.fn().mockResolvedValue([]),
      supersedeRecord: vi.fn(),
    };
  });

  describe('ExecuteDirectPossessionUseCase (DP & RFCTLARR)', () => {
    it('successfully executes direct possession for Direct Purchase (Mode 6)', async () => {
      const useCase = new ExecuteDirectPossessionUseCase(mockRepo);

      const result = await useCase.execute({
        proposal_id: sampleProposalId,
        schedule_ids: [sampleScheduleId],
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        deed_reference: 'DEED-REG-2026-104',
        deed_reg_date: '2026-05-10',
        disbursement_reference: 'M8/PAY/2026/01',
        seller_acknowledged: true,
        seller_signed_name: 'Shri Ramdas Murmu (Raiyat)',
        manager_signature_text: 'Er. Rajesh Sharma (Mine Manager)',
        encroachment_free: true,
        structure_check: [],
      });

      expect(result.isSuccess).toBe(true);
      if (result.isSuccess) {
        expect(result.value.status).toBe('SIGNED_LOCKED');
        expect(mockRepo.executeDirectPossession).toHaveBeenCalledOnce();
      }
    });

    it('blocks Direct Purchase if seller acknowledgment is missing', async () => {
      const useCase = new ExecuteDirectPossessionUseCase(mockRepo);

      const result = await useCase.execute({
        proposal_id: sampleProposalId,
        schedule_ids: [sampleScheduleId],
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        deed_reference: 'DEED-REG-2026-104',
        seller_acknowledged: false, // Missing
        seller_signed_name: '',
        manager_signature_text: 'Mine Manager',
        encroachment_free: true,
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain('Seller handover acknowledgment and seller signatory name are mandatory');
    });

    it('blocks Direct Purchase if deed reference is missing', async () => {
      const useCase = new ExecuteDirectPossessionUseCase(mockRepo);

      const result = await useCase.execute({
        proposal_id: sampleProposalId,
        schedule_ids: [sampleScheduleId],
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        deed_reference: null,
        seller_acknowledged: true,
        seller_signed_name: 'Raiyat Name',
        manager_signature_text: 'Mine Manager',
        encroachment_free: true,
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain('Registered Sale Deed reference is missing');
    });

    it('blocks possession if any PAF structure is STANDING', async () => {
      const useCase = new ExecuteDirectPossessionUseCase(mockRepo);

      const result = await useCase.execute({
        proposal_id: sampleProposalId,
        schedule_ids: [sampleScheduleId],
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        deed_reference: 'DEED-104',
        seller_acknowledged: true,
        seller_signed_name: 'Raiyat Name',
        manager_signature_text: 'Mine Manager',
        encroachment_free: true,
        structure_check: [
          {
            id: 'struct-1',
            structure_type: 'Dwelling',
            status: 'STANDING', // Standing structure blocks!
          },
        ],
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain('structure(s) remain STANDING');
    });

    it('requires action remarks if encroachment is active', async () => {
      const useCase = new ExecuteDirectPossessionUseCase(mockRepo);

      const result = await useCase.execute({
        proposal_id: sampleProposalId,
        schedule_ids: [sampleScheduleId],
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        deed_reference: 'DEED-104',
        seller_acknowledged: true,
        seller_signed_name: 'Raiyat Name',
        manager_signature_text: 'Mine Manager',
        encroachment_free: false,
        encroachment_details: {
          encroacher_name: 'Party A',
          action_taken: '', // Missing action remarks
        },
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain('Active encroachment flagged');
    });
  });

  describe('CreateCbaPossessionProposalUseCase (CBA Mode)', () => {
    it('successfully creates a formal CBA possession proposal with schedule of plots', async () => {
      const useCase = new CreateCbaPossessionProposalUseCase(mockRepo);

      const result = await useCase.execute({
        parent_proposal_id: sampleProposalId,
        proposal_no: 'CBA-POSS-EXP-2026-001',
        purpose_justification: 'Colliery Surface Extraction and Infrastructure',
        schedule_ids: [sampleScheduleId],
        target_possession_date: '2026-06-30',
        officer_name: 'Officer L&RE',
      });

      expect(result.isSuccess).toBe(true);
      if (result.isSuccess) {
        expect(result.value.proposal_no).toBe('CBA-POSS-2026-001');
        expect(mockRepo.createCbaPossessionProposal).toHaveBeenCalledOnce();
      }
    });

    it('rejects proposal creation if scheduled plots are already TAKEN', async () => {
      (mockRepo.findPlotSchedulesByIds as any).mockResolvedValue([
        {
          schedule_id: sampleScheduleId,
          plot_no: 'Plot-402',
          poss_status: 'TAKEN', // Already taken
        },
      ]);

      const useCase = new CreateCbaPossessionProposalUseCase(mockRepo);

      const result = await useCase.execute({
        parent_proposal_id: sampleProposalId,
        proposal_no: 'CBA-POSS-EXP-2026-001',
        purpose_justification: 'Colliery Mining',
        schedule_ids: [sampleScheduleId],
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain('already marked as TAKEN');
    });
  });

  describe('VerifyCbaChecklistItemUseCase (Checklist Verification)', () => {
    it('successfully updates a statutory checklist rule', async () => {
      (mockRepo.updateCbaChecklistItem as any).mockResolvedValue([
        {
          chk_code: 'CBA_SEC_9_GAZETTE',
          status: 'VERIFIED',
          document_reference: 'S.O. 1284(E)',
        },
      ]);

      const useCase = new VerifyCbaChecklistItemUseCase(mockRepo);

      const result = await useCase.execute({
        proposal_id: sampleProposalId,
        chk_code: 'CBA_SEC_9_GAZETTE',
        status: 'VERIFIED',
        document_reference: 'S.O. 1284(E)',
        document_date: '2026-01-15',
        remarks: 'Gazette of India declaration verified',
        verified_by: 'Nodal Officer (CBA)',
      });

      expect(result.isSuccess).toBe(true);
      expect(mockRepo.updateCbaChecklistItem).toHaveBeenCalledOnce();
    });
  });
});
