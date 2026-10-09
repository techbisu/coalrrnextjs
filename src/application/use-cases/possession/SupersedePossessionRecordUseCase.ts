import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import {
  SupersedePossessionRecordSchema,
  SupersedePossessionRecordInput,
} from '@/shared/schemas/possession.schema';
import { Audit } from '@/core/audit/services/AuditService';
import type { ITransactionManager, TxClient } from '@/core/database/ITransactionManager';

export class SupersedePossessionRecordUseCase
  implements IUseCase<SupersedePossessionRecordInput, PossessionRecordEntity>
{
  constructor(
    private readonly repo: IPossessionRepository,
    private readonly transactionManager: ITransactionManager = {
      runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),
    }
  ) {}

  async execute(request: SupersedePossessionRecordInput): Promise<Result<PossessionRecordEntity>> {
    try {
      const parsed = SupersedePossessionRecordSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const input = parsed.data;
      const oldId = input.old_possession_id || input.possession_id;
      if (!oldId) {
        return Fail('Prior possession_id or old_possession_id must be provided');
      }

      const effectiveReason = input.reason || input.superseded_reason || 'Correction / Re-survey required';
      const effectiveUser = input.superseded_by_user_id || input.superseded_by_user || 'system_officer';

      const oldRecord = await this.repo.findById(oldId);
      if (!oldRecord) {
        return Fail(`Prior possession record ${oldId} not found`);
      }

      // Execute in an ambient transaction per DEC-17
      const newRecord = await this.transactionManager.runInTransaction(async (tx: TxClient) => {
        const newData: Record<string, any> = (input.new_record_data as Record<string, any>) || {};
        const generatedId = `POSS-${oldRecord.proposal_id.slice(0, 8)}-${Date.now().toString().slice(-6)}`;

        const created = await this.repo.createRecord(
          {
            possession_id: generatedId,
            proposal_id: oldRecord.proposal_id,
            schedule_ids: (newData.schedule_ids as bigint[]) || (input.schedule_ids as bigint[]) || oldRecord.schedule_ids,
            claim_id: (newData.claim_id as string | undefined) ?? oldRecord.claim_id,
            gps_trace: (newData.gps_trace as any) || (input.gps_trace as any) || oldRecord.gps_trace,
            geofence_valid: Boolean(newData.geofence_valid ?? false),
            photo_file_ids: (newData.photo_file_ids as string[] | undefined) || input.photo_file_ids || oldRecord.photo_file_ids,
            structure_check: (newData.structure_check as any) || input.structure_check || oldRecord.structure_check,
            status: 'AWAITING_DISPATCH',
            entry_by: effectiveUser,
          },
          tx
        );

        await this.repo.updateRecord(
          oldRecord.possession_id,
          {
            superseded_by: created.possession_id,
            updt_by: effectiveUser,
          },
          tx
        );

        return created;
      });

      await Audit.logCustomAction({
        activity: `POSSESSION_SUPERSEDED: Prior record ${oldId} superseded by new amendment record ${newRecord.possession_id}. Reason: ${effectiveReason}`,
        userId: effectiveUser,
      }).catch((err) => console.warn('[SupersedePossessionRecordUseCase] Audit error:', err));

      return Ok(newRecord);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
