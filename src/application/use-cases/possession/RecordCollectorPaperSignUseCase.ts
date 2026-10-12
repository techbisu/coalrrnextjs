import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import {
  RecordCollectorPaperSignSchema,
  RecordCollectorPaperSignInput,
} from '@/shared/schemas/possession.schema';
import { Audit } from '@/core/audit/services/AuditService';

export class RecordCollectorPaperSignUseCase
  implements IUseCase<RecordCollectorPaperSignInput, PossessionRecordEntity>
{
  constructor(private repo: IPossessionRepository) {}

  async execute(request: RecordCollectorPaperSignInput): Promise<Result<PossessionRecordEntity>> {
    try {
      const parsed = RecordCollectorPaperSignSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const input = parsed.data;

      const record = await this.repo.findById(input.possession_id);
      if (!record) {
        return Fail(`Possession record ${input.possession_id} not found`);
      }

      if (record.status === 'SIGNED_LOCKED') {
        return Fail('Cannot update record: Possession record is already signed and locked');
      }

      // Validates record is in GEOTAG_VERIFIED or CAPTURED status
      const eligibleStatuses = ['GEOTAG_VERIFIED', 'CAPTURED'];
      if (!eligibleStatuses.includes(record.status)) {
        return Fail(`Possession record must be in GEOTAG_VERIFIED or CAPTURED status to record Collector signature, but is currently '${record.status}'`);
      }

      const collectorName = input.collector_name || input.collector_signed_name || 'District Collector';
      const collectorDesignation = input.collector_designation || input.collector_signed_designation || 'District Collector';
      const signDateRaw = input.collector_memo_date || input.collector_signed_date || new Date().toISOString();
      const signedDate = new Date(signDateRaw);
      const effectiveUser = input.signed_by_user_id || input.recorded_by || 'system_clerk';

      const updated = await this.repo.updateRecord(record.possession_id, {
        collector_signed: true,
        collector_signed_name: collectorName,
        collector_signed_designation: collectorDesignation,
        collector_signed_date: signedDate,
        collector_proof_file_id: input.collector_proof_file_id,
        updt_by: effectiveUser,
      });

      await Audit.logCustomAction({
        activity: `COLLECTOR_SIGN_RECORDED: District Collector paper signature recorded for record ${record.possession_id} by ${collectorName} (${collectorDesignation}), Memo: ${input.collector_memo_no || 'N/A'}, proof: ${input.collector_proof_file_id}`,
        userId: effectiveUser,
      }).catch((err) => console.warn('[RecordCollectorPaperSignUseCase] Audit error:', err));

      return Ok(updated);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
