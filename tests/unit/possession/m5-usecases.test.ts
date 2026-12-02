import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RecordWebFieldInspectionUseCase } from '@/application/use-cases/possession/RecordWebFieldInspectionUseCase';
import { VerifyGeotagUseCase } from '@/application/use-cases/possession/VerifyGeotagUseCase';
import { RecordCollectorPaperSignUseCase } from '@/application/use-cases/possession/RecordCollectorPaperSignUseCase';
import { SupersedePossessionRecordUseCase } from '@/application/use-cases/possession/SupersedePossessionRecordUseCase';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import { Audit } from '@/core/audit/services/AuditService';

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('Module 5 (Possession) — Clean Architecture Use Cases', () => {
  const proposalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

  let mockRepo: IPossessionRepository;

  beforeEach(() => {
    vi.clearAllMocks();

    mockRepo = {
      checkUnlockGate: vi.fn(),
      getStatus: vi.fn(),
      findById: vi.fn(),
      findByProposalId: vi.fn(),
      createRecord: vi.fn(),
      updateRecord: vi.fn(),
      findPlotSchedulesByIds: vi.fn(),
      findProjectBoundaryByProposalId: vi.fn(),
      validateGeofence: vi.fn(),
      findMobileDevice: vi.fn(),
      findRegisteredMobileDevices: vi.fn(),
      appendSyncOutbox: vi.fn(),
      updateSyncOutbox: vi.fn(),
      checkFreezeDiff: vi.fn().mockResolvedValue({ total: 1, matched: 1, flagged: 0, details: [] }),
      findM3FormIiInstance: vi.fn(),
      findM3FormIiiPublication: vi.fn(),
      findProposalAcqMode: vi.fn(),
      hasPattaClaims: vi.fn(),
      createFormIvDocumentInstance: vi.fn(),
      findProposalsForPossession: vi.fn(),
      findProposalsWithMetrics: vi.fn(),
      findPlotsForProposal: vi.fn(),
      findPlotsByProposalId: vi.fn(),
      findPafStructuresForProposal: vi.fn(),
      findPlotsWithAcquisitionDetails: vi.fn(),
      findCbaParentProposals: vi.fn(),
      executeDirectPossession: vi.fn(),
      createCbaPossessionProposal: vi.fn(),
      getCbaChecklist: vi.fn(),
      countCbaChecklistRules: vi.fn().mockResolvedValue(8),
      updateCbaChecklistItem: vi.fn(),
      supersedeRecord: vi.fn(),
    };
  });

  describe('RecordWebFieldInspectionUseCase', () => {
    it('creates a new possession record with CAPTURED status when geofence passes and structures demolished', async () => {
      const useCase = new RecordWebFieldInspectionUseCase(mockRepo);

      vi.mocked(mockRepo.findProjectBoundaryByProposalId).mockResolvedValue('{"type":"Polygon","coordinates":[]}');
      vi.mocked(mockRepo.validateGeofence).mockResolvedValue(true);
      vi.mocked(mockRepo.createRecord).mockImplementation(async (data) => ({
        ...data,
        possession_id: 'POSS-PROP-001',
      } as PossessionRecordEntity));

      const result = await useCase.execute({
        proposal_id: proposalId,
        schedule_ids: [1, 2],
        gps_trace: [
          { lat: 23.71, lon: 86.95, accuracy_m: 4, pillar_name: 'P-1', remarks: 'Peg' },
        ],
        photo_file_ids: ['FILE-01'],
        structure_check: [
          { id: 'STR-01', status: 'DEMOLISHED', structure_type: 'RESIDENTIAL' },
        ],
        officer_user_id: 'surveyor-1',
      });

      expect(result.isSuccess).toBe(true);
      expect(result.value?.status).toBe('CAPTURED');
      expect(result.value?.geofence_valid).toBe(true);
      expect(mockRepo.createRecord).toHaveBeenCalled();
      expect(Audit.logCustomAction).toHaveBeenCalled();
    });

    it('sets status to INCOMPLETE when standing structures remain', async () => {
      const useCase = new RecordWebFieldInspectionUseCase(mockRepo);

      vi.mocked(mockRepo.findProjectBoundaryByProposalId).mockResolvedValue('{"type":"Polygon"}');
      vi.mocked(mockRepo.validateGeofence).mockResolvedValue(true);
      vi.mocked(mockRepo.createRecord).mockImplementation(async (data) => ({
        ...data,
        possession_id: 'POSS-PROP-002',
      } as PossessionRecordEntity));

      const result = await useCase.execute({
        proposal_id: proposalId,
        schedule_ids: [1],
        gps_trace: [{ lat: 23.71, lon: 86.95 }],
        photo_file_ids: [],
        structure_check: [
          { id: 'STR-01', status: 'STANDING', remarks: 'Dwelling not vacated' },
        ],
        incomplete_reason: 'Family requesting 15-day relocation extension',
      });

      expect(result.isSuccess).toBe(true);
      expect(result.value?.status).toBe('INCOMPLETE');
    });

    it('sets status to REJECTED when geofence fails', async () => {
      const useCase = new RecordWebFieldInspectionUseCase(mockRepo);

      vi.mocked(mockRepo.findProjectBoundaryByProposalId).mockResolvedValue('{"type":"Polygon"}');
      vi.mocked(mockRepo.validateGeofence).mockResolvedValue(false);
      vi.mocked(mockRepo.createRecord).mockImplementation(async (data) => ({
        ...data,
        possession_id: 'POSS-PROP-003',
      } as PossessionRecordEntity));

      const result = await useCase.execute({
        proposal_id: proposalId,
        schedule_ids: [1],
        gps_trace: [{ lat: 25.0, lon: 85.0 }],
        photo_file_ids: [],
        structure_check: [],
      });

      expect(result.isSuccess).toBe(true);
      expect(result.value?.status).toBe('REJECTED');
      expect(result.value?.geofence_valid).toBe(false);
    });

    it('blocks modification if possession record is already SIGNED_LOCKED', async () => {
      const useCase = new RecordWebFieldInspectionUseCase(mockRepo);

      vi.mocked(mockRepo.findById).mockResolvedValue({
        possession_id: 'POSS-LOCKED-01',
        proposal_id: proposalId,
        status: 'SIGNED_LOCKED',
      } as PossessionRecordEntity);

      const result = await useCase.execute({
        possession_id: 'POSS-LOCKED-01',
        proposal_id: proposalId,
        schedule_ids: [1],
        gps_trace: [{ lat: 23.7, lon: 86.9 }],
        photo_file_ids: [],
        structure_check: [],
      });

      expect(result.isSuccess).toBe(false);
      expect(result.error).toContain('SIGNED_LOCKED and immutable');
    });
  });

  describe('VerifyGeotagUseCase', () => {
    it('successfully advances CAPTURED record to GEOTAG_VERIFIED', async () => {
      const useCase = new VerifyGeotagUseCase(mockRepo);

      vi.mocked(mockRepo.findById).mockResolvedValue({
        possession_id: 'POSS-001',
        proposal_id: proposalId,
        status: 'CAPTURED',
        geofence_valid: true,
        structure_check: [{ id: 'S1', status: 'DEMOLISHED' }],
        gps_trace: [{ lat: 23.7, lon: 86.9 }],
      } as PossessionRecordEntity);

      vi.mocked(mockRepo.updateRecord).mockImplementation(async (id, data) => ({
        possession_id: id,
        ...data,
      } as PossessionRecordEntity));

      const result = await useCase.execute({
        possession_id: 'POSS-001',
        verified_by: 'surveyor-lead',
        remarks: 'All boundary pegs verified on map',
      });

      expect(result.isSuccess).toBe(true);
      expect(mockRepo.updateRecord).toHaveBeenCalledWith(
        'POSS-001',
        expect.objectContaining({
          status: 'GEOTAG_VERIFIED',
          geofence_valid: true,
        })
      );
      expect(Audit.logCustomAction).toHaveBeenCalled();
    });

    it('blocks verification if standing structures remain without force_override', async () => {
      const useCase = new VerifyGeotagUseCase(mockRepo);

      vi.mocked(mockRepo.findById).mockResolvedValue({
        possession_id: 'POSS-002',
        proposal_id: proposalId,
        status: 'CAPTURED',
        geofence_valid: true,
        structure_check: [{ id: 'S1', status: 'STANDING' }],
      } as PossessionRecordEntity);

      const result = await useCase.execute({
        possession_id: 'POSS-002',
        verified_by: 'surveyor-lead',
      });

      expect(result.isSuccess).toBe(false);
      expect(result.error).toContain('standing structures remain unvacated');
    });

    it('allows verification with standing structures when force_override is true', async () => {
      const useCase = new VerifyGeotagUseCase(mockRepo);

      vi.mocked(mockRepo.findById).mockResolvedValue({
        possession_id: 'POSS-003',
        proposal_id: proposalId,
        status: 'CAPTURED',
        geofence_valid: true,
        structure_check: [{ id: 'S1', status: 'STANDING' }],
      } as PossessionRecordEntity);

      vi.mocked(mockRepo.updateRecord).mockImplementation(async (id, data) => ({
        possession_id: id,
        ...data,
      } as PossessionRecordEntity));

      const result = await useCase.execute({
        possession_id: 'POSS-003',
        verified_by: 'surveyor-lead',
        force_override: true,
        remarks: 'Administrative exception granted by AGM',
      });

      expect(result.isSuccess).toBe(true);
      expect(mockRepo.updateRecord).toHaveBeenCalledWith(
        'POSS-003',
        expect.objectContaining({ status: 'GEOTAG_VERIFIED' })
      );
    });
  });

  describe('RecordCollectorPaperSignUseCase', () => {
    it('successfully records District Collector paper sign details', async () => {
      const useCase = new RecordCollectorPaperSignUseCase(mockRepo);

      vi.mocked(mockRepo.findById).mockResolvedValue({
        possession_id: 'POSS-VERIFIED-01',
        proposal_id: proposalId,
        status: 'GEOTAG_VERIFIED',
        collector_signed: false,
      } as PossessionRecordEntity);

      vi.mocked(mockRepo.updateRecord).mockImplementation(async (id, data) => ({
        possession_id: id,
        ...data,
      } as PossessionRecordEntity));

      const result = await useCase.execute({
        possession_id: 'POSS-VERIFIED-01',
        collector_memo_no: 'DM/LA/2026/894',
        collector_memo_date: '2026-10-15',
        collector_name: 'Dr. A. Banerjee',
        collector_designation: 'District Collector & Magistrate',
        collector_proof_file_id: 'PROOF-STAMP-PDF-001',
        signed_by_user_id: 'area-officer-1',
      });

      expect(result.isSuccess).toBe(true);
      expect(mockRepo.updateRecord).toHaveBeenCalledWith(
        'POSS-VERIFIED-01',
        expect.objectContaining({
          collector_signed: true,
          collector_signed_name: 'Dr. A. Banerjee',
          collector_signed_designation: 'District Collector & Magistrate',
          collector_proof_file_id: 'PROOF-STAMP-PDF-001',
        })
      );
      expect(Audit.logCustomAction).toHaveBeenCalled();
    });

    it('fails if record is not in GEOTAG_VERIFIED or CAPTURED status', async () => {
      const useCase = new RecordCollectorPaperSignUseCase(mockRepo);

      vi.mocked(mockRepo.findById).mockResolvedValue({
        possession_id: 'POSS-DISPATCHED-01',
        proposal_id: proposalId,
        status: 'DISPATCHED',
      } as PossessionRecordEntity);

      const result = await useCase.execute({
        possession_id: 'POSS-DISPATCHED-01',
        collector_proof_file_id: 'FILE-01',
        collector_signed_name: 'Collector',
        collector_signed_designation: 'DM',
        collector_signed_date: '2026-10-15',
      });

      expect(result.isSuccess).toBe(false);
      expect(result.error).toContain('must be in GEOTAG_VERIFIED or CAPTURED status');
    });

    it('fails if record is already SIGNED_LOCKED', async () => {
      const useCase = new RecordCollectorPaperSignUseCase(mockRepo);

      vi.mocked(mockRepo.findById).mockResolvedValue({
        possession_id: 'POSS-LOCKED-01',
        proposal_id: proposalId,
        status: 'SIGNED_LOCKED',
      } as PossessionRecordEntity);

      const result = await useCase.execute({
        possession_id: 'POSS-LOCKED-01',
        collector_proof_file_id: 'FILE-01',
        collector_signed_name: 'Collector',
        collector_signed_designation: 'DM',
        collector_signed_date: '2026-10-15',
      });

      expect(result.isSuccess).toBe(false);
      expect(result.error).toContain('already signed and locked');
    });
  });

  describe('SupersedePossessionRecordUseCase', () => {
    it('creates new amendment record and marks old record with superseded_by in ambient transaction', async () => {
      const mockTxManager = {
        runInTransaction: vi.fn().mockImplementation(async (fn: any) => fn('fake-tx')),
      };

      const useCase = new SupersedePossessionRecordUseCase(mockRepo, mockTxManager as any);

      vi.mocked(mockRepo.findById).mockResolvedValue({
        possession_id: 'POSS-OLD-01',
        proposal_id: proposalId,
        schedule_ids: [BigInt(10), BigInt(20)],
        status: 'SIGNED_LOCKED',
      } as PossessionRecordEntity);

      vi.mocked(mockRepo.createRecord).mockResolvedValue({
        possession_id: 'POSS-NEW-02',
        proposal_id: proposalId,
        status: 'AWAITING_DISPATCH',
      } as PossessionRecordEntity);

      const result = await useCase.execute({
        old_possession_id: 'POSS-OLD-01',
        reason: 'District Administration resurvey revised plot boundary pegs',
        superseded_by_user_id: 'agm-land',
      });

      expect(result.isSuccess).toBe(true);
      expect(mockTxManager.runInTransaction).toHaveBeenCalled();
      expect(mockRepo.createRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          proposal_id: proposalId,
          status: 'AWAITING_DISPATCH',
        }),
        'fake-tx'
      );
      expect(mockRepo.updateRecord).toHaveBeenCalledWith(
        'POSS-OLD-01',
        expect.objectContaining({
          superseded_by: 'POSS-NEW-02',
        }),
        'fake-tx'
      );
      expect(Audit.logCustomAction).toHaveBeenCalled();
    });

    it('fails if prior record is not found', async () => {
      const useCase = new SupersedePossessionRecordUseCase(mockRepo);
      vi.mocked(mockRepo.findById).mockResolvedValue(null);

      const result = await useCase.execute({
        old_possession_id: 'POSS-NONEXISTENT',
        reason: 'Correction needed',
      });

      expect(result.isSuccess).toBe(false);
      expect(result.error).toContain('not found');
    });
  });
});
