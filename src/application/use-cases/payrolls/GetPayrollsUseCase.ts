import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IPayrollsRepository } from '@/modules/payrolls/interfaces/IPayrollsRepository'
import { ScopeEnforcement, type EffectiveScope } from '@/core/authorization/services/ScopeEnforcement'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export interface GetPayrollsContext {
  /** Org scope of the requesting user (from auth.user.scope). Omitted = unrestricted. */
  scope?: EffectiveScope | null
}

export class GetPayrollsUseCase implements IUseCase<GetPayrollsContext | void, any> {
  constructor(private repo: IPayrollsRepository) {}

  async execute(ctx?: GetPayrollsContext): Promise<Result<any>> {
    try {
      // Org-scope filtering INSIDE the query (A3) — compensation_payroll has no
      // direct geo columns, so scope runs through its proposal relation.
      const where = ScopeEnforcement.scopedWhere(
        ctx?.scope ?? null,
        'acq_proposal.area_cd',
        'acq_proposal.mine_cd'
      )
      const payrolls = await this.repo.findAllPayrollsWithDetails(where)
      const allReviewTasks = await this.repo.findReviewTasksForType(CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL)

      const tasksByPayroll = new Map<string, typeof allReviewTasks>()
      for (const t of allReviewTasks) {
        const payrollId = t.entity_id ?? t.reviewable_id
        const arr = tasksByPayroll.get(payrollId) ?? []
        arr.push(t)
        tasksByPayroll.set(payrollId, arr)
      }

      const result = payrolls.map((p: any) => ({
        id: p.id,
        payroll_code: p.payroll_code,
        proposal_id: p.proposal_id ?? null,
        project_id: p.project_id,
        // Prisma Project exposes the display name as projNm (proj_nm column).
        // `.name` kept as a defensive fallback for repository fakes/tests.
        projectName: p.mst_project?.projNm || p.mst_project?.name || p.project_id,
        multiplication_factor: p.multiplication_factor?.toString() || '0',
        state: p.state,
        landowner_count: p.landowner_count,
        total_award: p.total_award?.toString() || '0',
        // Repository contract: lines live on `compensation_payroll_line` (the Prisma
        // relation name). Reading `p.lines` was undefined → TypeError → the whole
        // list endpoint 500'd (M4 review fix C1). Null-safe for fakes/tests.
        lines: (p.compensation_payroll_line ?? []).map((l: any) => ({
          id: l.id,
          landowner_name: l.landowner_name,
          plot_reference: l.plot_reference,
          land_value: l.land_value?.toString() || '0',
          asset_value: l.asset_value?.toString() || '0',
          solatium_amount: l.solatium_amount?.toString() || '0',
          escalation_amount: l.escalation_amount?.toString() || '0',
          total_award: l.total_award?.toString() || '0',
          years_since_notification: l.years_since_notification,
          formula_snapshot: l.formula_snapshot,
        })),
        reviewTasks: (tasksByPayroll.get(p.id) ?? []).map((r: any) => ({
          id: r.review_task_id ?? r.id,
          role: r.role,
          status: r.status,
          decided_by: r.decided_by,
          decided_at: r.decided_at ? new Date(r.decided_at).toISOString() : null,
          comment: r.comment,
        })),
        entry_ts: p.entry_ts ? new Date(p.entry_ts).toISOString() : new Date().toISOString(),
      }))

      return Ok(result)
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }8
}
