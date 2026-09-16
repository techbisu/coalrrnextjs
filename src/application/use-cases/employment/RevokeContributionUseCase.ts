import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result } from '@/core/result/Result';
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository';
import { RevokeContributionSchema } from '@/shared/schemas/nominee-pool.schema';

export class RevokeContributionUseCase implements IUseCase<{ contribution_id: string; reason: string; actor_id?: string }, void> {
  constructor(private readonly poolRepository: INomineePoolRepository) {}

  async execute(request: { contribution_id: string; reason: string; actor_id?: string }): Promise<Result<void>> {
    const parsed = RevokeContributionSchema.safeParse(request);
    if (!parsed.success) {
      return Result.fail(parsed.error.issues[0].message);
    }
    const data = parsed.data;

    await this.poolRepository.revokeContribution(data.contribution_id, data.reason, request.actor_id);
    return Result.ok(undefined);
  }
}
