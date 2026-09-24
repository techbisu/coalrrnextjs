'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { routes } from '@/lib/url/UrlService'
import { SectionCard, StatTile, DataTable, StateBadge } from '@/shared/components/coalrr'
import type { Column } from '@/shared/components/coalrr'
import { formatINR, formatNumber, timeAgo,  } from '@/lib/utils/formatters'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { useUiState } from '@/providers/UiStateProvider'
import {
  Building2, MapPin, FileText, Calculator, Lock, Users, AlertTriangle,
  Clock, IndianRupee, Layers, CheckCircle2,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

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

const LAND_TYPE_LABEL: Record<string, string> = {
  forest: 'Forest', got_patta: 'Govt/Patta', tenancy: 'Tenancy', debottar: 'Debottar',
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
  const { data, isLoading, error } = useQuery({ queryKey: ['dashboard'], queryFn: fetchDashboard })
  const { setView, selectPayroll } = useUiState()
  const router = useRouter()

  if (error) return <div className="rounded-lg border border-destructive bg-destructive-soft p-4 text-sm text-destructive-soft-foreground">{t('errors.failedToLoad')}: {String(error)}</div>

  return (
    <div className="space-y-6">
      {/* Header w/ notifications */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{t('view.overview_title')}</h2>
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

        <SectionCard title={t('view.alerts_title')} icon={AlertTriangle} description={t('view.alerts_desc')}>
          {data && (
            <div className="space-y-4">
              <div className="space-y-2">
                <AlertRow icon={AlertTriangle} color="rose" label={t('view.alert_grievances')} value={data.stats.openGrievanceCount} onClick={() => { setView('workflow-inbox'); router.push(routes.workflow.list()); }} />
                <AlertRow icon={Clock} color="amber" label={t('view.alert_sla')} value={data.notifications.filter((n) => n.type === 'sla').length} onClick={() => { setView('form-i-wizard'); router.push(routes.claim.list()); }} />
                <AlertRow icon={CheckCircle2} color="violet" label={t('view.alert_pending_reviews')} value={data.stats.pendingReviewCount} onClick={() => { setView('workflow-inbox'); router.push(routes.workflow.list()); }} />
              </div>
              
              {/* Personal Action Center */}
              <MyPendingTasksList />
            </div>
          )}
        </SectionCard>

        <SectionCard title={t('view.land_type_title')} icon={Layers} description={t('view.land_type_desc')}>
          {data && (
            <div className="space-y-2">
              {Object.entries(data.landTypeDistribution).map(([type, count]) => {
                const total = data.plots.length || 1
                const pct = (count / total) * 100
                return (
                  <div key={type} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-sm ${LAND_TYPE_COLOR[type] ?? 'bg-muted-foreground'}`} />
                        {t(`view.land_types.${type}`, LAND_TYPE_LABEL[type] ?? type)}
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

        <SectionCard title={t('view.recent_ledger')} icon={Lock} description={t('view.recent_ledger_desc')}>
          <ul className="space-y-2">
            {(data?.ledger_entries ?? []).slice(0, 4).map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-card px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{e.payee_name}</p>
                  <p className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
                    {e.row_hash ? <><Lock className="h-2.5 w-2.5" aria-hidden /> {e.row_hash.slice(0, 16)}…</> : 'pending'}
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

function MyPendingTasksList() {
  const t = useAppTranslation('Dashboard')
  const { setView } = useUiState()
  const router = useRouter()
  const { data: tasks, isLoading } = useQuery({
    queryKey: ['user-pending-tasks'],
    queryFn: async () => {
      const res = await fetch('/api/profile/tasks')
      if (!res.ok) throw new Error('Failed to fetch tasks')
      return res.json() as Promise<Array<{
        id: string;
        review_task_id?: string;
        entity_type?: string;
        entity_id?: string;
        reviewable_type?: string;
        reviewable_id?: string;
        role: string;
        status: string;
        entry_ts: string;
      }>>
    }
  })

  if (isLoading) return <div className="text-xs text-muted-foreground animate-pulse">{t('view.loading_tasks')}</div>
  if (!tasks || tasks.length === 0) return null

  return (
    <div className="mt-4 pt-4 border-t border-border">
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('view.my_action_center')}</h4>
      <ul className="space-y-2">
        {tasks.map(task => {
          const type = task.entity_type ?? task.reviewable_type
          const taskId = task.review_task_id ?? task.id
          return (
          <li key={taskId}>
            <button
              onClick={() => {
                if (type === 'document_signature') {
                  // Actually the reviewable_id is the document_instance.id.
                  // We can route to the proposal or document-engine workspace. 
                  // For now, let's just route to proposals list or a specific view.
                  // Let's route to workflow inbox
                  setView('workflow-inbox')
                  router.push(routes.workflow.list())
                }
              }}
              className="flex w-full items-center justify-between gap-3 rounded-md border border-warning bg-warning-soft px-3 py-2 text-left transition hover:bg-brand-soft dark:bg-warning-soft dark:border-warning"
            >
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-medium text-brand-soft-foreground dark:text-brand-soft-foreground truncate">
                  {type === 'document_signature' ? t('view.signature_required') : t('view.action_required')}
                </span>
                <span className="text-xs text-warning-soft-foreground dark:text-warning-soft-foreground truncate">{t('view.role_label', { role: task.role })}</span>
              </div>
              <span className="text-xs whitespace-nowrap bg-brand-soft text-brand-soft-foreground px-1.5 py-0.5 rounded-sm">
                {timeAgo(task.entry_ts)}
              </span>
            </button>
          </li>
          )
        })}
      </ul>
    </div>
  )
}

export default DashboardView
