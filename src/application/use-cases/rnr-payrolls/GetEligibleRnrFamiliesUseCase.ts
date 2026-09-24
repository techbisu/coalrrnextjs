import { IUseCase } from '../../../core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '../../../core/result/Result';
import { IRnrPayrollRepository } from '../../../modules/rnr-payrolls/interfaces/IRnrPayrollRepository';

export interface GetEligibleRnrFamiliesDto {
  proposal_id: string;
}

export class GetEligibleRnrFamiliesUseCase implements IUseCase<GetEligibleRnrFamiliesDto, any[]> {
  constructor(private rnrPayrollRepo: IRnrPayrollRepository) {}

  async execute(request: GetEligibleRnrFamiliesDto): Promise<Result<any[]>> {
    if (!request.proposal_id || request.proposal_id.trim() === '') {
      return Fail('validation.required: proposal_id is required');
    }

    try {
      const data = await this.rnrPayrollRepo.findBuilderData(request.proposal_id);
      return Ok(data);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
