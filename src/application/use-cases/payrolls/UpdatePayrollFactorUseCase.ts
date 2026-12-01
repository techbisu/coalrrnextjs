import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IPayrollsRepository } from '@/modules/payrolls/interfaces/IPayrollsRepository'
import { Audit } from '@/core/audit/services/AuditService'
import { UpdatePayrollFactorSchema } from '@/shared/schemas/compensation-payroll.schema'
import { WORKFLOW_STAGE, dbValueToWorkflowStage } from '@/core/config/workflow-stages'

export interface UpdatePayrollFactorDTO {
  id: string
  multiplication_factor?: string
}

export class UpdatePayrollFactorUseCase implements IUseCase<UpdatePayrollFactorDTO, any> {
  constructor(private repo: IPayrollsRepository) {}

  async execute(request: UpdatePayrollFactorDTO): Promise<Result<any>> {
    try {
      const payroll = await this.repo.findPayrollById(request.id)
      if (!payroll) return Fail('Payroll not found')
      if (dbValueToWorkflowStage(payroll.state) !== WORKFLOW_STAGE.DRAFTING) return Fail(`Cannot modify payroll in state ${payroll.state}`)

      if (!request.multiplication_factor) return Fail('multiplication_factor required')

      // Zod validation (validation.md: one schema per entity, shared client+server).
      // Was: NO validation at all — "abc", negatives, or 5.0+ reached the DB column
      // and could overstate RFCTLARR awards. The 1.0–2.0 statutory bound
      // (RFCTLARR 2013 First Schedule) is now enforced here and mirrored in the UI.
      const parsed = UpdatePayrollFactorSchema.safeParse({
        multiplication_factor: Number(request.multiplication_factor),
      })
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`)
      }

      const updated = await this.repo.updatePayrollFactor(request.id, String(parsed.data.multiplication_factor))

      await Audit.logCustomAction({
        activity: `PAYROLL_FACTOR_UPDATED: payroll ${payroll.payroll_code} multiplication_factor → ${parsed.data.multiplication_factor}`,
      })

      return Ok({ multiplication_factor: updated.multiplication_factor?.toString() || '0' })
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }
}
