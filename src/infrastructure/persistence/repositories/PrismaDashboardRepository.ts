import { db } from '@/lib/db'
import {
  IDashboardRepository,
  DashboardStats,
} from '@/domain/repositories/IDashboardRepository'
import Decimal from 'decimal.js'

export class PrismaDashboardRepository implements IDashboardRepository {
  async getSystemDashboardStats(): Promise<DashboardStats> {
    const [
      projectCount,
      projectsData,
      projectBudgetSum,
      scheduleCountsData,
      payrollCountsData,
      plotCount,
      plotAcreageSum,
      plots,
      claimCount,
      claimStatesData,
      transparencyClaims,
      payrollCount,
      payrollAwardPendingSum,
      payrollStatesData,
      payrolls,
      ledgerEntryCount,
      ledgerSpentSum,
      ledger_entries,
      nomineePoolCount,
      nomineePools,
      employmentAppCount,
      appStatesData,
      employmentApps,
      openGrievanceCount,
      grievances,
      pendingReviewCount,
      reviewTasksData,
    ] = await Promise.all([
      // 1. Projects
      db.project.count(),
      db.project.findMany({ take: 5, orderBy: { projCd: 'asc' } }),
      db.project.aggregate({ _sum: { landBudget: true, rrBudget: true } }),
      db.acq_proposal.groupBy({ by: ['proj_cd'], _count: { proposal_id: true } }),
      db.compensation_payroll.groupBy({ by: ['project_id'], _count: { id: true } }),

      // 2. Plots
      db.plot_schedule.count(),
      db.plot_schedule.aggregate({ _sum: { to_be_acquired_area: true } }),
      db.plot_schedule.findMany({
        take: 5,
        orderBy: { schedule_id: 'desc' },
        include: {
          mouza: true,
          land_plot: true,
          plot_schedule_land_type: { include: { landtype: true } },
        },
      }),

      // 3. Claims
      db.form_i_claim.count(),
      db.form_i_claim.groupBy({ by: ['state'], _count: { id: true } }),
      db.form_i_claim.findMany({
        where: { transparency_window_ends_at: { gt: new Date() } },
        take: 5,
        orderBy: { transparency_window_ends_at: 'asc' },
      }),

      // 4. Payrolls
      db.compensation_payroll.count(),
      db.compensation_payroll.aggregate({
        where: { state: { not: 'Published' } },
        _sum: { total_award: true },
      }),
      db.compensation_payroll.groupBy({ by: ['state'], _count: { id: true } }),
      db.compensation_payroll.findMany({
        take: 5,
        orderBy: { entry_ts: 'desc' },
        include: { compensation_payroll_line: true },
      }),

      // 5. Disbursements / Ledger
      db.form_d_ledger.count(),
      db.form_d_ledger.aggregate({ _sum: { amount_land: true, amount_rnr: true } }),
      db.form_d_ledger.findMany({ take: 5, orderBy: { paid_at: 'desc' } }),

      // 6. Nominee Pools
      db.employment_nominee_pool.count(),
      db.employment_nominee_pool.findMany({
        take: 5,
        orderBy: { entry_ts: 'desc' },
        include: { nominee_pool_contribution: true },
      }),

      // 7. Applications
      db.application.count(),
      db.application.groupBy({ by: ['state'], _count: { application_id: true } }),
      db.application.findMany({ take: 5, orderBy: { entry_ts: 'desc' } }),

      // 8. Grievances
      db.grievance.count({ where: { resolution: null } }),
      db.grievance.findMany({
        where: { resolution: null },
        take: 5,
        orderBy: { sla_due_at: 'asc' },
      }),

      // 9. Workflow Tasks (replaces legacy empty workflow_review_task)
      db.workflow_task.count({ where: { status: 'PENDING' } }),
      db.workflow_task.findMany({
        where: { status: 'PENDING' },
        take: 5,
        orderBy: { entry_ts: 'desc' },
      }),
    ])

    // Hydrate workflow tasks with process instances for entity_type & entity_id
    const instanceIds = Array.from(new Set(reviewTasksData.map((t) => t.process_instance_id)))
    const instances = instanceIds.length > 0
      ? await db.process_instance.findMany({
          where: { id: { in: instanceIds } },
          select: { id: true, entity_type: true, entity_id: true },
        })
      : []
    const instanceMap = new Map(instances.map((i) => [i.id, i]))

    const reviewTasks = reviewTasksData.map((t) => {
      const inst = instanceMap.get(t.process_instance_id)
      return {
        id: t.workflow_task_id,
        review_task_id: t.workflow_task_id,
        workflow_task_id: t.workflow_task_id,
        process_instance_id: t.process_instance_id,
        entity_type: inst?.entity_type ?? 'workflow_task',
        entity_id: inst?.entity_id ?? t.process_instance_id,
        reviewable_type: inst?.entity_type ?? 'workflow_task',
        reviewable_id: inst?.entity_id ?? t.process_instance_id,
        role: t.assigned_role ?? 'Unassigned',
        status: t.status.toLowerCase(),
        decided_by: t.completed_by ? String(t.completed_by) : null,
        decided_at: t.completed_at ? t.completed_at.toISOString() : null,
        comment: t.justification,
        task_label: t.task_label,
        task_type: t.task_type,
        phase_code: t.phase_code,
        due_at: t.due_at ? t.due_at.toISOString() : null,
        entry_ts: t.entry_ts ? t.entry_ts.toISOString() : new Date().toISOString(),
        updt_ts: t.updt_ts ? t.updt_ts.toISOString() : new Date().toISOString(),
      }
    })

    const scheduleCounts = new Map(scheduleCountsData.map((c) => [c.proj_cd, c._count.proposal_id]))
    const payrollProjectCounts = new Map(payrollCountsData.map((c) => [c.project_id, c._count.id]))
    const projectNameMap = new Map(projectsData.map((p) => [p.projCd, p.projNm]))

    // Attach counts to projects
    const projects = projectsData.map((p) => ({
      ...p,
      _count: {
        land_schedule: scheduleCounts.get(p.projCd) || 0,
        compensation_payroll: payrollProjectCounts.get(p.projCd) || 0,
      },
    }))

    // Attach project names to payrolls
    const enrichedPayrolls = payrolls.map((p) => ({
      ...p,
      mst_project: { name: projectNameMap.get(p.project_id) || 'Unknown Project' },
    }))

    const mappedNomineePools = nomineePools.map((np: any) => ({
      ...np,
      id: np.pool_id ?? np.id,
    }))

    const mappedEmploymentApps = employmentApps.map((a: any) => ({
      ...a,
      id: a.application_id ?? a.id,
      form_ix_balance_acres: a.form_ix_balance_acres ?? '0',
      form_x_balance_jobs: a.form_x_balance_jobs ?? 0,
    }))

    // Build distributions
    const stateDistribution: Record<string, number> = {}
    for (const p of payrollStatesData) {
      stateDistribution[p.state] = (stateDistribution[p.state] ?? 0) + p._count.id
    }
    for (const c of claimStatesData) {
      const claimState = c.state ?? 'unknown'
      stateDistribution[claimState] = (stateDistribution[claimState] ?? 0) + c._count.id
    }
    for (const a of appStatesData) {
      stateDistribution[a.state] = (stateDistribution[a.state] ?? 0) + a._count.application_id
    }

    const landTypeDistribution: Record<string, number> = {}
    for (const p of plots) {
      const lt =
        p.plot_schedule_land_type?.[0]?.landtype?.land_type ||
        p.land_plot?.land_type ||
        'unknown'
      landTypeDistribution[lt] = (landTypeDistribution[lt] ?? 0) + 1
    }

    // Aggregates using Decimal.js
    const totalLandBudget = new Decimal(projectBudgetSum._sum.landBudget?.toString() || '0')
    const totalRrBudget = new Decimal(projectBudgetSum._sum.rrBudget?.toString() || '0')
    const totalBudget = totalLandBudget.plus(totalRrBudget)

    const totalSpentLand = new Decimal(ledgerSpentSum._sum.amount_land?.toString() || '0')
    const totalSpentRnr = new Decimal(ledgerSpentSum._sum.amount_rnr?.toString() || '0')
    const totalSpent = totalSpentLand.plus(totalSpentRnr)

    const totalAcreage = new Decimal(plotAcreageSum._sum.to_be_acquired_area?.toString() || '0')
    const totalAwardPending = new Decimal(payrollAwardPendingSum._sum.total_award?.toString() || '0')

    return {
      counts: {
        projectCount,
        plotCount,
        claimCount,
        payrollCount,
        ledgerEntryCount,
        nomineePoolCount,
        employmentAppCount,
        openGrievanceCount,
        pendingReviewCount,
      },
      aggregates: {
        totalBudget,
        totalSpent,
        totalAcreage,
        totalAwardPending,
      },
      distributions: {
        stateDistribution,
        landTypeDistribution,
      },
      projects,
      plots,
      claims: transparencyClaims,
      payrolls: enrichedPayrolls,
      ledger_entries,
      nomineePools: mappedNomineePools,
      employmentApps: mappedEmploymentApps,
      grievances,
      reviewTasks,
    }
  }
}
