import { IUseCase } from '../../../core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '../../../core/result/Result';
import { IRnrPayrollRepository, RnrPayrollData } from '../../../modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import { CreateRnrPayrollSchema, CreateRnrPayrollInput } from '@/shared/schemas/rnr-payroll.schema';
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine';
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry';
import { GUARDS } from '@/core/workflow/spine/guards';
import { CHECKABLE_ENTITY_TYPES, WORKFLOW_CODES } from '@/core/config/module-codes.config';
import { RNR_PAYROLL_STATES } from '@/core/workflow/flows/rnr.flow';

export type CreateRnrPayrollDto = CreateRnrPayrollInput;

export class CreateRnrPayrollUseCase implements IUseCase<CreateRnrPayrollDto, RnrPayrollData> {
  private engine: WorkflowSpineEngine;

  constructor(
    private rnrPayrollRepo: IRnrPayrollRepository,
    options?: { engine?: WorkflowSpineEngine; prisma?: any }
  ) {
    this.engine =
      options?.engine ??
      new WorkflowSpineEngine({
        prisma: options?.prisma,
        flows: FLOWS as any,
        guards: GUARDS,
        plugins: [...MODULE_PLUGINS],
      });
  }

  async execute(request: CreateRnrPayrollDto): Promise<Result<RnrPayrollData>> {
    const parsed = CreateRnrPayrollSchema.safeParse(request);
    if (!parsed.success) {
      return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
    }
    const input = parsed.data;

    const count = await this.rnrPayrollRepo.count();
    const payroll_code =
      input.payroll_code || `RNR-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const created = await this.rnrPayrollRepo.create({
      proposal_id: input.proposal_id,
      payroll_code,
      is_rfctlarr_mode: input.is_rfctlarr_mode ?? undefined,
      acq_mode_id: input.acq_mode_id ?? undefined,
      meta: input.meta ?? null,
    });
    // BR-65: a mode mismatch is reported as a Fail result, never an exception.
    if (created.isFailure) return Fail(created.error);
    const payroll = created.value;

    try {
      await this.engine.createProcess({
        entityType: CHECKABLE_ENTITY_TYPES.RNR_PAYROLL,
        entityId: payroll.id,
        flowCode: WORKFLOW_CODES.RNR_PAYROLL,
        initialState: RNR_PAYROLL_STATES.DRAFT,
      });
    } catch (err: any) {
      // Non-fatal if process table is not available in unit test environments
      console.warn('[CreateRnrPayrollUseCase] Workflow process auto-creation skipped:', err?.message);
    }

    return Ok(payroll);
  }
}
