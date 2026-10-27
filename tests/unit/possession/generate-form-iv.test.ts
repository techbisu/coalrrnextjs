import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GenerateFormIvCertificateUseCase } from '@/application/use-cases/possession/GenerateFormIvCertificateUseCase';
import { FormIVPossessionResolver } from '@/modules/document-engine/application/resolvers/FormIVPossessionResolver';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';

describe('GenerateFormIvCertificateUseCase & FormIVPossessionResolver', () => {
  let mockRepo: Partial<IPossessionRepository>;
  let resolver: FormIVPossessionResolver;
  let useCase: GenerateFormIvCertificateUseCase;

  const validPillars = [
    {
      pillar_id: 'P-01',
      sequence_no: 1,
      latitude: 23.795,
      longitude: 86.43,
      accuracy_meters: 1.2,
      status: 'INSTALLED_INTACT',
    },
    {
      pillar_id: 'P-02',
      sequence_no: 2,
      latitude: 23.796,
      longitude: 86.43,
      accuracy_meters: 1.5,
      status: 'INSTALLED_INTACT',
    },
    {
      pillar_id: 'P-03',
      sequence_no: 3,
      latitude: 23.796,
      longitude: 86.431,
      accuracy_meters: 1.1,
      status: 'INSTALLED_INTACT',
    },
    {
      pillar_id: 'P-04',
      sequence_no: 4,
      latitude: 23.795,
      longitude: 86.431,
      accuracy_meters: 1.4,
      status: 'INSTALLED_INTACT',
    },
    {
      pillar_id: 'P-01-CLOSURE',
      sequence_no: 5,
      latitude: 23.795001,
      longitude: 86.430001,
      accuracy_meters: 1.2,
      status: 'INSTALLED_INTACT',
    },
  ];

  const validRecord: PossessionRecordEntity = {
    possession_id: 'POSS-REC-101',
    proposal_id: 'b1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
    schedule_ids: [BigInt(201), BigInt(202)],
    gps_trace: validPillars.map((p) => ({
      lat: p.latitude,
      lon: p.longitude,
      accuracy_m: p.accuracy_meters,
      pillar_name: p.pillar_id,
      status: p.status,
    })),
    pillars: validPillars as any,
    geofence_valid: true,
    demarcation_verified: true,
    photo_file_ids: ['photo-1', 'photo-2'],
    structure_check: [
      { id: '1', paf_code: 'PAF-101', structure_type: 'Hut', status: 'DEMOLISHED' },
      { id: '2', paf_code: 'PAF-102', structure_type: 'Well', status: 'VACATED' },
    ],
    manager_signed: true,
    manager_signed_by: 'Er. R. K. Singh, Colliery Agent',
    collector_signed: true,
    collector_signed_name: 'Shri A. K. Sharma, IAS, District Collector',
    status: 'GEOTAG_VERIFIED',
    taken_by: 'surveyor-ops',
    taken_ts: BigInt(1700000000),
    client_ts: BigInt(1700000000),
    entry_by: 'system',
    entry_ts: BigInt(1700000000),
  };

  beforeEach(() => {
    resolver = new FormIVPossessionResolver();
    mockRepo = {
      findById: vi.fn().mockResolvedValue({ ...validRecord }),
      updateRecord: vi.fn().mockImplementation(async (id, data) => ({
        ...validRecord,
        ...data,
      })),
      createFormIvDocumentInstance: vi.fn().mockResolvedValue(undefined),
    };
    useCase = new GenerateFormIvCertificateUseCase(
      mockRepo as IPossessionRepository,
      resolver
    );
  });

  describe('FormIVPossessionResolver', () => {
    it('resolves all dynamic fields and table data correctly for Form-IV', async () => {
      const mockContext = {
        record: validRecord,
        proposal: {
          proposal_code: 'PROP-RAJMAHAL-01',
          mine_cd: 'Rajmahal Open Cast Project',
          area_cd: 'Eastern Coalfields Area',
          gazette_ref: 'SO-1123(E)/CBA/2026',
        },
        plots: [
          {
            plot_no: '101/A',
            ror_area_acres: 1.45,
            possession_area_acres: 1.45,
            land_type: 'Rayati Bahal',
          },
          {
            plot_no: '102/B',
            ror_area_acres: 2.1,
            possession_area_acres: 2.1,
            land_type: 'Rayati Kanali',
          },
        ],
        pillars: validPillars,
        handover_type: 'PHYSICAL',
        mine_manager_name: 'Er. R. K. Singh',
        collector_name: 'Shri A. K. Sharma, IAS',
      };

      const resolved = await resolver.resolve('POSS-REC-101', mockContext);

      expect(resolved.fields.PROPOSAL_CODE).toBe('PROP-RAJMAHAL-01');
      expect(resolved.fields.MINE_NAME).toBe('Rajmahal Open Cast Project');
      expect(resolved.fields.AREA_NAME).toBe('Eastern Coalfields Area');
      expect(resolved.fields.GAZETTE_REF).toBe('SO-1123(E)/CBA/2026');
      expect(resolved.fields.HANDOVER_TYPE).toBe('Physical Possession');
      expect(resolved.fields.MINE_MANAGER_NAME).toBe('Er. R. K. Singh');
      expect(resolved.fields.COLLECTOR_NAME).toBe('Shri A. K. Sharma, IAS');
      expect(Number(resolved.fields.CLOSURE_ERROR_M)).toBeLessThanOrEqual(0.5);

      // Plot Schedule Table checks
      expect(resolved.tables.PLOT_SCHEDULE_TABLE).toHaveLength(2);
      expect(resolved.tables.PLOT_SCHEDULE_TABLE[0]).toMatchObject({
        plot_no: '101/A',
        ror_area_acres: 1.45,
        possession_area_acres: 1.45,
        land_type: 'Rayati Bahal',
      });

      // Demarcation Pillars Table checks
      expect(resolved.tables.DEMARCATION_PILLARS_TABLE).toHaveLength(5);
      expect(resolved.tables.DEMARCATION_PILLARS_TABLE[0]).toHaveProperty('pillar_id', 'P-01');
      expect(resolved.tables.DEMARCATION_PILLARS_TABLE[0]).toHaveProperty('distance_to_next_m');
      expect(Number(resolved.tables.DEMARCATION_PILLARS_TABLE[0].distance_to_next_m)).toBeGreaterThan(0);
    });
  });

  describe('GenerateFormIvCertificateUseCase Execution', () => {
    it('successfully generates Form-IV certificate when boundary demarcation is verified', async () => {
      const result = await useCase.execute({
        possessionId: 'POSS-REC-101',
        handoverType: 'PHYSICAL',
        managerSignatureText: 'Er. R. K. Singh',
        collectorName: 'Shri A. K. Sharma, IAS',
      });

      expect(result.isSuccess).toBe(true);
      if (result.isSuccess) {
        expect(result.value.documentInstanceId).toMatch(/^DOC-FORM-IV-/);
        expect(result.value.certificateUrl).toContain(result.value.documentInstanceId);
        expect(result.value.closureErrorMeters).toBeLessThanOrEqual(0.5);
      }

      expect(mockRepo.updateRecord).toHaveBeenCalledWith(
        'POSS-REC-101',
        expect.objectContaining({
          form_iv_instance_id: expect.stringMatching(/^DOC-FORM-IV-/),
          handover_type: 'PHYSICAL',
        })
      );
    });

    it('blocks Form-IV generation when boundary demarcation is unverified or missing', async () => {
      (mockRepo.findById as any).mockResolvedValue({
        ...validRecord,
        gps_trace: [],
        pillars: [],
        geofence_valid: false,
      });

      const result = await useCase.execute({
        possessionId: 'POSS-REC-101',
        handoverType: 'PHYSICAL',
      });

      expect(result.isFailure).toBe(true);
      if (result.isFailure) {
        expect(result.error.code).toBe('UNVERIFIED_DEMARCATION');
      }
    });

    it('blocks Form-IV generation when perimeter closure exceeds 0.50m threshold', async () => {
      const badClosurePillars = [
        ...validPillars.slice(0, 4),
        {
          pillar_id: 'P-05-BAD',
          sequence_no: 5,
          latitude: 23.79503, // ~3.3m offset from P-01
          longitude: 86.43003,
          accuracy_meters: 1.0,
          status: 'INSTALLED_INTACT',
        },
      ];

      (mockRepo.findById as any).mockResolvedValue({
        ...validRecord,
        pillars: badClosurePillars,
      });

      const result = await useCase.execute({
        possessionId: 'POSS-REC-101',
        handoverType: 'PHYSICAL',
      });

      expect(result.isFailure).toBe(true);
      if (result.isFailure) {
        expect(result.error.code).toBe('BOUNDARY_CLOSURE_EXCEEDED');
      }
    });

    it('blocks Form-IV generation when any standing structures remain', async () => {
      (mockRepo.findById as any).mockResolvedValue({
        ...validRecord,
        structure_check: [
          { id: '1', paf_code: 'PAF-101', structure_type: 'Residential House', status: 'STANDING' },
        ],
      });

      const result = await useCase.execute({
        possessionId: 'POSS-REC-101',
        handoverType: 'PHYSICAL',
      });

      expect(result.isFailure).toBe(true);
      if (result.isFailure) {
        expect(result.error.code).toBe('STANDING_STRUCTURES_REMAIN');
      }
    });

    it('allows symbolic handover generation without physical pillars when RoR and legal deed are present', async () => {
      const symbolicRecord = {
        ...validRecord,
        handover_type: 'SYMBOLIC',
        ror_schedule_verified: true,
        deed_reference: 'TITLE-DEED-2026/019',
        notification_ref: 'CBA-SEC-9-001',
        pillars: [],
        gps_trace: [],
        geofence_valid: false,
      };

      (mockRepo.findById as any).mockResolvedValue(symbolicRecord);

      const result = await useCase.execute({
        possessionId: 'POSS-REC-101',
        handoverType: 'SYMBOLIC',
      });

      expect(result.isSuccess).toBe(true);
      if (result.isSuccess) {
        expect(result.value.closureErrorMeters).toBe(0);
        expect(result.value.documentInstanceId).toBeDefined();
      }
    });
  });
});
