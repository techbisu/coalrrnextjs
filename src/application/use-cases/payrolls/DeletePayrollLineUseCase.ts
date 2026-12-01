import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IPayrollsRepository } from '@/modules/payrolls/interfaces/IPayrollsRepository'
import { Audit } from '@/core/audit/services/AuditService'
import { WORKFLOW_STAGE, dbValueToWorkflowStage } from '@/core/config/workflow-stages'
import Decimal from 'decimal.js'

// Precision must match CompensationCalculationService (financial compliance)
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP })

export interface DeletePayrollLineDTO {
  id: string
  lineId: string
}

export class DeletePayrollLineUseCase implements IUseCase<DeletePayrollLineDTO, any> {
  constructor(private repo: IPayrollsRepository) {}

  async execute(request: DeletePayrollLineDTO): Promise<Result<any>> {
    try {
      const payroll = await this.repo.findPayrollById(request.id)
      if (!payroll) return Fail('Payroll not found')
      if (dbValueToWorkflowStage(payroll.state) !== WORKFLOW_STAGE.DRAFTING) return Fail(`Cannot delete line from payroll in state ${payroll.state}`)

      const linesBefore = await this.repo.findPayrollLines(request.id)
      // Ownership check: the lineId must belong to THIS payroll. Without this, a
      // Drafting payroll's id + another batch's lineId deleted a foreign line and
      // recomputed the wrong batch's totals (M4 review fix C3 — IDOR).
      const deletedLine = linesBefore.find((l: any) => l.id === request.lineId)
      if (!deletedLine) {
        return Fail('Line not found in this payroll')
      }

      await this.repo.deletePayrollLine(request.lineId)

      const remaining = await this.repo.findPayrollLines(request.id)
      // Arbitrary-precision batch total (₹0.00 reconciliation depends on this)
      const batchTotal = remaining.reduce(
        (acc: Decimal, l: any) => acc.plus(new Decimal(String(l.total_award ?? '0'))),
        new Decimal(0)
      )

      await this.repo.updatePayrollTotals(request.id, remaining.length, batchTotal.toFixed(2))

      await Audit.logCustomAction({
        activity: `PAYROLL_LINE_DELETED: payroll ${payroll.payroll_code} line ${request.lineId} (share ${deletedLine.share_reg_id ?? 'unlinked'})`,
      })

      return Ok({ deleted: true, lineCount: remaining.length, batchTotal: batchTotal.toFixed(2) })
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }
}
