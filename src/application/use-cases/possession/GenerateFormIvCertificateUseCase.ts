import { randomUUID } from 'crypto';
import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository } from '@/modules/possession/interfaces/IPossessionRepository';
import { BoundaryDemarcationService } from '@/domain/services/possession/BoundaryDemarcationService';
import { FormIVPossessionResolver } from '@/modules/document-engine/application/resolvers/FormIVPossessionResolver';
import { IDocumentTemplateRepository } from '@/modules/document-engine/domain/IDocumentTemplateRepository';
import { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository';
import type { UploadFileUseCase } from '@/modules/file-management/application/use-cases/UploadFileUseCase';
import type { IPdfConversionAdapter } from '@/lib/engines/pdf/IPdfConversionAdapter';
import { DocxGeneratorEngine } from '@/lib/engines/docx/generator';
import {
  ACQ_MODE_ID,
  CHECKABLE_ENTITY_TYPES,
  MODULE_CODES,
} from '@/core/config/module-codes.config';
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config';
import { Audit } from '@/core/audit/services/AuditService';
import { nowEpoch } from '@/shared/utils/epoch';
import {
  PillarCoordinate,
  PossessionHandoverType,
} from '@/shared/schemas/possession.schema';

export interface GenerateFormIvCertificateDTO {
  possessionId: string;
  actorId?: string;
  handoverType?: PossessionHandoverType;
  acqModeId?: number;
  deedReference?: string | null;
  collectorMemoNo?: string | null;
  managerSignatureText?: string;
  collectorName?: string;
  surveyorName?: string;
}

export interface FormIvCertificateResult {
  skipped: boolean;
  handoverType: PossessionHandoverType;
  instanceId: string | null;
  documentInstanceId: string | null;
  fileId: string | null;
  pdfFileId?: string | null;
  templateCode: string | null;
  certificateUrl: string | null;
  closureErrorMeters: number;
}

export interface DomainError {
  code: string;
  message: string;
  details?: unknown;
}

export class GenerateFormIvCertificateUseCase
  implements IUseCase<GenerateFormIvCertificateDTO, FormIvCertificateResult, DomainError>
{
  constructor(
    private readonly possessionRepo: IPossessionRepository,
    private readonly resolver: FormIVPossessionResolver = new FormIVPossessionResolver(),
    private readonly documentTemplateRepo?: IDocumentTemplateRepository,
    private readonly documentInstanceRepo?: IDocumentInstanceRepository,
    private readonly uploadFileUseCase?: UploadFileUseCase,
    private readonly pdfAdapter?: IPdfConversionAdapter
  ) {}

  private async resolveDependencies(): Promise<{
    templateRepo: IDocumentTemplateRepository;
    instanceRepo: IDocumentInstanceRepository;
    uploadFile: UploadFileUseCase;
  }> {
    if (this.documentTemplateRepo && this.documentInstanceRepo && this.uploadFileUseCase) {
      return {
        templateRepo: this.documentTemplateRepo,
        instanceRepo: this.documentInstanceRepo,
        uploadFile: this.uploadFileUseCase,
      };
    }

    const [docDi, fileDi] = await Promise.all([
      this.documentTemplateRepo && this.documentInstanceRepo
        ? Promise.resolve(null)
        : import('@/infrastructure/di/modules/document-engine.di'),
      this.uploadFileUseCase
        ? Promise.resolve(null)
        : import('@/infrastructure/di/modules/file.di'),
    ]);

    return {
      templateRepo: this.documentTemplateRepo ?? docDi!.documentTemplateRepository,
      instanceRepo: this.documentInstanceRepo ?? docDi!.documentInstanceRepository,
      uploadFile: this.uploadFileUseCase ?? fileDi!.uploadFileUseCase,
    };
  }

  async execute(
    request: GenerateFormIvCertificateDTO
  ): Promise<Result<FormIvCertificateResult, DomainError>> {
    try {
      if (!request || !request.possessionId) {
        return Fail({
          code: 'INVALID_INPUT',
          message: 'possessionId is required',
        });
      }

      // 1. Fetch Possession Record
      const record = await this.possessionRepo.findById(request.possessionId);
      if (!record) {
        return Fail({
          code: 'POSSESSION_NOT_FOUND',
          message: `Possession record ${request.possessionId} not found`,
        });
      }

      // 2. Resolve Proposal & Acquisition Mode (fail closed if missing)
      const proposal =
        typeof this.possessionRepo.findProposalById === 'function'
          ? await this.possessionRepo.findProposalById(record.proposal_id)
          : null;

      if (typeof this.possessionRepo.findProposalById === 'function' && !proposal) {
        return Fail({
          code: 'PROPOSAL_NOT_FOUND',
          message: `Acquisition proposal ${record.proposal_id} not found`,
        });
      }

      const rawAcqMode =
        request.acqModeId ??
        proposal?.acq_mode_id ??
        (typeof this.possessionRepo.findProposalAcqMode === 'function'
          ? await this.possessionRepo.findProposalAcqMode(record.proposal_id)
          : null);

      if (rawAcqMode == null) {
        return Fail({
          code: 'ACQ_MODE_MISSING',
          message: `Cannot determine acquisition mode (acq_mode_id) for proposal ${record.proposal_id}`,
        });
      }

      const acqModeId = Number(rawAcqMode);
      const requestedHandoverType =
        request.handoverType ??
        (record.handover_type as PossessionHandoverType | undefined);

      const handoverType: PossessionHandoverType =
        acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE || requestedHandoverType === 'SYMBOLIC'
          ? 'SYMBOLIC'
          : 'PHYSICAL';

      const actorId =
        request.actorId || request.managerSignatureText || record.manager_signed_by || 'system';

      // 3. Direct Purchase (Mode 6) & Symbolic Handover Bypass — skip Form-IV generation
      if (acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE || handoverType === 'SYMBOLIC') {
        const deedRef = String(
          request.deedReference ?? record.deed_reference ?? proposal?.deed_reg_no ?? ''
        ).trim();

        if (acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE) {
          if (!deedRef) {
            return Fail({
              code: 'DEED_REFERENCE_MISSING',
              message:
                'Registered sale deed reference (deed_reference / deed_reg_no) is required for Direct Purchase symbolic handover',
            });
          }
        } else {
          const eligibility = BoundaryDemarcationService.validateHandoverEligibility(
            {
              ...record,
              deed_reference: deedRef || record.deed_reference,
              gazette_ref:
                record.gazette_ref ??
                proposal?.gazette_s11_ref ??
                proposal?.gazette_s9_ref ??
                undefined,
            },
            'SYMBOLIC'
          );

          if (!eligibility.isEligible) {
            const primaryBlocker =
              eligibility.blockers[0] || 'SYMBOLIC_HANDOVER_INELIGIBLE';
            return Fail({
              code: primaryBlocker,
              message: `Symbolic handover validation failed: ${eligibility.blockers.join(', ')}`,
              details: eligibility.blockers,
            });
          }
        }

        await Audit.logCustomAction({
          activity: `FORM_IV_SKIPPED_SYMBOLIC: Symbolic handover validated for possession ${record.possession_id} (Proposal: ${record.proposal_id}, Mode: ${acqModeId}, Deed/Ref: ${deedRef || record.notification_ref || record.gazette_ref || 'N/A'})`,
          userId: actorId,
        }).catch((err) =>
          console.warn('[GenerateFormIvCertificateUseCase] Audit log note:', err)
        );

        return Ok({
          skipped: true,
          handoverType: 'SYMBOLIC',
          instanceId: null,
          documentInstanceId: null,
          fileId: null,
          pdfFileId: null,
          templateCode: null,
          certificateUrl: null,
          closureErrorMeters: 0,
        });
      }

      // 4. Physical Possession (CBA Mode 1 / RFCTLARR Mode 2): Boundary Demarcation & Structure Gates
      const rawPoints =
        record.pillars && record.pillars.length > 0
          ? record.pillars
          : record.gps_trace || [];

      if (!rawPoints || rawPoints.length === 0) {
        return Fail({
          code: 'UNVERIFIED_DEMARCATION',
          message:
            'Cannot generate Form-IV: boundary demarcation coordinates or pillars are missing',
        });
      }

      const pillars: PillarCoordinate[] = rawPoints.map((pt: any, idx: number) => ({
        pillar_id: String(
          pt.pillar_id || pt.pillar_name || `P-${String(idx + 1).padStart(2, '0')}`
        ),
        sequence_no: Number(pt.sequence_no ?? idx + 1),
        latitude: Number(pt.latitude ?? pt.lat ?? 0),
        longitude: Number(pt.longitude ?? pt.lon ?? 0),
        accuracy_meters: Number(pt.accuracy_meters ?? pt.accuracy_m ?? 1.0),
        status: pt.status || 'INSTALLED_INTACT',
        elevation_meters: pt.elevation_meters ?? null,
        photo_file_id: pt.photo_file_id ?? null,
      }));

      const verification = BoundaryDemarcationService.verifyPillarSequence(pillars);
      if (!verification.isValid) {
        const primaryError = verification.errors[0] || 'DEMARCATION_VERIFICATION_FAILED';
        return Fail({
          code: primaryError,
          message: `Boundary demarcation verification failed: ${verification.errors.join(', ')}`,
          details: verification.errors,
        });
      }

      const standingStructures = (record.structure_check || []).filter(
        (s: any) => s.status === 'STANDING'
      );
      if (standingStructures.length > 0) {
        return Fail({
          code: 'STANDING_STRUCTURES_REMAIN',
          message: `Cannot generate Form-IV: ${standingStructures.length} structure(s) remain standing on land`,
        });
      }

      const closureErrorMeters = verification.closureErrorMeters;
      const closurePerimeterMeters = verification.totalPerimeterMeters;

      // 5. Load active FORM_IV_POSSESSION template (fail closed if absent or inactive)
      const { templateRepo, instanceRepo, uploadFile } = await this.resolveDependencies();
      const template = await templateRepo.findByCode(DOCUMENT_TEMPLATES.FORM_IV_POSSESSION);
      if (!template || template.is_active === false) {
        return Fail({
          code: 'TEMPLATE_MISSING',
          message: 'FORM_IV_POSSESSION template missing or inactive',
        });
      }

      // 6. Fetch Plot Schedules and resolve Form-IV merge payload via FormIVPossessionResolver
      const rawPlots =
        Array.isArray(record.schedule_ids) &&
        record.schedule_ids.length > 0 &&
        typeof this.possessionRepo.findPlotSchedulesByIds === 'function'
          ? (await this.possessionRepo.findPlotSchedulesByIds(record.schedule_ids)) || []
          : [];

      const mappedPlots = rawPlots.map((p: any) => ({
        ...p,
        plot_no: p.plot_no ?? p.plot_number ?? String(p.schedule_id ?? ''),
        ror_area_acres: Number(p.ror_area_acres ?? p.total_ror_area ?? p.area_acres ?? 0),
        possession_area_acres: Number(
          p.possession_area_acres ?? p.total_poss_area ?? p.to_be_acquired_area ?? p.total_ror_area ?? 0
        ),
        land_type:
          p.land_type ??
          p.classification ??
          (p.annexure_state ? `Annexure-${p.annexure_state}` : 'Rayati'),
        village_name:
          p.village_name ??
          p.mouza_name ??
          (p.mouza_lgd ? `Mouza LGD ${p.mouza_lgd}` : undefined),
        khatian_no: p.khatian_no ?? undefined,
      }));

      const collectorMemoNo =
        request.collectorMemoNo ?? record.collector_memo_no ?? undefined;
      const collectorDateStr = record.collector_signed_date
        ? new Date(record.collector_signed_date).toLocaleDateString('en-IN')
        : undefined;
      const khatianNos = Array.from(
        new Set(mappedPlots.map((p: any) => p.khatian_no).filter(Boolean))
      ).join(', ');
      const gazetteRef =
        proposal?.gazette_s11_ref ??
        proposal?.gazette_s9_ref ??
        record.gazette_ref ??
        record.notification_ref ??
        undefined;

      const gpsPillarSummary = pillars
        .map(
          (p) =>
            `${p.pillar_id}: (${p.latitude.toFixed(6)}, ${p.longitude.toFixed(6)}, +/-${p.accuracy_meters.toFixed(1)}m, ${p.status})`
        )
        .join('; ');

      const resolved = await this.resolver.resolve(record.possession_id, {
        skip_db: true,
        record,
        proposal_id: record.proposal_id,
        proposal: {
          proposal_code: proposal?.proposal_no ?? (record as any).proposal_code,
          mine_cd: proposal?.mine_cd,
          area_cd: proposal?.area_cd,
          gazette_ref: gazetteRef,
          deed_reg_no: proposal?.deed_reg_no,
        },
        plots: mappedPlots,
        pillars,
        handover_type: handoverType,
        mine_manager_name: request.managerSignatureText ?? record.manager_signed_by,
        collector_name: request.collectorName ?? record.collector_signed_name,
        surveyor_name: request.surveyorName ?? record.surveyor_name ?? record.taken_by,
        khatian_no: khatianNos || undefined,
        gazette_ref: gazetteRef,
        date_of_handover: collectorDateStr,
        form_data: {
          collector_memo_no: collectorMemoNo,
          collector_signed_date: collectorDateStr,
          collector_signed_designation: record.collector_signed_designation,
          closure_error_meters: closureErrorMeters,
          closure_perimeter_meters: closurePerimeterMeters,
          gps_pillar_summary: gpsPillarSummary,
        },
      });

      const mergedFields: Record<string, unknown> = {
        ...resolved.fields,
        CLOSURE_PERIMETER_M: closurePerimeterMeters,
        CLOSURE_ERROR_M: closureErrorMeters,
        COLLECTOR_MEMO_NO: collectorMemoNo ?? '',
        COLLECTOR_SIGNED_DATE: collectorDateStr ?? '',
        COLLECTOR_DESIGNATION: record.collector_signed_designation ?? '',
        SURVEYOR_NAME: request.surveyorName ?? record.surveyor_name ?? record.taken_by ?? '',
        GPS_PILLAR_COUNT: pillars.length,
        GPS_PILLAR_SUMMARY: gpsPillarSummary,
        ACQ_MODE_ID: acqModeId,
        Remarks: [
          resolved.fields.Remarks,
          collectorMemoNo ? `Collector Memo: ${collectorMemoNo}` : null,
          collectorDateStr ? `Collector Date: ${collectorDateStr}` : null,
          `Pillars: ${pillars.length} (Perimeter: ${closurePerimeterMeters}m, Closure: ${closureErrorMeters}m)`,
        ]
          .filter(Boolean)
          .join(' | '),
      };

      // 7. Render real DOCX buffer (fail closed on template/render error)
      const mergedPayload = {
        ...mergedFields,
        ...resolved.tables,
      };
      const docxBuffer = DocxGeneratorEngine.generate(template.storage_path, mergedPayload);
      if (!docxBuffer || docxBuffer.length === 0) {
        return Fail({
          code: 'DOCX_GENERATION_FAILED',
          message: 'Generated Form-IV DOCX buffer is empty',
        });
      }

      // 8. Store DOCX buffer via UploadFileUseCase (DEC-18 date-partitioned storage)
      const docxUploadResult = await uploadFile.execute({
        buffer: docxBuffer,
        originalName: `FORM_IV_${record.possession_id}.docx`,
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        sizeBytes: docxBuffer.length,
        ownerId: actorId,
        module: MODULE_CODES.POSSESSION,
        entityType: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
        entityId: record.possession_id,
        isActive: true,
        skipNotification: true,
      });

      if (docxUploadResult.isFailure || !docxUploadResult.value?.id) {
        return Fail({
          code: 'FILE_UPLOAD_FAILED',
          message: String(
            docxUploadResult.error || 'Failed to store generated Form-IV DOCX artifact'
          ),
        });
      }
      const docxFileId = docxUploadResult.value.id;

      // 9. Optional PDF Conversion when adapter is injected or running outside Vitest
      let pdfFileId: string | null = null;
      const shouldAttemptPdf =
        Boolean(this.pdfAdapter) ||
        (!process.env.VITEST && process.env.NODE_ENV !== 'test');

      if (shouldAttemptPdf) {
        try {
          let adapter = this.pdfAdapter;
          if (!adapter) {
            const { LibreOfficeConversionAdapter } = await import(
              '@/lib/engines/pdf/LibreOfficeConversionAdapter'
            );
            adapter = new LibreOfficeConversionAdapter();
          }
          const rawPdfBuffer = await adapter.convert(docxBuffer);
          const { WatermarkQrBakingService } = await import(
            '@/lib/engines/pdf/WatermarkQrBakingService'
          );
          const bakedPdfBuffer = await WatermarkQrBakingService.bake(rawPdfBuffer, {
            status: 'SIGNED_AND_LOCKED',
            instanceId: record.possession_id,
            applicationId: record.proposal_id,
          });
          const pdfUploadResult = await uploadFile.execute({
            buffer: bakedPdfBuffer,
            originalName: `FORM_IV_${record.possession_id}.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: bakedPdfBuffer.length,
            ownerId: actorId,
            module: MODULE_CODES.POSSESSION,
            entityType: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
            entityId: record.possession_id,
            isActive: true,
            skipNotification: true,
          });
          if (pdfUploadResult.isSuccess && pdfUploadResult.value?.id) {
            pdfFileId = pdfUploadResult.value.id;
          }
        } catch (pdfErr: any) {
          console.warn(
            `[GenerateFormIvCertificateUseCase] Optional PDF conversion skipped for ${record.possession_id}:`,
            pdfErr?.message || pdfErr
          );
        }
      }

      // 10. Create or update public.document_instance via documentInstanceRepo
      const existingInstance =
        typeof instanceRepo.findLatestByTemplateAndApplication === 'function'
          ? await instanceRepo.findLatestByTemplateAndApplication(
              DOCUMENT_TEMPLATES.FORM_IV_POSSESSION,
              record.proposal_id,
              record.possession_id
            )
          : null;

      const instanceData: Record<string, any> = {
        template_code: DOCUMENT_TEMPLATES.FORM_IV_POSSESSION,
        application_id: record.proposal_id,
        context_id: record.possession_id,
        context_type: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
        status: 'SIGNED_AND_LOCKED',
        generated_docx_path: docxFileId,
        generated_docx_id: docxFileId,
        ...(pdfFileId
          ? {
              pdf_file_id: pdfFileId,
              generated_pdf_id: pdfFileId,
              pdf_status: 'READY',
              pdf_generated_ts: nowEpoch(),
            }
          : {}),
        form_data: {
          ...mergedFields,
          handover_type: handoverType,
          closure_error_meters: closureErrorMeters,
          closure_perimeter_meters: closurePerimeterMeters,
          collector_memo_no: collectorMemoNo ?? null,
          acq_mode_id: acqModeId,
        },
        resolver_fields_json: mergedFields as any,
        final_fields_json: mergedFields as any,
        resolver_tables_json: resolved.tables as any,
        updt_by: actorId,
      };

      const savedInstance = existingInstance
        ? await instanceRepo.update(existingInstance.document_instance_id, instanceData)
        : await instanceRepo.create({
            document_instance_id: randomUUID(),
            ...instanceData,
            entry_by: actorId,
          } as any);

      const documentInstanceId = savedInstance?.document_instance_id;
      if (!documentInstanceId) {
        return Fail({
          code: 'DOCUMENT_INSTANCE_FAILED',
          message: 'Failed to persist Form-IV document_instance record',
        });
      }

      // 11. Update possession.record.form_iv_instance_id
      const epochTs = nowEpoch();
      await this.possessionRepo.updateRecord(record.possession_id, {
        form_iv_instance_id: documentInstanceId,
        closure_error_meters: closureErrorMeters,
        handover_type: handoverType,
        updt_by: actorId,
        updt_ts: epochTs,
      });

      const downloadFileId = pdfFileId || docxFileId;
      const certificateUrl = `/api/files/${downloadFileId}/download`;

      // 12. Audit log Form-IV generation
      await Audit.logCustomAction({
        activity: `FORM_IV_GENERATED: Form-IV Certificate ${documentInstanceId} (file: ${docxFileId}${pdfFileId ? `, pdf: ${pdfFileId}` : ''}) generated for possession ${record.possession_id} (Proposal: ${record.proposal_id}) [Handover: ${handoverType}, Closure error: ${closureErrorMeters}m]`,
        userId: actorId,
      }).catch((err) =>
        console.warn('[GenerateFormIvCertificateUseCase] Audit log note:', err)
      );

      return Ok({
        skipped: false,
        handoverType,
        instanceId: documentInstanceId,
        documentInstanceId,
        fileId: docxFileId,
        pdfFileId,
        templateCode: DOCUMENT_TEMPLATES.FORM_IV_POSSESSION,
        certificateUrl,
        closureErrorMeters,
      });
    } catch (error: any) {
      return Fail({
        code: 'DOCX_GENERATION_FAILED',
        message:
          error?.message || 'An unexpected error occurred generating Form-IV certificate',
        details: error,
      });
    }
  }
}
