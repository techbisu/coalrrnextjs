import { IUseCase, Result, Ok } from '@/core'
import { IDashboardRepository } from '@/domain/repositories/IDashboardRepository'
import Decimal from 'decimal.js'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'

export interface GetSystemDashboardRequest {}

export interface SystemDashboardNotification {
  id: string
  type: 'sla' | 'grievance' | 'approval' | 'info'
  title: string
  message: string
  timestamp: string
  read: boolean
}

export interface GetSystemDashboardResponse {
  stats: {
    projectCount: number
    plotCount: number
    claimCount: number
    payrollCount: number
    ledgerEntryCount: number
    nomineePoolCount: number
    employmentAppCount: number
    openGrievanceCount: number
    pendingReviewCount: number
    totalBudget: string
    totalSpent: string
    budgetUtilization: string
    totalAcreage: string
    totalAwardPending: string
  }
  projects: any[]
  plots: any[]
  payrolls: any[]
  ledger_entries: any[]
  nomineePools: any[]
  employmentApps: any[]
  grievances: any[]
  reviewTasks: any[]
  notifications: SystemDashboardNotification[]
  stateDistribution: Record<string, number>
  landTypeDistribution: Record<string, number>
}

export class GetSystemDashboardUseCase implements IUseCase<GetSystemDashboardRequest, GetSystemDashboardResponse> {
  constructor(private readonly dashboardRepository: IDashboardRepository) {}

