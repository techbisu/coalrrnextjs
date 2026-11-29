import { describe, it, expect, vi, beforeEach } from 'vitest';
import PizZip from 'pizzip';
import { GenerateFormIvCertificateUseCase } from '@/application/use-cases/possession/GenerateFormIvCertificateUseCase';
import { FormIVPossessionResolver } from '@/modules/document-engine/application/resolvers/FormIVPossessionResolver';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import { IDocumentTemplateRepository } from '@/modules/document-engine/domain/IDocumentTemplateRepository';
import { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository';
import { UploadFileUseCase } from '@/modules/file-management/application/use-cases/UploadFileUseCase';
import { ACQ_MODE_ID, CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config';
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config';

describe('GenerateFormIvCertificateUseCase & FormIVPossessionResolver', () => {
  let mockRepo: Partial<IPossessionRepository>;
  let mockTemplateRepo: IDocumentTemplateRepository;
  let mockInstanceRepo: IDocumentInstanceRepository;
  let mockUploadFileUseCase: Pick<UploadFileUseCase, 'execute'>;
  let uploadedBuffers: Buffer[];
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
    collector_memo_no: 'DM/LA/2026/402',
    status: 'GEOTAG_VERIFIED',
    taken_by: 'surveyor-ops',
    taken_ts: BigInt(1700000000),
    client_ts: BigInt(1700000000),
    entry_by: 'system',
    entry_ts: BigInt(1700000000),
  };

  beforeEach(() => {
    uploadedBuffers = [];
    resolver = new FormIVPossessionResolver();

    mockRepo = {
      findById: vi.fn().mockResolvedValue({ ...validRecord }),
      findProposalById: vi.fn().mockResolvedValue({
        proposal_id: validRecord.proposal_id,
        proposal_no: 'PROP-RAJMAHAL-01',
        proj_cd: 'RAJMAHAL',
        mine_cd: 'Rajmahal OCP',
        area_cd: 'Eastern Coalfields Area',
        acq_mode_id: ACQ_MODE_ID.CBA,
        deed_reg_no: null,
        gazette_s11_ref: 'SO-1123(E)/CBA/2026',
      }),
      findProposalAcqMode: vi.fn().mockResolvedValue(ACQ_MODE_ID.CBA),
      findPlotSchedulesByIds: vi.fn().mockResolvedValue([
        {
          schedule_id: BigInt(201),
          plot_no: '101/A',
          total_ror_area: 1.45,
          to_be_acquired_area: 1.45,
          mouza_lgd: BigInt(190201),
          annexure_state: 'A',
        },
        {
          schedule_id: BigInt(202),
          plot_no: '102/B',
          total_ror_area: 2.1,
          to_be_acquired_area: 2.1,
          mouza_lgd: BigInt(190201),
          annexure_state: 'C',
        },
      ]),
      updateRecord: vi.fn().mockImplementation(async (id, data) => ({
        ...validRecord,
        ...data,
      })),
    };

    mockTemplateRepo = {
      findByCode: vi.fn().mockResolvedValue({
        id: 'tpl_form_iv_possession',
        template_code: DOCUMENT_TEMPLATES.FORM_IV_POSSESSION,
        template_name: 'Form-IV: Handing cum Taking Physical Possession Certificate',
        description: 'Statutory Form-IV',
        storage_path: 'Form-IV-Template.docx',
        config: { module_code: MODULE_CODES.POSSESSION },
        is_active: true,
        entry_ts: new Date(),
        updt_ts: new Date(),
        entry_by: 'seed',
        updt_by: 'seed',
        fields: [],
      }),
      findAll: vi.fn().mockResolvedValue([]),
      findSignatureRules: vi.fn().mockResolvedValue([]),
    };

    mockInstanceRepo = {
      findById: vi.fn().mockResolvedValue(null),
      findDraft: vi.fn().mockResolvedValue(null),
      findLatestByTemplateAndApplication: vi.fn().mockResolvedValue(null),
      findManyByApplicationId: vi.fn().mockResolvedValue([]),
      findManyByTemplateCode: vi.fn().mockResolvedValue([]),
      findByFileId: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation(async (data) => ({
        ...data,
        document_instance_id:
          data.document_instance_id || '8f14e45f-ceea-467a-9b90-010203040506',
      })),
      update: vi.fn().mockImplementation(async (id, data) => ({
        ...data,
        document_instance_id: id,
      })),
      addAuditLog: vi.fn().mockResolvedValue(undefined),
      claimForGeneration: vi.fn().mockResolvedValue({ claimed: true }),
      rollbackGenerationClaim: vi.fn().mockResolvedValue(undefined),
      claimPdfGeneration: vi.fn().mockResolvedValue({ claimed: true }),
      setPdfStatus: vi.fn().mockResolvedValue(undefined),
      recordReview: vi.fn().mockResolvedValue({ reviews: [] }),
      voidInstance: vi.fn(),
      deleteDraft: vi.fn(),
    } as unknown as IDocumentInstanceRepository;

    mockUploadFileUseCase = {
      execute: vi.fn().mockImplementation(async (req) => {
        uploadedBuffers.push(req.buffer);
        return {
          isSuccess: true,
          isFailure: false,
          value: {
            id: 'file-uuid-form-iv-001',
            originalName: req.originalName,
          } as any,
        };
      }),
    };

    useCase = new GenerateFormIvCertificateUseCase(
      mockRepo as IPossessionRepository,
      resolver,
      mockTemplateRepo,
      mockInstanceRepo,
      mockUploadFileUseCase as unknown as UploadFileUseCase
    );
  });

  describe('FormIVPossessionResolver', () => {
    it('resolves all dynamic fields and table data correctly for Form-IV', async () => {
      const mockContext = {
        skip_db: true,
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
    it('renders real FORM_IV_POSSESSION DOCX, uploads file, persists document_instance, and links possession record for CBA', async () => {
      const result = await useCase.execute({
        possessionId: 'POSS-REC-101',
        actorId: 'manager-42',
        handoverType: 'PHYSICAL',
        managerSignatureText: 'Er. R. K. Singh',
        collectorName: 'Shri A. K. Sharma, IAS',
      });

      expect(result.isSuccess).toBe(true);
      if (result.isSuccess) {
        expect(result.value.skipped).toBe(false);
        expect(result.value.handoverType).toBe('PHYSICAL');
        expect(result.value.fileId).toBe('file-uuid-form-iv-001');
        expect(result.value.documentInstanceId).not.toMatch(/^DOC-FORM-IV-/);
        expect(result.value.instanceId).toBe(result.value.documentInstanceId);
        expect(result.value.templateCode).toBe(DOCUMENT_TEMPLATES.FORM_IV_POSSESSION);
        expect(result.value.certificateUrl).toBe('/api/files/file-uuid-form-iv-001/download');
        expect(result.value.closureErrorMeters).toBeLessThanOrEqual(0.5);
      }

      // Verify genuine DOCX buffer was uploaded with DEC-18 metadata
      expect(uploadedBuffers).toHaveLength(1);
      expect(uploadedBuffers[0].slice(0, 2).toString()).toBe('PK');
      const renderedZip = new PizZip(uploadedBuffers[0]);
      const renderedXml = renderedZip.file('word/document.xml')?.asText() || '';
      expect(renderedXml).toContain('101/A');
      expect(renderedXml).toContain('102/B');
      expect(renderedXml).toContain('3.5500');
      expect(renderedXml).toContain('DM/LA/2026/402');

      expect(mockUploadFileUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          module: MODULE_CODES.POSSESSION,
          entityType: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
          entityId: 'POSS-REC-101',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        })
      );

      expect(mockInstanceRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          template_code: DOCUMENT_TEMPLATES.FORM_IV_POSSESSION,
          application_id: validRecord.proposal_id,
          context_id: 'POSS-REC-101',
          context_type: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
          status: 'SIGNED_AND_LOCKED',
          generated_docx_id: 'file-uuid-form-iv-001',
          generated_docx_path: 'file-uuid-form-iv-001',
          resolver_tables_json: expect.objectContaining({
            PLOT_SCHEDULE_TABLE: expect.arrayContaining([
              expect.objectContaining({ plot_no: '101/A' }),
            ]),
            DEMARCATION_PILLARS_TABLE: expect.arrayContaining([
              expect.objectContaining({ pillar_id: 'P-01' }),
            ]),
          }),
        })
      );

      expect(mockRepo.updateRecord).toHaveBeenCalledWith(
        'POSS-REC-101',
        expect.objectContaining({
          form_iv_instance_id: expect.not.stringMatching(/^DOC-FORM-IV-/),
          handover_type: 'PHYSICAL',
        })
      );
    });

    it('fails closed when FORM_IV_POSSESSION template is missing or inactive (no DOC-FORM-IV stub)', async () => {
      vi.mocked(mockTemplateRepo.findByCode).mockResolvedValue(null);

      const result = await useCase.execute({
        possessionId: 'POSS-REC-101',
        handoverType: 'PHYSICAL',
      });

      expect(result.isFailure).toBe(true);
      if (result.isFailure) {
        expect(result.error.code).toBe('TEMPLATE_MISSING');
        expect(result.error.message).toContain('FORM_IV_POSSESSION template missing or inactive');
      }
      expect(mockRepo.updateRecord).not.toHaveBeenCalled();
      expect(mockUploadFileUseCase.execute).not.toHaveBeenCalled();
    });

    it('fails closed when UploadFileUseCase fails instead of returning fake document ID', async () => {
      vi.mocked(mockUploadFileUseCase.execute).mockResolvedValue({
        isSuccess: false,
        isFailure: true,
        error: 'Storage quota exceeded',
      } as any);

      const result = await useCase.execute({
        possessionId: 'POSS-REC-101',
        handoverType: 'PHYSICAL',
      });

      expect(result.isFailure).toBe(true);
      if (result.isFailure) {
        expect(result.error.code).toBe('FILE_UPLOAD_FAILED');
      }
      expect(mockInstanceRepo.create).not.toHaveBeenCalled();
      expect(mockRepo.updateRecord).not.toHaveBeenCalled();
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

    it('skips Form-IV DOCX generation cleanly for Direct Purchase (Mode 6) SYMBOLIC handover with deed_reference', async () => {
      (mockRepo.findProposalById as any).mockResolvedValue({
        proposal_id: validRecord.proposal_id,
        proposal_no: 'PROP-DP-06',
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        deed_reg_no: 'DEED-WB-2026-019',
      });
      (mockRepo.findById as any).mockResolvedValue({
        ...validRecord,
        handover_type: 'SYMBOLIC',
        ror_schedule_verified: true,
        deed_reference: 'TITLE-DEED-2026/019',
        pillars: [],
        gps_trace: [],
        geofence_valid: false,
      });

      const result = await useCase.execute({
        possessionId: 'POSS-REC-101',
      });

      expect(result.isSuccess).toBe(true);
      if (result.isSuccess) {
        expect(result.value.skipped).toBe(true);
        expect(result.value.handoverType).toBe('SYMBOLIC');
        expect(result.value.instanceId).toBeNull();
        expect(result.value.documentInstanceId).toBeNull();
        expect(result.value.fileId).toBeNull();
        expect(result.value.templateCode).toBeNull();
        expect(result.value.certificateUrl).toBeNull();
        expect(result.value.closureErrorMeters).toBe(0);
      }
      expect(mockUploadFileUseCase.execute).not.toHaveBeenCalled();
      expect(mockInstanceRepo.create).not.toHaveBeenCalled();
    });

    it('fails closed for Direct Purchase (Mode 6) when registered sale deed reference is missing', async () => {
      (mockRepo.findProposalById as any).mockResolvedValue({
        proposal_id: validRecord.proposal_id,
        proposal_no: 'PROP-DP-06',
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        deed_reg_no: null,
      });
      (mockRepo.findById as any).mockResolvedValue({
        ...validRecord,
        handover_type: 'SYMBOLIC',
        deed_reference: null,
        pillars: [],
        gps_trace: [],
        geofence_valid: false,
      });

      const result = await useCase.execute({
        possessionId: 'POSS-REC-101',
      });

      expect(result.isFailure).toBe(true);
      if (result.isFailure) {
        expect(result.error.code).toBe('DEED_REFERENCE_MISSING');
      }
      expect(mockUploadFileUseCase.execute).not.toHaveBeenCalled();
    });
  });
});
