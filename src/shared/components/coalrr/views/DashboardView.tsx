'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { routes } from '@/lib/url/UrlService'
import { SectionCard, StatTile, DataTable, StateBadge } from '@/shared/components/coalrr'
import type { Column } from '@/shared/components/coalrr'
import { formatINR, formatNumber, timeAgo } from '@/lib/utils/formatters'
import { useUiState } from '@/providers/UiStateProvider'
import { Can } from '@/core/authorization/components'
import {
  Building2, MapPin, FileText, Calculator, Lock, Users, AlertTriangle,
  Clock, IndianRupee, Layers, CheckCircle2, PenTool, ListChecks, ShieldCheck,
  ArrowRight,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import type { WorkflowTaskItemDto } from '@/domain/repositories/IWorkflowTaskRepository'
import { useDashboardRealtime } from '@/shared/hooks/useDashboardRealtime'

interface DashboardData {
  stats: {
    projectCount: number; plotCount: number; claimCount: number; payrollCount: number
    ledgerEntryCount: number; nomineePoolCount: number; employmentAppCount: number
    openGrievanceCount: number; pendingReviewCount: number
    totalBudget: string; totalSpent: string; budgetUtilization: string
    totalAcreage: string; totalAwardPending: string
  }
  projects: Array<{ id: string; name: string; mine_cd: string; total_land_limit_acres: string; total_budget_ceiling: string; total_employment_quota: number; locked_at: string | null; scheduleCount: number; payrollCount: number }>
  plots: Array<{ id: string; plot_number: string; mouza: string; land_type: string; area_acres: string; exhausted_area_for_jobs: string; remaining_job_quota: number }>
  payrolls: Array<{ id: string; payroll_code: string; projectName: string; state: string; landowner_count: number; total_award: string; lineCount: number; entry_ts: string }>
  ledger_entries: Array<{ id: string; payee_name: string; amount_land: string; amount_rnr: string; rtgs_utr_reference: string | null; row_hash: string | null; paid_at: string }>
  nomineePools: Array<{ id: string; nominee_name: string; pooled_acreage: string; apply_button_unlocked: boolean; contributionCount: number }>
  employmentApps: Array<{ id: string; application_code: string; form_ix_balance_acres: string; form_x_balance_jobs: number; state: string }>
  grievances: Array<{ id: string; grievance_code: string; complainant_name: string; description: string; sla_due_at: string; resolution: string | null; daysRemaining: number }>
  reviewTasks: Array<{ id: string; reviewable_type: string; role: string; status: string; decided_by: string | null; entry_ts: string }>
  notifications: Array<{ id: string; type: 'sla' | 'grievance' | 'approval' | 'info'; title: string; message: string; timestamp: string; read: boolean }>
  stateDistribution: Record<string, number>
  landTypeDistribution: Record<string, number>
}

async function fetchDashboard(): Promise<DashboardData> {
  const r = await fetch('/api/dashboard')
  if (!r.ok) throw new Error('Failed to load dashboard')
  return r.json()
}

/**
 * Budget utilization severity tiers (same value = same color):
 * < 60% healthy, 60-89% watch, >= 90% critical.
 */
function getBudgetUtilizationSeverity(utilization: string | number): string {
  const value = Number(utilization)
  if (value >= 90) return 'border-destructive bg-destructive-soft text-destructive-soft-foreground'
  if (value >= 60) return 'border-warning bg-warning-soft text-warning-soft-foreground'
  return 'border-success bg-success-soft text-success-soft-foreground'
}

const LAND_TYPE_COLOR: Record<string, string> = {
  forest: 'bg-brand', got_patta: 'bg-info', tenancy: 'bg-success', debottar: 'bg-warning',
}

export function DashboardView() {
  const t = useAppTranslation('Dashboard')
  const { isConnected } = useDashboardRealtime()
  const { data, isLoading, error } = useQuery({ queryKey: ['dashboard'], queryFn: fetchDashboard })
  const { setView, selectPayroll } = useUiState()
  const router = useRouter()

  if (error) return <div className="rounded-lg border border-destructive bg-destructive-soft p-4 text-sm text-destructive-soft-foreground">{t('errors.failedToLoad')}: {String(error)}</div>

  return (
    <div className="space-y-6">
      {/* Header w/ notifications */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-tight">{t('view.overview_title')}</h2>
            {isConnected ? (
              <Badge variant="outline" className="gap-1.5 border-success/30 bg-success-soft text-[11px] font-medium text-success-soft-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" />
                {t('view.live_updates', 'Live Updates')}
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1.5 border-border text-[11px] font-normal text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                {t('view.connecting', 'Connecting...')}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{t('view.overview_desc')}</p>
        </div>
      </div>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        <StatTile label={t('view.kpi_projects')} value={data?.stats.projectCount ?? 0} icon={Building2} accent="amber" sublabel={t('view.kpi_projects_sub')} />
        <StatTile label={t('view.kpi_plots')} value={data?.stats.plotCount ?? 0} icon={MapPin} accent="emerald" sublabel={data ? `${formatNumber(data.stats.totalAcreage, 4)} ${t('view.unit_acres')}` : '—'} />
        <StatTile label={t('view.kpi_form1')} value={data?.stats.claimCount ?? 0} icon={FileText} accent="violet" />
        <StatTile label={t('view.kpi_payrolls')} value={data?.stats.payrollCount ?? 0} icon={Calculator} accent="teal" sublabel={data ? formatINR(data.stats.totalAwardPending) : '—'} />
        <StatTile label={t('view.kpi_ledger')} value={data?.stats.ledgerEntryCount ?? 0} icon={Lock} accent="slate" sublabel={t('view.kpi_ledger_sub')} />
        <StatTile label={t('view.kpi_employment')} value={data?.stats.employmentAppCount ?? 0} icon={Users} accent="amber" />
      </div>

      {/* Budget + alerts */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Can permission="payroll.view">
          <SectionCard title={t('view.budget_title')} icon={IndianRupee} description={t('view.budget_desc')}>
            {data && (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <div>
                    <p className="text-2xl font-bold tabular-nums">{formatINR(data.stats.totalSpent)}</p>
                    <p className="text-xs text-muted-foreground">{t('view.of_total', { amount: formatINR(data.stats.totalBudget) })}</p>
                  </div>
                  <Badge className={getBudgetUtilizationSeverity(data.stats.budgetUtilization)}>
                    {data.stats.budgetUtilization}%
                  </Badge>
                </div>
                <Progress value={Number(data.stats.budgetUtilization)} className="h-2" indicatorClassName={getBudgetUtilizationSeverity(data.stats.budgetUtilization).replace('border-', 'bg-').replace('-soft ', '-solid ').replace('-soft-', '-solid-')} />
                <p className="text-xs text-muted-foreground">{t('view.remaining')}: <span className="font-medium text-foreground">{formatINR(String(Number(data.stats.totalBudget) - Number(data.stats.totalSpent)))}</span></p>
              </div>
            )}
          </SectionCard>
        </Can>

        <SectionCard title={t('view.alerts_title')} icon={AlertTriangle} description={t('view.alerts_desc')}>
          {data && (
            <div className="space-y-4">
              <div className="space-y-2">
                <AlertRow icon={AlertTriangle} color="rose" label={t('view.alert_grievances')} value={data.stats.openGrievanceCount} onClick={() => { setView('workflow-inbox'); router.push(routes.workflow.list()); }} />
                <AlertRow icon={Clock} color="amber" label={t('view.alert_sla')} value={data.notifications.filter((n) => n.type === 'sla').length} onClick={() => { setView('form-i-wizard'); router.push(routes.claim.list()); }} />
                <AlertRow icon={CheckCircle2} color="violet" label={t('view.alert_pending_reviews')} value={data.stats.pendingReviewCount} onClick={() => { setView('workflow-inbox'); router.push(routes.workflow.list()); }} />
              </div>
              
              {/* Live Action Center */}
              <LiveActionCenter isConnected={isConnected} />
            </div>
          )}
        </SectionCard>

        <SectionCard title={t('view.land_type_title')} icon={Layers} description={t('view.land_type_desc')}>
          {data && (
            <div className="space-y-2">
              {Object.entries(data.landTypeDistribution).map(([type, count]) => {
                const total = data.plots.length || 1
                const pct = (count / total) * 100
                const formattedType = type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
                return (
                  <div key={type} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-sm ${LAND_TYPE_COLOR[type] ?? 'bg-muted-foreground'}`} />
                        {t(`view.land_types.${type}`, formattedType)}
                      </span>
                      <span className="font-medium tabular-nums">{count} {t('view.plots')}</span>
                    </div>
                    <Progress value={pct} className="h-1" indicatorClassName={LAND_TYPE_COLOR[type] ?? 'bg-muted-foreground'} />
                  </div>
                )
              })}
            </div>
          )}
        </SectionCard>
      </div>

      {/* Active payrolls */}
      <Can permission="payroll.view">
        <SectionCard
          title={t('view.active_payrolls')}
          icon={Calculator}
          description={t('view.active_payrolls_desc')}
          action={<button onClick={() => { setView('payroll-builder'); router.push(routes.payroll.list()); }} className="text-xs font-medium text-brand hover:underline">{t('view.open_builder')} →</button>}
        >
          <DataTable
            loading={isLoading}
            columns={[
              { key: 'payroll_code', header: t('view.col_code'), sortable: true, render: (r) => <span className="font-mono text-xs font-medium">{r.payroll_code}</span> },
              { key: 'projectName', header: t('view.col_project'), sortable: true },
              { key: 'state', header: t('view.col_state'), render: (r) => <StateBadge state={r.state} /> },
              { key: 'landowner_count', header: t('view.col_landowners'), align: 'right', sortable: true, render: (r) => <span className="tabular-nums">{r.landowner_count}</span> },
              { key: 'total_award', header: t('view.col_total_award'), align: 'right', sortable: true, render: (r) => <span className="font-medium tabular-nums">{formatINR(r.total_award)}</span> },
              { key: 'entry_ts', header: t('view.col_created'), render: (r) => <span className="text-xs text-muted-foreground">{timeAgo(r.entry_ts)}</span> },
            ] as Column<DashboardData['payrolls'][0]>[]}
            data={data?.payrolls ?? []}
            getRowId={(r) => r.id}
            onRowClick={(r) => { selectPayroll(r.id); setView('payroll-builder'); router.push(routes.payroll.list()); }}
            pageSize={5}
          />
        </SectionCard>
      </Can>

      {/* Grievances + recent ledger */}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title={t('view.grievances_title')} icon={AlertTriangle} description={t('view.grievances_desc')}>
          {data && data.grievances.filter((g) => !g.resolution).length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t('view.grievances_none')}</p>
          ) : (
            <ul className="space-y-2">
              {(data?.grievances ?? []).filter((g) => !g.resolution).map((g) => (
                <li key={g.id} className="rounded-md border border-destructive bg-destructive-soft/50 p-3 dark:border-destructive dark:bg-destructive-soft/20">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-medium text-destructive-soft-foreground dark:text-destructive-soft-foreground">{g.grievance_code}</span>
                    <Badge variant="outline" className={g.daysRemaining < 3 ? 'border-destructive bg-destructive-soft text-destructive-soft-foreground' : 'border-warning bg-warning-soft text-warning-soft-foreground'}>
                      <Clock className="mr-1 h-2.5 w-2.5" /> {t('view.days_left', { days: g.daysRemaining })}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs font-medium">{g.complainant_name}</p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{g.description}</p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <Can permission="payment.view">
          <SectionCard title={t('view.recent_ledger')} icon={Lock} description={t('view.recent_ledger_desc')}>
            <ul className="space-y-2">
              {(data?.ledger_entries ?? []).slice(0, 4).map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-card px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{e.payee_name}</p>
                    <p className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
                      {e.row_hash ? <><Lock className="h-2.5 w-2.5" aria-hidden /> {e.row_hash.slice(0, 16)}…</> : t('view.pending', 'pending')}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold tabular-nums">{formatINR(String(Number(e.amount_land) + Number(e.amount_rnr)))}</p>
                    <p className="text-xs text-muted-foreground">{timeAgo(e.paid_at)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </SectionCard>
        </Can>
      </div>
    </div>
  )
}

function AlertRow({ icon: Icon, color, label, value, onClick }: {
  icon: React.ComponentType<{ className?: string }>
  color: 'rose' | 'amber' | 'violet'
  label: string
  value: number
  onClick?: () => void
}) {
  const colors = {
    rose: 'bg-destructive-soft text-destructive-soft-foreground',
    amber: 'bg-warning-soft text-warning-soft-foreground',
    violet: 'bg-info-soft text-info-soft-foreground',
  }
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-md border border-border/60 bg-card px-3 py-2 text-left transition hover:border-brand-ring hover:bg-brand-soft/40"
    >
      <div className={`flex h-9 w-9 items-center justify-center rounded-full ${colors[color]}`}>
        <Icon className="h-4 w-4" aria-hidden />
      </div>
      <span className="flex-1 text-sm">{label}</span>
      <span className="text-lg font-bold tabular-nums">{value}</span>
    </button>
  )
}

interface WorkflowInboxApiResponse {
  ok: boolean
  data?: {
    items: WorkflowTaskItemDto[]
    total: number
    page: number
    pageSize: number
    totalPages: number
  }
}

function getTaskTypeIcon(taskType: string) {
  switch (taskType) {
    case 'SIGNATURE':
      return <PenTool className="h-3.5 w-3.5 text-blue-500" />
    case 'CHECKLIST':
      return <ListChecks className="h-3.5 w-3.5 text-violet-500" />
    case 'APPROVAL':
      return <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
    case 'REVIEW':
      return <FileText className="h-3.5 w-3.5 text-amber-500" />
    case 'DATA_ENTRY':
    default:
      return <Layers className="h-3.5 w-3.5 text-primary" />
  }
}

function getUrgencyBadge(dueAt: string | null, t: (key: string, fb?: any) => string) {
  if (!dueAt) {
    return (
      <Badge variant="outline" className="text-[10px] text-muted-foreground">
        <Clock className="mr-1 h-2.5 w-2.5 opacity-60" />
        {t('view.sla_standard', 'Standard SLA')}
      </Badge>
    )
  }

  const dueTime = new Date(dueAt).getTime()
  const now = Date.now()
  const diffMs = dueTime - now
  const diffHours = Math.ceil(diffMs / (1000 * 60 * 60))
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24))

  if (diffMs < 0) {
    const overdueDays = Math.abs(diffDays)
    return (
      <Badge variant="destructive" className="gap-1 text-[10px] font-medium animate-pulse">
        <AlertTriangle className="h-2.5 w-2.5" />
        {overdueDays > 0 ? t('view.sla_overdue_days', { days: overdueDays }) : t('view.sla_overdue', 'Overdue')}
      </Badge>
    )
  }

  if (diffDays <= 3) {
    return (
      <Badge className="gap-1 text-[10px] font-medium bg-warning-soft text-warning-soft-foreground border border-warning/30">
        <Clock className="h-2.5 w-2.5" />
        {diffHours <= 24 ? t('view.sla_due_hours', { hours: Math.max(1, diffHours) }) : t('view.sla_due_days', { days: diffDays })}
      </Badge>
    )
  }

  return (
    <Badge className="gap-1 text-[10px] font-medium bg-success-soft text-success-soft-foreground border border-success/30">
      <CheckCircle2 className="h-2.5 w-2.5" />
      {t('view.sla_on_track', { days: diffDays })}
    </Badge>
  )
}

function LiveActionCenter({ isConnected }: { isConnected?: boolean }) {
  const t = useAppTranslation('Dashboard')
  const { setView } = useUiState()
  const router = useRouter()

  const { data: inboxData, isLoading } = useQuery({
    queryKey: ['dashboard-action-center-tasks'],
    queryFn: async () => {
      const res = await fetch('/api/workflow/inbox?status=PENDING&pageSize=5&scope=my')
      if (!res.ok) {
        return null
      }
      return (await res.json()) as WorkflowInboxApiResponse
    },
  })

  const tasks = inboxData?.data?.items ?? []

  const handleRouteToWorkflow = () => {
    setView('workflow-inbox')
    router.push(routes.workflow.list())
  }

  if (isLoading) {
    return (
      <div className="mt-4 border-t border-border pt-4">
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${isConnected ? 'bg-success animate-pulse' : 'bg-brand animate-pulse'}`} />
            {t('view.action_center_title', 'Live Action Center')}
          </h4>
        </div>
        <p className="text-xs text-muted-foreground animate-pulse">
          {t('view.loading_tasks', 'Loading pending workflow tasks...')}
        </p>
      </div>
    )
  }

  return (
    <div className="mt-4 border-t border-border pt-4">
      <div className="flex items-center justify-between mb-2.5">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <span className={`h-1.5 w-1.5 rounded-full ${isConnected ? 'bg-success animate-pulse' : 'bg-brand animate-pulse'}`} />
          {t('view.action_center_title', 'Live Action Center')}
        </h4>
        <button
          onClick={handleRouteToWorkflow}
          className="text-[11px] font-medium text-brand hover:underline inline-flex items-center gap-0.5"
        >
          {t('view.view_all_inbox', 'View Inbox')}
          <ArrowRight className="h-2.5 w-2.5" />
        </button>
      </div>

      {tasks.length === 0 ? (
        <div className="rounded-md border border-border/60 bg-muted/20 px-3 py-3 text-center">
          <CheckCircle2 className="mx-auto mb-1 h-4 w-4 text-success" />
          <p className="text-xs font-medium text-foreground">{t('view.no_pending_tasks', 'All Caught Up')}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {t('view.no_pending_tasks_desc', 'No pending statutory workflow tasks assigned to you.')}
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {tasks.map((task) => {
            const taskId = task.workflow_task_id || task.id
            const processName = task.process_instance?.process_definition?.name
              || task.proposal?.project_name
              || task.proposal?.proposal_no
              || task.phase_code
            const taskLabel = task.task_label || t('view.unnamed_task', 'Workflow Task')

            return (
              <li key={taskId}>
                <div className="flex flex-col gap-2 rounded-md border border-border/70 bg-card p-2.5 transition hover:border-brand-ring hover:bg-brand-soft/20">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="shrink-0 p-1 rounded bg-muted/60">
                        {getTaskTypeIcon(task.task_type)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate" title={taskLabel}>
                          {taskLabel}
                        </p>
                        <p className="text-[10px] text-muted-foreground truncate" title={processName}>
                          {processName}
                          {task.proposal?.proposal_no && ` • ${task.proposal.proposal_no}`}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0">
                      {getUrgencyBadge(task.due_at, t)}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-border/40 text-[11px]">
                    <span className="text-[10px] font-mono uppercase text-muted-foreground">
                      {task.phase_code}
                    </span>
                    <button
                      onClick={handleRouteToWorkflow}
                      className="inline-flex items-center gap-1 font-medium text-brand hover:underline"
                    >
                      {t('view.action_open', 'Open Task')}
                      <ArrowRight className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default DashboardView
