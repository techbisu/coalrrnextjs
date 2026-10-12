import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPayrollsRepository } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';

export class GetPayrollByIdUseCase implements IUseCase<string, any> {
  constructor(private repo: IPayrollsRepository) {}

  async execute(id: string): Promise<Result<any>> {
    try {
      const p = await this.repo.findPayrollByIdWithDetails(id);
      if (!p) return Fail('Payroll not found');

      const reviewTasks = await this.repo.findReviewTasksForType(CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL, id);

      const rawLines = p.compensation_payroll_line || [];

      const result = {
        id: p.id,
        payroll_code: p.payroll_code,
        proposal_id: p.proposal_id,
        project_id: p.project_id,
        acq_mode_id: p.acq_mode_id,
        award_no: p.award_no,
        meta: p.meta,
        is_s14_agreed: p.is_s14_agreed,
        projectName: p.mst_project?.name || p.project_id,
        projectBudgetCeiling: p.mst_project?.total_budget_ceiling?.toString() || '0',
        multiplication_factor: p.multiplication_factor?.toString() || '1.0000',
        state: p.state,
        landowner_count: p.landowner_count,
        total_award: p.total_award?.toString() || '0',
        lines: rawLines.map((l: any) => ({
          id: l.id,
          landowner_name: l.landowner_name,
          plot_reference: l.plot_reference || l.plot_no,
          plot_no: l.plot_no,
          khatian_no: l.khatian_no,
          mouza_lgd: l.mouza_lgd,
          own_share_acres: l.own_share_acres,
          payee_pan_last4: l.payee_pan_last4,
          payee_pan_hash: l.payee_pan_hash,
          owner_id: l.owner_id,
          payee_type: l.payee_type,
          monetary_in_lieu: l.monetary_in_lieu,
          share_reg_id: l.share_reg_id,
          land_value: l.land_value?.toString() || '0',
          asset_value: l.asset_value?.toString() || '0',
          solatium_amount: l.solatium_amount?.toString() || '0',
          escalation_amount: l.escalation_amount?.toString() || '0',
          total_award: l.total_award?.toString() || '0',
          years_since_notification: l.years_since_notification,
          formula_snapshot: l.formula_snapshot,
          rate_snapshot: l.rate_snapshot,
          valuation_cert_file_ids: l.valuation_cert_file_ids,
          entry_ts: l.entry_ts ? new Date(l.entry_ts).toISOString() : new Date().toISOString(),
        })),
        reviewTasks: reviewTasks.map((r: any) => ({
          id: r.review_task_id ?? r.id,
          role: r.role,
          status: r.status,
          decided_by: r.decided_by,
          decided_at: r.decided_at ? new Date(r.decided_at).toISOString() : null,
          comment: r.comment,
          entry_ts: r.entry_ts ? new Date(r.entry_ts).toISOString() : new Date().toISOString(),
        })),
        entry_ts: p.entry_ts ? new Date(p.entry_ts).toISOString() : new Date().toISOString(),
      };

      return Ok(result);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
