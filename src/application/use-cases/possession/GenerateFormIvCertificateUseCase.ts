import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository } from '@/modules/possession/interfaces/IPossessionRepository';
import { BoundaryDemarcationService } from '@/domain/services/possession/BoundaryDemarcationService';
import { FormIVPossessionResolver } from '@/modules/document-engine/application/resolvers/FormIVPossessionResolver';
import { DocxGeneratorEngine } from '@/lib/engines';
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
  managerSignatureText?: string;
  collectorName?: string;
  surveyorName?: string;
}

export interface FormIvCertificateResult {
  certificateUrl: string;
  documentInstanceId: string;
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
    private readonly resolver: FormIVPossessionResolver = new FormIVPossessionResolver()
  ) {}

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

      // 2. Determine Handover Type
      const handoverType: PossessionHandoverType =
        request.handoverType ||
        (record.handover_type as PossessionHandoverType) ||
        'PHYSICAL';

      let closureErrorMeters = 0;

      // 3. Boundary Demarcation & Statutory Verification Gates
      if (handoverType === 'PHYSICAL') {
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

        const pillars: PillarCoordinate[] = rawPoints.map(
          (pt: any, idx: number) => ({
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
          })
        );

        // Verify Pillar Sequence (minimum 3 non-collinear, accuracy <= 3.0m, closure <= 0.50m, pillar status)
        const verification = BoundaryDemarcationService.verifyPillarSequence(pillars);

        if (!verification.isValid) {
          const primaryError = verification.errors[0] || 'DEMARCATION_VERIFICATION_FAILED';
          return Fail({
            code: primaryError,
            message: `Boundary demarcation verification failed: ${verification.errors.join(', ')}`,
            details: verification.errors,
          });
        }

        // Standing structures gate
        const standingStructures = (record.structure_check || []).filter(
          (s: any) => s.status === 'STANDING'
        );
        if (standingStructures.length > 0) {
          return Fail({
            code: 'STANDING_STRUCTURES_REMAIN',
            message: `Cannot generate Form-IV: ${standingStructures.length} structure(s) remain standing on land`,
          });
        }

        closureErrorMeters = verification.closureErrorMeters;
      } else if (handoverType === 'SYMBOLIC') {
        const eligibility = BoundaryDemarcationService.validateHandoverEligibility(
          record,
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

        closureErrorMeters = 0;
      }

      // 4. Resolve Form-IV Dynamic Content
      const resolved = await this.resolver.resolve(record.possession_id, {
        record,
        proposal_id: record.proposal_id,
        proposal: (record as any).proposal || { proposal_code: (record as any).proposal_code },
        handover_type: handoverType,
        mine_manager_name: request.managerSignatureText,
        collector_name: request.collectorName,
        surveyor_name: request.surveyorName,
      });

      // 5. Generate Form-IV Document Instance
      const documentInstanceId = `DOC-FORM-IV-${Date.now().toString().slice(-8)}`;
      const certificateUrl = `/api/documents/download/${documentInstanceId}`;

      try {
        const mergedPayload = {
          ...resolved.fields,
          ...resolved.tables,
        };
        DocxGeneratorEngine.generate('Form-IV-Template.docx', mergedPayload);
      } catch (genErr) {
        console.warn(
          '[GenerateFormIvCertificateUseCase] Docx generation note:',
          genErr
        );
      }

      // 6. Record document instance in repository
      try {
        await this.possessionRepo.createFormIvDocumentInstance({
          id: documentInstanceId,
          proposal_id: record.proposal_id,
          possession_id: record.possession_id,
          template_code: 'FORM_IV_POSSESSION',
          form_data: {
            ...resolved.fields,
            handover_type: handoverType,
            closure_error_meters: closureErrorMeters,
            document_instance_id: documentInstanceId,
          },
        });
      } catch (docErr) {
        console.warn(
          '[GenerateFormIvCertificateUseCase] Form-IV doc instance creation note:',
          docErr
        );
      }

      // 7. Update Possession Record with Form-IV Instance
      const epochTs = nowEpoch();
      await this.possessionRepo.updateRecord(record.possession_id, {
        form_iv_instance_id: documentInstanceId,
        closure_error_meters: closureErrorMeters,
        handover_type: handoverType,
        updt_ts: epochTs,
      });

      // 8. Audit log Form-IV generation
      await Audit.logCustomAction({
        activity: `FORM_IV_GENERATED: Form-IV Certificate ${documentInstanceId} generated for possession ${record.possession_id} (Proposal: ${record.proposal_id}) [Handover: ${handoverType}, Closure error: ${closureErrorMeters}m]`,
        userId: request.actorId || request.managerSignatureText || 'system',
      }).catch((err) =>
        console.warn('[GenerateFormIvCertificateUseCase] Audit log note:', err)
      );

      return Ok({
        certificateUrl,
        documentInstanceId,
        closureErrorMeters,
      });
    } catch (error: any) {
      return Fail({
        code: 'INTERNAL_ERROR',
        message: error?.message || 'An unexpected error occurred generating Form-IV certificate',
        details: error,
      });
    }
  }
}
