import { IUseCase } from '../../../core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '../../../core/result/Result';
import { IRnrPayrollRepository, RnrPayrollData } from '../../../modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import { CreateRnrPayrollSchema, CreateRnrPayrollInput } from '@/shared/schemas/rnr-payroll.schema';

export type CreateRnrPayrollDto = CreateRnrPayrollInput;

export class CreateRnrPayrollUseCase implements IUseCase<CreateRnrPayrollDto, RnrPayrollData> {
  constructor(private rnrPayrollRepo: IRnrPayrollRepository) {}

  async execute(request: CreateRnrPayrollDto): Promise<Result<RnrPayrollData>> {
    const parsed = CreateRnrPayrollSchema.safeParse(request);
    if (!parsed.success) {
      return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
    }
    const input = parsed.data;

    const count = await this.rnrPayrollRepo.count();
    const payroll_code =
      input.payroll_code || `RNR-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const payroll = await this.rnrPayrollRepo.create({
      proposal_id: input.proposal_id,
      payroll_code,
      project_id: input.project_id ?? undefined,
      is_rfctlarr_mode: input.is_rfctlarr_mode ?? false,
      acq_mode_id: input.acq_mode_id ?? null,
      meta: input.meta ?? null,
    });

    return Ok(payroll);
  }
}
