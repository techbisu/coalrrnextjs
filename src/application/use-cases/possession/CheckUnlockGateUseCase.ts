import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository, UnlockGateStatus } from '@/modules/possession/interfaces/IPossessionRepository';
import { CheckUnlockGateSchema, CheckUnlockGateInput } from '@/shared/schemas/possession.schema';

export class CheckUnlockGateUseCase implements IUseCase<CheckUnlockGateInput, UnlockGateStatus> {
  constructor(private repo: IPossessionRepository) {}

  async execute(request: CheckUnlockGateInput): Promise<Result<UnlockGateStatus>> {
    try {
      const parsed = CheckUnlockGateSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const status = await this.repo.checkUnlockGate(parsed.data.proposal_id);
      return Ok(status);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
