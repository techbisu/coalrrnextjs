import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository } from '@/modules/possession/interfaces/IPossessionRepository';
import { VerifyCbaChecklistItemSchema, VerifyCbaChecklistItemInput } from '@/shared/schemas/possession.schema';
import { Audit } from '@/core/audit/services/AuditService';

export class VerifyCbaChecklistItemUseCase implements IUseCase<VerifyCbaChecklistItemInput, any> {
  constructor(private repo: IPossessionRepository) {}

  async execute(request: VerifyCbaChecklistItemInput): Promise<Result<any>> {
    try {
      const parsed = VerifyCbaChecklistItemSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const input = parsed.data;

      const updatedChecklist = await this.repo.updateCbaChecklistItem(input);

      // Audit Log the statutory checklist update
      await Audit.logCustomAction({
        activity: `CBA_CHECKLIST_UPDATED: Rule ${input.chk_code} marked as ${input.status} for proposal ${input.proposal_id} by ${input.verified_by || 'OFFICER'}`,
        userId: input.verified_by || 'OFFICER',
      }).catch((err) => console.warn('[VerifyCbaChecklistItemUseCase] Audit error:', err));

      return Ok(updatedChecklist);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
