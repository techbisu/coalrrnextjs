import { Result, Ok, Fail } from '@/core/result/Result';
import { IRnrPayrollRepository, RnrPayrollData } from '@/modules/rnr-payrolls/interfaces/IRnrPayrollRepository';

export class RnrPayrollQueryService {
  constructor(private readonly rnrPayrollRepo: IRnrPayrollRepository) {}

  async getAll(): Promise<Result<RnrPayrollData[]>> {
    try {
      const payrolls = await this.rnrPayrollRepo.findAll();
      return Ok(payrolls);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }

  async getById(id: string): Promise<Result<RnrPayrollData>> {
    try {
      if (!id || id.trim() === '') {
        return Fail('validation.required: id is required');
      }
      const payroll = await this.rnrPayrollRepo.findById(id);
      if (!payroll) {
        return Fail('R&R payroll not found');
      }
      return Ok(payroll);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }

  async getEligibleFamilies(proposalId: string): Promise<Result<any[]>> {
    if (!proposalId || proposalId.trim() === '') {
      return Fail('validation.required: proposal_id is required');
    }
    try {
      const data = await this.rnrPayrollRepo.findBuilderData(proposalId);
      return Ok(data);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }

  async getSorRates(): Promise<Result<any>> {
    try {
      if (!this.rnrPayrollRepo.getSorRates) {
        return Fail('SOR rates query not supported by repository');
      }
      const rates = await this.rnrPayrollRepo.getSorRates();
      return Ok(rates);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
