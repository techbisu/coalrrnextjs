'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { SectionCard, StateBadge, DataTable } from '@/shared/components/coalrr'
import type { Column } from '@/shared/components/coalrr'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { routes } from '@/lib/url/UrlService'
import { timeAgo } from '@/lib/utils/formatters'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { useUiState } from '@/providers/UiStateProvider'
import {
  Inbox, Clock, CheckCircle2, AlertTriangle, GitBranch, ShieldCheck, Mail, ArrowRight,
} from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

interface DashboardData {
  reviewTasks: Array<{ id: string; entity_type?: string; entity_id?: string; reviewable_type?: string; reviewable_id?: string; role: string; status: string; decided_by: string | null; decided_at: string | null; comment: string | null; entry_ts: string }>
  grievances: Array<{ id: string; grievance_code: string; complainant_name: string; description: string; sla_due_at: string; resolution: string | null; daysRemaining: number }>
  payrolls: Array<{ id: string; payroll_code: string; projectName: string; state: string; landowner_count: number; total_award: string; entry_ts: string }>
  notifications: Array<{ id: string; type: 'sla' | 'grievance' | 'approval' | 'info'; title: string; message: string; timestamp: string; read: boolean }>
}

async function fetchDashboard(): Promise<DashboardData> {
  const r = await fetch('/api/dashboard')
  if (!r.ok) throw new Error('Failed to load inbox')
  return r.json()
}