  async execute(): Promise<Result<GetSystemDashboardResponse>> {
    const data = await this.dashboardRepository.getSystemDashboardStats()

    const {
      counts,
      aggregates,
      distributions,
      projects,
      plots,
      claims,
      payrolls,
      ledger_entries,
      nomineePools,
      employmentApps,
      grievances,
      reviewTasks,
    } = data

    // Safe parsing for decimals
    const dec = (val: any) => {
      if (val === null || val === undefined) return '0'
      try {
        if (val instanceof Decimal) return val.toString()
        return new Decimal(val.toString()).toString()
      } catch {
        return '0'
      }
    }
    const iso = (val: any) => {
      if (!val) return null
      return val instanceof Date ? val.toISOString() : new Date(val).toISOString()
    }

    // Mathematical precision calculations per BR-6, BR-9, apply-math-precision
    const totalBudget: Decimal = aggregates?.totalBudget ?? projects.reduce((sum: Decimal, p: any) => {
      const land = new Decimal(p.landBudget?.toString() || '0')
      const rnr = new Decimal(p.rrBudget?.toString() || '0')
      return sum.plus(land).plus(rnr)
    }, new Decimal(0))

    const totalSpent: Decimal = aggregates?.totalSpent ?? ledger_entries.reduce((sum: Decimal, e: any) => {
      const land = new Decimal(e.amount_land?.toString() || '0')
      const rnr = new Decimal(e.amount_rnr?.toString() || '0')
      return sum.plus(land).plus(rnr)
    }, new Decimal(0))

    const totalAcreage: Decimal = aggregates?.totalAcreage ?? plots.reduce((sum: Decimal, p: any) => {
      const area = new Decimal(p.to_be_acquired_area?.toString() || '0')
      return sum.plus(area)
    }, new Decimal(0))

    const totalAwardPending: Decimal = aggregates?.totalAwardPending ?? payrolls
      .filter((p: any) => p.state !== WORKFLOW_STAGE.PUBLISHED)
      .reduce((sum: Decimal, p: any) => {
        const award = new Decimal(p.total_award?.toString() || '0')
        return sum.plus(award)
      }, new Decimal(0))

    const budgetUtilization = totalBudget.greaterThan(0)
      ? totalSpent.dividedBy(totalBudget).times(100).toFixed(1)
      : '0.0'

    const openGrievances = grievances.filter((g: any) => !g.resolution)
    const pendingReviews = reviewTasks.filter((r: any) => (r.status || '').toLowerCase() === 'pending')

    const now = Date.now()
    const notifications: SystemDashboardNotification[] = [
      ...openGrievances.slice(0, 5).map((g: any) => ({
        id: g.id,
        type: 'grievance' as const,
        title: `grievance ${g.grievance_code}`,
        message: g.description?.slice(0, 120) || '',
        timestamp: iso(g.entry_ts) ?? new Date().toISOString(),
        read: false,
      })),
      ...claims
        .filter((c: any) => c.transparency_window_ends_at && new Date(c.transparency_window_ends_at).getTime() > now)
        .slice(0, 5)
        .map((c: any) => ({
          id: `sla-${c.id}`,
          type: 'sla' as const,
          title: `Transparency window: ${c.claim_code}`,
          message: `Ends ${new Date(c.transparency_window_ends_at!).toLocaleDateString('en-IN')}`,
          timestamp: iso(c.submitted_at ?? c.entry_ts) ?? new Date().toISOString(),
          read: false,
        })),
      ...pendingReviews.slice(0, 5).map((r: any) => {
        const role = r.role || r.assigned_role || 'Unassigned'
        const label = r.task_label
        return {
          id: r.workflow_task_id || r.review_task_id || r.id,
          type: 'approval' as const,
          title: label ? `${label} (${role})` : `Pending review: ${role}`,
          message: `${r.entity_type || 'Task'} awaiting ${role} action`,
          timestamp: iso(r.entry_ts) ?? new Date().toISOString(),
          read: false,
        }
      }),
    ]

    const stateDistribution: Record<string, number> = distributions?.stateDistribution ?? {}
    const landTypeDistribution: Record<string, number> = distributions?.landTypeDistribution ?? {}

    const response: GetSystemDashboardResponse = {
      stats: {
        projectCount: counts?.projectCount ?? projects.length,
        plotCount: counts?.plotCount ?? plots.length,
        claimCount: counts?.claimCount ?? claims.length,
        payrollCount: counts?.payrollCount ?? payrolls.length,
        ledgerEntryCount: counts?.ledgerEntryCount ?? ledger_entries.length,
        nomineePoolCount: counts?.nomineePoolCount ?? nomineePools.length,
        employmentAppCount: counts?.employmentAppCount ?? employmentApps.length,
        openGrievanceCount: counts?.openGrievanceCount ?? openGrievances.length,
        pendingReviewCount: counts?.pendingReviewCount ?? pendingReviews.length,
        totalBudget: totalBudget.toFixed(2),
        totalSpent: totalSpent.toFixed(2),
        budgetUtilization,
        totalAcreage: totalAcreage.toFixed(4),
        totalAwardPending: totalAwardPending.toFixed(2),
      },
      projects: projects.map((p: any) => ({
        id: p.projCd,
        name: p.projNm,
        mine_cd: p.eclProjCd,
        total_land_limit_acres: dec(p.totalApprovedArea),
        total_budget_ceiling: new Decimal(p.landBudget?.toString() || '0')
          .plus(new Decimal(p.rrBudget?.toString() || '0'))
          .toFixed(2),
        total_employment_quota: p.totalEmpSanctioned || 0,
        locked_at: iso(p.lockedAt),
        scheduleCount: p._count?.land_schedule ?? 0,
        payrollCount: p._count?.compensation_payroll ?? 0,
      })),
      plots: plots.map((p: any) => ({
        id: String(p.schedule_id),
        plot_number: p.plot_no,
        mouza: p.mouza?.mouza_en || '',
        land_type: p.plot_schedule_land_type?.[0]?.landtype?.land_type || p.land_plot?.land_type || 'unknown',
        area_acres: dec(p.to_be_acquired_area),
        exhausted_area_for_jobs: dec(p.annexure_b_exhausted_area),
        remaining_job_quota: 0,
      })),
      payrolls: payrolls.map((p: any) => ({
        id: p.id,
        payroll_code: p.payroll_code,
        projectName: p.mst_project?.name || '',
        state: p.state,
        landowner_count: p.landowner_count,
        total_award: dec(p.total_award),
        multiplication_factor: dec(p.multiplication_factor),
        lineCount: p.compensation_payroll_line?.length || 0,
        entry_ts: iso(p.entry_ts) ?? new Date().toISOString(),
      })),
      ledger_entries: ledger_entries.map((e: any) => ({
        id: e.id,
        plot_id: e.plot_id,
        payee_name: e.payee_name,
        amount_land: dec(e.amount_land),
        amount_rnr: dec(e.amount_rnr),
        rtgs_utr_reference: e.rtgs_utr_reference,
        row_hash: e.row_hash,
        previous_hash: e.previous_hash,
        state: e.state,
        paid_at: iso(e.paid_at) ?? new Date().toISOString(),
      })),
      nomineePools: nomineePools.map((np: any) => ({
        id: np.pool_id ?? np.id,
        nominee_name: np.nominee_name,
        pooled_acreage: dec(np.pooled_acreage),
        apply_button_unlocked: np.apply_button_unlocked,
        contributionCount: np.nominee_pool_contribution?.length || 0,
      })),
      employmentApps: employmentApps.map((a: any) => ({
        id: a.application_id ?? a.id,
        application_code: a.application_code,
        form_ix_balance_acres: dec(a.form_ix_balance_acres),
        form_x_balance_jobs: a.form_x_balance_jobs ?? 0,
        state: a.state,
      })),
      grievances: grievances.map((g: any) => ({
        id: g.id,
        grievance_code: g.grievance_code,
        complainant_name: g.complainant_name,
        description: g.description,
        sla_due_at: iso(g.sla_due_at) ?? new Date().toISOString(),
        resolution: g.resolution,
        daysRemaining: g.sla_due_at ? Math.ceil((new Date(g.sla_due_at).getTime() - now) / 86400000) : 0,
      })),
      reviewTasks: reviewTasks.map((r: any) => ({
        id: r.workflow_task_id || r.review_task_id || r.id,
        review_task_id: r.workflow_task_id || r.review_task_id || r.id,
        workflow_task_id: r.workflow_task_id || r.review_task_id || r.id,
        entity_type: r.entity_type,
        entity_id: r.entity_id,
        reviewable_type: r.entity_type,
        reviewable_id: r.entity_id,
        role: r.role,
        status: r.status,
        decided_by: r.decided_by,
        decided_at: iso(r.decided_at),
        comment: r.comment,
        task_label: r.task_label ?? '',
        task_type: r.task_type ?? 'REVIEW',
        phase_code: r.phase_code ?? '',
        due_at: iso(r.due_at),
        entry_ts: iso(r.entry_ts) ?? new Date().toISOString(),
      })),
      notifications,
      stateDistribution,
      landTypeDistribution,
    }

    return Ok(response)
  }
}
