import { IUseCase } from '../../../core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '../../../core/result/Result';
import { IRnrPayrollRepository, RnrPayrollLineData } from '../../../modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import { UpdateRnrPayrollLineSchema, UpdateRnrPayrollLineInput } from '@/shared/schemas/rnr-payroll.schema';

export type UpdateRnrPayrollLineDto = UpdateRnrPayrollLineInput;

export class UpdateRnrPayrollLineUseCase implements IUseCase<UpdateRnrPayrollLineDto, RnrPayrollLineData> {
  constructor(private rnrPayrollRepo: IRnrPayrollRepository) {}

  async execute(request: UpdateRnrPayrollLineDto): Promise<Result<RnrPayrollLineData>> {
    const parsed = UpdateRnrPayrollLineSchema.safeParse(request);
    if (!parsed.success) {
      return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
    }
    const input = parsed.data;

    const line = await this.rnrPayrollRepo.findLineById(input.lineId, input.payroll_id);
    if (!line) {
      return Fail('Line not found');
    }

    const updated = await this.rnrPayrollRepo.updateLine(input.lineId, {
      beneficiary_name: input.beneficiary_name,
      entitlement_type: input.entitlement_type,
      valuation_amount: input.valuation_amount != null ? String(input.valuation_amount) : undefined,
      pwd_rate_reference: input.pwd_rate_reference,
      formula_snapshot: input.formula_snapshot,
    });

    await this.rnrPayrollRepo.recomputeTotal(input.payroll_id);

    return Ok(updated);
  }
}
