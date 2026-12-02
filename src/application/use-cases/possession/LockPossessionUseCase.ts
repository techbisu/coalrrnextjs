import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import {
  IPossessionRepository,
  PossessionRecordEntity,
  ProposalSummaryForPossession,
} from '@/modules/possession/interfaces/IPossessionRepository';
import {
  LockPossessionSchema,
  LockPossessionInput,
  PossessionHandoverType,
} from '@/shared/schemas/possession.schema';
import { ACQ_MODE_ID, MODULE_CODES } from '@/core/config/module-codes.config';
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config';
import { EventBus } from '@/core/notifications/EventBus';
import { Audit } from '@/core/audit/services/AuditService';
import { nowEpoch } from '@/shared/utils/epoch';
import { GenerateFormIvCertificateUseCase } from './GenerateFormIvCertificateUseCase';
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager';

const MIN_REFUSAL_JUSTIFICATION_LEN = 20;

export class LockPossessionUseCase
  implements IUseCase<LockPossessionInput, PossessionRecordEntity>
{
  constructor(
    private repo: IPossessionRepository,
    private generateFormIvUseCase?: GenerateFormIvCertificateUseCase,
    private txManager?: ITransactionManager
  ) {}

  private resolveFormIvUseCase(): GenerateFormIvCertificateUseCase {
    return (
      this.generateFormIvUseCase ?? new GenerateFormIvCertificateUseCase(this.repo)
    );
  }

  private async getTxManager(): Promise<ITransactionManager> {
    if (this.txManager) return this.txManager;
    const { PrismaTransactionManager } = await import('@/infrastructure/persistence/PrismaTransactionManager');
    return new PrismaTransactionManager();
  }

  async execute(
    request: LockPossessionInput
  ): Promise<Result<PossessionRecordEntity>> {
    const txManager = await this.getTxManager();

    return txManager.runInTransaction(async (tx: TxClient) => {
      try {
        const parsed = LockPossessionSchema.safeParse(request);
        if (!parsed.success) {
          return Fail(
            `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
          );
        }

        const input = parsed.data;
        const actorId =
          (input.actor_id && input.actor_id.trim()) ||
          input.manager_signature_text.trim() ||
          'system';

        // 1. Fetch possession record
        const record = await this.repo.findById(input.possession_id, tx);
        if (!record) {
          return Fail(`Possession record ${input.possession_id} not found`);
        }

        if (record.status === WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED) {
          return Fail('Possession record is already signed and locked (immutable)');
        }

        // 2. Standing structure check (BR-17 / BR-33)
        const standingStructures = (record.structure_check || []).filter(
          (s) => s.status === 'STANDING'
        );
        if (standingStructures.length > 0) {
          return Fail(
            `Cannot lock physical possession: ${standingStructures.length} structure(s) remain STANDING. Land must be unencumbered.`
          );
        }

        // 3. Resolve proposal & acq_mode_id (fail closed if missing)
        let proposal: ProposalSummaryForPossession | null = null;
        if (typeof this.repo.findProposalById === 'function') {
          proposal = await this.repo.findProposalById(record.proposal_id, tx);
          if (!proposal) {
            return Fail(
              `Acquisition proposal ${record.proposal_id} not found for possession ${record.possession_id}`
            );
          }
        }

        const rawAcqMode =
          proposal?.acq_mode_id ??
          (typeof this.repo.findProposalAcqMode === 'function'
            ? await this.repo.findProposalAcqMode(record.proposal_id, tx)
            : null);

        if (rawAcqMode == null) {
          return Fail(
            `Cannot lock possession: acquisition mode (acq_mode_id) missing for proposal ${record.proposal_id}`
          );
        }

        const acqModeId = Number(rawAcqMode);
        const isCbaOrRfctlarr =
          acqModeId === ACQ_MODE_ID.CBA || acqModeId === ACQ_MODE_ID.RFCTLARR;
        const isDirectPurchase = acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE;

        let handoverType: PossessionHandoverType = 'PHYSICAL';
        let formIvInstanceId: string | null = null;
        let deedReference: string | null =
          (input.deed_reference ?? record.deed_reference ?? proposal?.deed_reg_no ?? '')
            .trim() || null;

        const collectorSigned = Boolean(input.collector_signed || record.collector_signed);
        const collectorSignedName =
          (input.collector_signed_name ?? record.collector_signed_name ?? '').trim() || null;
      const collectorSignedDesignation =
        (
          input.collector_signed_designation ??
          record.collector_signed_designation ??
          ''
        ).trim() || null;
      const collectorSignedDate =
        input.collector_signed_date ?? record.collector_signed_date ?? null;
      const collectorProofFileId =
        (input.collector_proof_file_id ?? record.collector_proof_file_id ?? '').trim() ||
        null;
      const collectorMemoNo =
        (input.collector_memo_no ?? record.collector_memo_no ?? '').trim() || null;

      let sellerAcknowledged = Boolean(
        input.seller_acknowledged || record.seller_acknowledged
      );
      let sellerSignedName =
        (input.seller_signed_name ?? record.seller_signed_name ?? '').trim() || null;
      let sellerSignedDate =
        input.seller_signed_date ?? record.seller_signed_date ?? null;
      let sellerProofFileId =
        (input.seller_proof_file_id ?? record.seller_proof_file_id ?? '').trim() || null;
      let isSellerRefusalDocumented = false;

      // 4. Mode-specific statutory gates & Form-IV orchestration
      if (isDirectPurchase) {
        handoverType = 'SYMBOLIC';
        formIvInstanceId = null;

        if (!deedReference) {
          return Fail(
            'Registered sale deed reference (deed_reference / deed_reg_no) is mandatory for Direct Purchase possession'
          );
        }

        if (sellerAcknowledged) {
          if (!sellerSignedName) {
            return Fail(
              'Seller acknowledgment and seller signed name are mandatory for Direct Purchase physical possession'
            );
          }
        } else {
          const noteText = (input.remarks ?? input.justification ?? '').trim();
          const witnessNote = (input.witness_note ?? '').trim();

          if (!noteText && !witnessNote) {
            return Fail(
              'Seller acknowledgment and seller signed name are mandatory for Direct Purchase physical possession (or provide >= 20 character refusal/unavailability justification and witness/officer note)'
            );
          }
          if (noteText.length < MIN_REFUSAL_JUSTIFICATION_LEN) {
            return Fail(
              `Documented seller refusal/unavailability requires remarks or justification of at least ${MIN_REFUSAL_JUSTIFICATION_LEN} characters (BR-29)`
            );
          }
          if (!witnessNote) {
            return Fail(
              'Documented seller refusal/unavailability requires a witness/officer note (witness_note)'
            );
          }
          isSellerRefusalDocumented = true;
        }
      } else if (isCbaOrRfctlarr) {
        handoverType = 'PHYSICAL';

        // CBA §11 Gazette Notification Gate (M5 Fix 2)
        if (acqModeId === ACQ_MODE_ID.CBA) {
          const s11Notified =
            input.s11_notified === true || proposal?.gazette_s11_ref != null;
          if (!s11Notified) {
            return Fail(
              'ERR_CBA_SECTION_11_NOT_NOTIFIED: CBA Section 11 gazette notification is mandatory before physical possession lock (M5 §11 gate)'
            );
          }
        }

        // RFCTLARR §38 Payment Prerequisite Gate (M5 Fix 1)
        if (acqModeId === ACQ_MODE_ID.RFCTLARR) {
          const paymentRecorded = input.payment_recorded === true;
          if (!paymentRecorded) {
            return Fail(
              'ERR_RFCTLARR_PAYMENT_PREREQUISITE: RFCTLARR §38(1) requires compensation & R&R disbursement to be paid or deposited before physical possession (M8 Pillar 3 inversion)'
            );
          }
        }

        if (!record.geofence_valid) {
          return Fail('Cannot lock record: GPS geofence validation is not valid');
        }

        if (!collectorSigned || !collectorSignedName || !collectorProofFileId) {
          return Fail(
            'Collector signature, name, and proof file are mandatory for CBA/RFCTLARR physical possession'
          );
        }

        if (acqModeId === ACQ_MODE_ID.RFCTLARR && !collectorMemoNo) {
          return Fail(
            'Collector handover order / memo number (collector_memo_no) is mandatory for RFCTLARR physical possession'
          );
        }

        // M5 Fix 14: Absentee Landlord Escrow — require escrow setup before SIGNED_LOCKED
        // for any plot belonging to an absentee landowner (compensation held in tribunal escrow)
        const absenteeEscrowVerified =
          input.absentee_escrow_verified === true ||
          input.escrow_setup_complete === true;
        if (input.absentee_landlord_plots === true && !absenteeEscrowVerified) {
          return Fail(
            'ERR_ABSENTEE_LANDLORD_ESCROW_REQUIRED: Absentee landowner plots require Collector/Treasury Escrow setup before physical possession lock (M4/M5 escrow gate)'
          );
        }

        const formIvRes = await this.resolveFormIvUseCase().execute({
          possessionId: record.possession_id,
          actorId,
          handoverType: 'PHYSICAL',
          acqModeId,
          collectorMemoNo,
          managerSignatureText: input.manager_signature_text,
          collectorName: collectorSignedName,
          surveyorName:
            input.surveyor_name ?? record.surveyor_name ?? record.taken_by,
        });

        if (!formIvRes.isSuccess) {
          const rawErr = formIvRes.error as unknown;
          const errMsg =
            typeof rawErr === 'string'
              ? rawErr
              : (rawErr as { message?: string } | null)?.message ||
                'Form-IV certificate generation failed';
          return Fail(errMsg);
        }

        formIvInstanceId =
          formIvRes.value.instanceId ?? formIvRes.value.documentInstanceId;
        if (!formIvInstanceId) {
          return Fail(
            'Form-IV certificate generation did not produce a valid document instance ID'
          );
        }
      } else {
        // Govt Transfer (3), Govt Lease (4), Forest Diversion (5)
        const hasPhysicalBoundary =
          Boolean(record.geofence_valid) &&
          ((Array.isArray(record.pillars) && record.pillars.length >= 3) ||
            (Array.isArray(record.gps_trace) && record.gps_trace.length >= 3));

        if (hasPhysicalBoundary) {
          handoverType = 'PHYSICAL';
          const formIvRes = await this.resolveFormIvUseCase().execute({
            possessionId: record.possession_id,
            actorId,
            handoverType: 'PHYSICAL',
            acqModeId,
            managerSignatureText: input.manager_signature_text,
            collectorName: collectorSignedName ?? undefined,
            surveyorName:
              input.surveyor_name ?? record.surveyor_name ?? record.taken_by,
          });
          if (!formIvRes.isSuccess) {
            const rawErr = formIvRes.error as unknown;
            const errMsg =
              typeof rawErr === 'string'
                ? rawErr
                : (rawErr as { message?: string } | null)?.message ||
                  'Form-IV certificate generation failed';
            return Fail(errMsg);
          }
          formIvInstanceId =
            formIvRes.value.instanceId ?? formIvRes.value.documentInstanceId;
        } else {
          handoverType = 'SYMBOLIC';
          formIvInstanceId = null;
          const legalRef =
            deedReference ||
            record.gazette_ref ||
            record.notification_ref ||
            proposal?.gazette_s11_ref ||
            proposal?.gazette_s9_ref;
          if (!legalRef) {
            return Fail(
              'Conveyance deed or statutory notification reference is mandatory for inter-departmental symbolic possession'
            );
          }
        }
      }

      const epochTs = nowEpoch();

      // 5. Seal record to SIGNED_LOCKED — PostgreSQL trigger possession.on_possession_locked()
      // exclusively updates acquisition.plot_schedule.poss_status = 'TAKEN' (BR-33).
      const sealPayload: Partial<PossessionRecordEntity> = {
        form_iv_instance_id: formIvInstanceId,
        handover_type: handoverType,
        deed_reference: deedReference,
        collector_memo_no: collectorMemoNo,
        manager_signed: true,
        manager_signed_by: input.manager_signature_text,
        manager_signed_ts: epochTs,
        collector_signed: isDirectPurchase ? false : collectorSigned,
        collector_signed_name: isDirectPurchase ? null : collectorSignedName,
        collector_signed_designation: isDirectPurchase
          ? null
          : collectorSignedDesignation,
        collector_signed_date:
          !isDirectPurchase && collectorSignedDate
            ? collectorSignedDate instanceof Date
              ? collectorSignedDate
              : new Date(collectorSignedDate)
            : null,
        collector_proof_file_id: isDirectPurchase ? null : collectorProofFileId,
        seller_acknowledged: sellerAcknowledged,
        seller_signed_name: sellerSignedName,
        seller_signed_date: sellerSignedDate,
        seller_proof_file_id: sellerProofFileId,
        status: WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED,
        locked_ts: epochTs,
        updt_by: actorId,
      };

      const locked =
        typeof this.repo.lockRecord === 'function'
          ? await this.repo.lockRecord(record.possession_id, sealPayload)
          : await this.repo.updateRecord(record.possession_id, sealPayload);

      const lockedTs = Number(locked.locked_ts ?? epochTs);

      // 6. Publish POSSESSION_VERIFIED domain event to transactional outbox
      await EventBus.publish({
        event_name: 'POSSESSION_VERIFIED',
        module: MODULE_CODES.POSSESSION,
        entity_id: locked.possession_id,
        user_id: actorId,
        data: {
          proposal_id: locked.proposal_id,
          possession_id: locked.possession_id,
          acq_mode_id: acqModeId,
          schedule_ids: (locked.schedule_ids || []).map((id) => id.toString()),
          locked_ts: lockedTs,
          actor: actorId,
          handover_type: locked.handover_type ?? handoverType,
          form_iv_instance_id:
            locked.form_iv_instance_id !== undefined
              ? locked.form_iv_instance_id
              : formIvInstanceId,
          deed_reference: locked.deed_reference ?? deedReference,
          collector_memo_no: locked.collector_memo_no ?? collectorMemoNo,
          seller_refusal_documented: isSellerRefusalDocumented,
        },
      }, tx);

      // 7. Audit log the critical possession lock action
      await Audit.logCustomAction({
        activity: `POSSESSION_LOCKED: Possession sealed as SIGNED_LOCKED for record ${locked.possession_id} (Proposal: ${locked.proposal_id}, Mode: ${acqModeId}, Handover: ${locked.handover_type ?? handoverType}, Form-IV: ${formIvInstanceId ?? 'SKIPPED_SYMBOLIC'}, Deed: ${deedReference ?? 'N/A'}, CollectorMemo: ${collectorMemoNo ?? 'N/A'}) by ${actorId}`,
        userId: actorId,
        metadata: {
          proposal_id: locked.proposal_id,
          possession_id: locked.possession_id,
          acq_mode_id: acqModeId,
          handover_type: locked.handover_type ?? handoverType,
          form_iv_instance_id: formIvInstanceId,
          deed_reference: deedReference,
          collector_memo_no: collectorMemoNo,
          seller_refusal_documented: isSellerRefusalDocumented,
          refusal_remarks: isSellerRefusalDocumented
            ? (input.remarks ?? input.justification ?? '').trim()
            : undefined,
          witness_note: isSellerRefusalDocumented
            ? (input.witness_note ?? '').trim()
            : undefined,
        },
      }).catch((err) => console.warn('[LockPossessionUseCase] Audit error:', err));

      return Ok(locked);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
    });
  }
}
