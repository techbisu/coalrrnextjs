import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPayrollsRepository, PayrollHeader } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { CreatePayrollSchema, CreatePayrollInput } from '@/shared/schemas/compensation-payroll.schema';
import { Audit } from '@/core/audit/services/AuditService';
import crypto from 'crypto';

export class CreatePayrollUseCase implements IUseCase<CreatePayrollInput, PayrollHeader> {
  constructor(private repo: IPayrollsRepository) {}

  async execute(request: CreatePayrollInput): Promise<Result<PayrollHeader>> {
    try {
      const parsed = CreatePayrollSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const input = parsed.data;
      const project = await this.repo.findProjectById(input.project_id);
      if (!project) return Fail('Project not found');

      if (!project.lockedAt && !project.locked_at) {
        return Fail('Project baseline is not locked. Only baseline-locked projects can initiate a compensation payroll batch.');
      }

      const id = crypto.randomUUID();
      const code = `PAYROLL-${input.project_id}-${Date.now().toString().slice(-6)}`;

      const payroll = await this.repo.createPayroll({
        id,
        payroll_code: code,
        proposal_id: input.proposal_id,
        project_id: input.project_id,
        acq_mode_id: input.acq_mode_id,
        multiplication_factor: input.multiplication_factor.toString(),
        is_s14_agreed: input.is_s14_agreed,
        state: 'DRAFTING',
        landowner_count: 0,
        total_award: '0.00',
        meta: input.meta,
      });

      await Audit.logCustomAction({
        activity: `PAYROLL_CREATED: ${code} (project ${input.project_id}, acq_mode ${input.acq_mode_id})`,
      });

      return Ok(payroll);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
