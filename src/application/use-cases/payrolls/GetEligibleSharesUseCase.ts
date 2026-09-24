import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPayrollsRepository, EligibleShare } from '@/modules/payrolls/interfaces/IPayrollsRepository';

export class GetEligibleSharesUseCase implements IUseCase<string, EligibleShare[]> {
  constructor(private repo: IPayrollsRepository) {}

  async execute(proposalId: string): Promise<Result<EligibleShare[]>> {
    try {
      if (!proposalId) return Fail('proposalId required');
      const shares = await this.repo.findEligibleShares(proposalId);
      return Ok(shares);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