export function WorkflowInboxView() {
  const t = useAppTranslation('workflow_inbox')
  const { data, isLoading } = useQuery({ queryKey: ['dashboard'], queryFn: fetchDashboard })
  const { selectPayroll, setView } = useUiState()
  const router = useRouter()

  const pendingReviews = data?.reviewTasks.filter((r) => r.status === 'pending') ?? []
  const completedReviews = data?.reviewTasks.filter((r) => r.status !== 'pending') ?? []
  const openGrievances = data?.grievances.filter((g) => !g.resolution) ?? []
  const slaNotifications = data?.notifications.filter((n) => n.type === 'sla') ?? []

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight">{t('title')}</h2>
        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
      </div>

      {/* Top stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={t('stat_pending')} value={pendingReviews.length} icon={Clock} color="amber" />
        <StatCard label={t('stat_completed')} value={completedReviews.length} icon={CheckCircle2} color="emerald" />
        <StatCard label={t('stat_grievances')} value={openGrievances.length} icon={AlertTriangle} color="rose" />
        <StatCard label={t('stat_sla')} value={slaNotifications.length} icon={GitBranch} color="violet" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Pending reviews */}
        <SectionCard title={t('pending_title')} icon={Inbox} description={t('pending_desc')}>
          {pendingReviews.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              <CheckCircle2 className="mx-auto mb-2 h-6 w-6 opacity-40" />
              {t('empty_inbox')}
            </p>
          ) : (
            <ul className="space-y-2">
              {pendingReviews.map((r) => (
                <li key={r.id} className="rounded-md border border-warning bg-warning-soft/50 p-3 dark:border-warning dark:bg-warning-soft/20">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge className="gap-1 bg-warning-soft text-warning-soft-foreground hover:bg-warning-soft">
                        <Clock className="h-2.5 w-2.5" /> {t(`role_labels.${r.role}`, r.role)}
                      </Badge>
                      <span className="text-xs text-muted-foreground">{r.entity_type ?? r.reviewable_type}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">{timeAgo(r.entry_ts)}</span>
                  </div>
                  {((r.entity_type ?? r.reviewable_type) === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL) && (
                    <Button
                      variant="link"
                      size="sm"
                      className="mt-1 h-auto p-0 text-xs text-brand-foreground-strong"
                      onClick={() => { const targetId = r.entity_id ?? r.reviewable_id ?? ''; selectPayroll(targetId); setView('payroll-builder'); router.push(routes.payroll.list()); }}
                    >
                      {t('open_payroll')} <ArrowRight className="h-3 w-3" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        {/* Completed reviews */}
        <SectionCard title={t('completed_title')} icon={CheckCircle2} description={t('completed_desc')}>
          {completedReviews.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t('no_completed')}</p>
          ) : (
            <DataTable
              loading={isLoading}
              columns={[
                { key: 'role', header: t('col_role'), render: (r) => <Badge variant="outline" className="text-xs">{t(`role_labels.${r.role}`, r.role)}</Badge> },
                { key: 'status', header: t('col_decision'), render: (r) => r.status === 'approved' ? (
                  <Badge className="gap-1 bg-success-soft text-success-soft-foreground hover:bg-success-soft"><CheckCircle2 className="h-2.5 w-2.5" /> {t('approved')}</Badge>
                ) : (
                  <Badge variant="destructive" className="gap-1">{t('rejected')}</Badge>
                ) },
                { key: 'decided_by', header: t('col_by'), render: (r) => <span className="text-xs">{r.decided_by ?? '—'}</span> },
                { key: 'decided_at', header: t('col_when'), render: (r) => <span className="text-xs text-muted-foreground">{r.decided_at ? timeAgo(r.decided_at) : '—'}</span> },
              ] as Column<DashboardData['reviewTasks'][0]>[]}
              data={completedReviews}
              getRowId={(r) => r.id}
              pageSize={5}
              searchable={false}
            />
          )}
        </SectionCard>
      </div>

      {/* Grievances + SLA timers */}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title={t('grievances_title')} icon={AlertTriangle} description={t('grievances_desc')}>
          {openGrievances.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t('no_grievances')}</p>
          ) : (
            <ul className="space-y-2">
              {openGrievances.map((g) => (
                <li key={g.id} className="rounded-md border border-destructive bg-destructive-soft/50 p-3 dark:border-destructive dark:bg-destructive-soft/20">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-medium text-destructive-soft-foreground dark:text-destructive-soft-foreground">{g.grievance_code}</span>
                    <Badge variant="outline" className={g.daysRemaining < 3 ? 'border-destructive bg-destructive-soft text-destructive-soft-foreground' : 'border-warning bg-warning-soft text-warning-soft-foreground'}>
                      <Clock className="mr-1 h-2.5 w-2.5" /> {t('days_left', { days: g.daysRemaining })}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm font-medium">{g.complainant_name}</p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{g.description}</p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t('sla_title')} icon={GitBranch} description={t('sla_desc')}>
          {slaNotifications.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t('no_sla')}</p>
          ) : (
            <ul className="space-y-2">
              {slaNotifications.map((n) => {
                const days = Math.ceil((new Date(n.timestamp).getTime() + 21 * 86400000 - Date.now()) / 86400000)
                return (
                  <li key={n.id} className="flex items-start gap-2 rounded-md border border-info bg-info-soft/50 p-3 dark:border-info dark:bg-info-soft/20">
                    <Mail className="mt-0.5 h-4 w-4 shrink-0 text-info-soft-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{n.title}</p>
                      <p className="text-xs text-muted-foreground">{n.message}</p>
                    </div>
                    <Badge variant="outline" className="text-xs">{t('days_left', { days })}</Badge>
                  </li>
                )
              })}
            </ul>
          )}
        </SectionCard>
      </div>

      {/* Active payrolls quick-jump */}
      <SectionCard title={t('payrolls_title')} icon={ShieldCheck} description={t('payrolls_desc')}>
        <DataTable
          loading={isLoading}
          columns={[
            { key: 'payroll_code', header: t('col_code'), sortable: true, render: (r) => <span className="font-mono text-xs font-medium">{r.payroll_code}</span> },
            { key: 'projectName', header: t('col_project'), sortable: true },
            { key: 'state', header: t('col_state'), render: (r) => <StateBadge state={r.state} /> },
            { key: 'landowner_count', header: t('col_landowners'), align: 'right', sortable: true, render: (r) => <span className="tabular-nums">{r.landowner_count}</span> },
            { key: 'entry_ts', header: t('col_created'), render: (r) => <span className="text-xs text-muted-foreground">{timeAgo(r.entry_ts)}</span> },
          ] as Column<DashboardData['payrolls'][0]>[]}
          data={data?.payrolls ?? []}
          getRowId={(r) => r.id}
          onRowClick={(r) => { selectPayroll(r.id); setView('payroll-builder'); router.push(routes.payroll.list()); }}
          pageSize={10}
        />
      </SectionCard>
    </div>
  )
}

function StatCard({ label, value, icon: Icon, color }: {
  label: string
  value: number
  icon: React.ComponentType<{ className?: string }>
  color: 'amber' | 'emerald' | 'rose' | 'violet'
}) {
  const colors = {
    amber: 'bg-warning-soft text-warning-soft-foreground dark:bg-warning-soft dark:text-brand-soft-foreground',
    emerald: 'bg-success-soft text-success-soft-foreground dark:bg-success-soft dark:text-success-soft-foreground',
    rose: 'bg-destructive-soft text-destructive-soft-foreground',
    violet: 'bg-info-soft text-info-soft-foreground',
  }
  return (
    <div className="rounded-lg border border-border/60 bg-card p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
        <div className={`flex h-7 w-7 items-center justify-center rounded-full ${colors[color]}`}>
          <Icon className="h-3.5 w-3.5" />
        </div>
      </div>
      <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  )
}

export default WorkflowInboxView

