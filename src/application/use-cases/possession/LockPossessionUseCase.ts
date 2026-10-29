import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import { LockPossessionSchema, LockPossessionInput } from '@/shared/schemas/possession.schema';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';
import { Audit } from '@/core/audit/services/AuditService';
import { nowEpoch } from '@/shared/utils/epoch';

export class LockPossessionUseCase implements IUseCase<LockPossessionInput, PossessionRecordEntity> {
  constructor(private repo: IPossessionRepository) {}

  async execute(request: LockPossessionInput): Promise<Result<PossessionRecordEntity>> {
    try {
      const parsed = LockPossessionSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const input = parsed.data;

      // 1. Fetch record
      const record = await this.repo.findById(input.possession_id);
      if (!record) {
        return Fail(`Possession record ${input.possession_id} not found`);
      }

      if (record.status === 'SIGNED_LOCKED') {
        return Fail('Possession record is already signed and locked (immutable)');
      }

      if (!record.geofence_valid) {
        return Fail('Cannot lock record: GPS geofence validation is not valid');
      }

      // 2. Standing structure check
      const standingStructures = (record.structure_check || []).filter(
        (s) => s.status === 'STANDING'
      );
      if (standingStructures.length > 0) {
        return Fail(
          `Cannot lock physical possession: ${standingStructures.length} structure(s) remain STANDING. Land must be unencumbered.`
        );
      }

      // 3. Mode-aware signature checks
      const acqMode = await this.repo.findProposalAcqMode(record.proposal_id);
      const isCbaOrRfctlarr = acqMode === ACQ_MODE_ID.CBA || acqMode === ACQ_MODE_ID.RFCTLARR;
      const isDirectPurchase = acqMode === ACQ_MODE_ID.DIRECT_PURCHASE;

      if (isCbaOrRfctlarr) {
        if (!input.collector_signed || !input.collector_signed_name || !input.collector_proof_file_id) {
          return Fail(
            'Collector signature, name, and proof file are mandatory for CBA/RFCTLARR physical possession'
          );
        }
      }

      if (isDirectPurchase) {
        if (!input.seller_acknowledged || !input.seller_signed_name) {
          return Fail(
            'Seller acknowledgment and seller signed name are mandatory for Direct Purchase physical possession'
          );
        }
      }

      // 4. Generate Form-IV Document instance via repository
      const formIvInstanceId = `DOC-FORM-IV-${Date.now().toString().slice(-6)}`;
      try {
        await this.repo.createFormIvDocumentInstance({
          id: formIvInstanceId,
          proposal_id: record.proposal_id,
          possession_id: record.possession_id,
          template_code: 'FORM_IV_POSSESSION',
          form_data: {
            possession_id: record.possession_id,
            schedule_ids: record.schedule_ids.map((id) => id.toString()),
            manager_signature: input.manager_signature_text,
            collector_signature: {
              signed: input.collector_signed,
              name: input.collector_signed_name,
              designation: input.collector_signed_designation,
              date: input.collector_signed_date,
              proof_file_id: input.collector_proof_file_id,
            },
            seller_signature: {
              acknowledged: input.seller_acknowledged,
              name: input.seller_signed_name,
              date: input.seller_signed_date,
              proof_file_id: input.seller_proof_file_id,
            },
          },
        });
      } catch (docErr) {
        console.warn('[LockPossessionUseCase] Form-IV generation fallback:', docErr);
      }

      const epochTs = nowEpoch();

      // 5. Update and lock record — database trigger trg_possession_locked updates plot_schedule.poss_status = 'TAKEN'
      const updated = await this.repo.updateRecord(record.possession_id, {
        form_iv_instance_id: formIvInstanceId,
        manager_signed: true,
        manager_signed_by: input.manager_signature_text,
        manager_signed_ts: epochTs,
        collector_signed: Boolean(input.collector_signed),
        collector_signed_name: input.collector_signed_name,
        collector_signed_designation: input.collector_signed_designation,
        collector_signed_date: input.collector_signed_date ? new Date(input.collector_signed_date) : null,
        collector_proof_file_id: input.collector_proof_file_id,
        status: 'SIGNED_LOCKED',
        locked_ts: epochTs,
      });

      // 6. Audit log the critical possession lock action
      await Audit.logCustomAction({
        activity: `POSSESSION_LOCKED: Form-IV executed and possession permanently locked for record ${record.possession_id} (Proposal: ${record.proposal_id}) by ${input.manager_signature_text}`,
        userId: input.manager_signature_text,
      }).catch((err) => console.warn('[LockPossessionUseCase] Audit error:', err));

      return Ok(updated);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
