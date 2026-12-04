'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { StateBadge } from '@/shared/components/coalrr/StateBadge'
import {
  formatPlotHumanReadable,
  formatMouzaWithJl,
} from '@/shared/utils/plot.utils'
import { MapPin, AlertCircle, CheckCircle2, ShieldAlert, FileText, Clock } from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { UnlockGateStatus, PossessionStatusSummary } from '@/modules/possession/interfaces/IPossessionRepository'

interface PossessionOverviewTabProps {
  proposalId: string
  gateStatus?: UnlockGateStatus | null
  statusSummary?: PossessionStatusSummary | null
}

export function PossessionOverviewTab({
  proposalId,
  gateStatus,
  statusSummary,
}: PossessionOverviewTabProps) {
  const t = useAppTranslation('possession')
  const { data: plotsRes, isLoading: plotsLoading } = useQuery<{ data: any[] }>({
    queryKey: ['possession_plots', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/possession?proposal_id=${proposalId}&action=plots`)
      if (!res.ok) return { data: [] }
      return res.json()
    },
  })

  const plots = plotsRes?.data || []
  return (
    <div className="space-y-6">
      {/* Top 4 KPI Tiles */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-border bg-card shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('ui.overview.kpi_total_plots')}
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight">
              {statusSummary?.total_plots ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-xs text-muted-foreground">{t('ui.overview.kpi_total_plots_desc')}</span>
          </CardContent>
        </Card>

        <Card className="border-border bg-card shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('ui.overview.kpi_possessed')}
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight text-success">
              {statusSummary?.plots_possessed ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-xs text-muted-foreground">
              {statusSummary?.total_plots
                ? `${Math.round(((statusSummary.plots_possessed || 0) / statusSummary.total_plots) * 100)}% complete`
                : '0% complete'}
            </span>
          </CardContent>
        </Card>

        <Card className="border-border bg-card shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('ui.overview.kpi_pending')}
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight text-warning">
              {statusSummary?.plots_pending ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-xs text-muted-foreground">{t('ui.overview.kpi_pending_desc')}</span>
          </CardContent>
        </Card>

        <Card className="border-border bg-card shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('ui.overview.kpi_gate')}
            </CardDescription>
            <CardTitle className="text-lg font-bold tracking-tight flex items-center gap-1.5 pt-1">
              {gateStatus?.can_dispatch ? (
                <span className="text-success flex items-center gap-1">
                  <CheckCircle2 className="h-5 w-5" /> Unlocked
                </span>
              ) : (
                <span className="text-destructive flex items-center gap-1">
                  <ShieldAlert className="h-5 w-5" /> Blocked
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-xs text-muted-foreground">
              {gateStatus?.mode_name || t('ui.overview.kpi_gate_desc')}
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Unlock Gate Detail Card */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <MapPin className="h-4 w-4 text-primary" />
            {t('ui.overview.gate_title')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('ui.overview.gate_card_desc')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="flex items-center justify-between p-3 rounded-lg border border-border/70 bg-muted/30">
              <div className="space-y-0.5">
                <span className="text-xs font-semibold">{t('ui.overview.gate_award')}</span>
                <p className="text-xs text-muted-foreground">M4 Award published by CMD</p>
              </div>
              {gateStatus?.award_published ? (
                <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs ">
                  {t('ui.overview.badge_published')}
                </Badge>
              ) : (
                <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-soft-foreground text-xs ">
                  {t('ui.overview.badge_pending')}
                </Badge>
              )}
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-border/70 bg-muted/30">
              <div className="space-y-0.5">
                <span className="text-xs font-semibold">{t('ui.overview.gate_window')}</span>
                <p className="text-xs text-muted-foreground">{t('ui.overview.gate_window_desc')}</p>
              </div>
              {gateStatus?.window_cleared ? (
                <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs ">
                  {t('ui.overview.badge_window_cleared')}
                </Badge>
              ) : (
                <Badge variant="outline" className="border-warning text-brand-foreground-strong bg-warning-soft text-xs ">
                  {t('ui.overview.badge_window_active')}
                </Badge>
              )}
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-border/70 bg-muted/30">
              <div className="space-y-0.5">
                <span className="text-xs font-semibold">{t('ui.overview.gate_grievances')}</span>
                <p className="text-xs text-muted-foreground">{t('ui.overview.gate_grievance_desc')}</p>
              </div>
              {(gateStatus?.active_grievance_count ?? 0) === 0 ? (
                <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs ">
                  {t('ui.overview.badge_grievances_none')}
                </Badge>
              ) : (
                <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-soft-foreground text-xs ">
                  {t('ui.overview.badge_grievances_open', { count: gateStatus?.active_grievance_count ?? 0 })}
                </Badge>
              )}
            </div>
          </div>

          {gateStatus?.blockers && gateStatus.blockers.length > 0 && (
            <div className="rounded-lg border border-destructive bg-destructive-soft p-3 dark:bg-destructive-soft/30 dark:border-destructive">
              <div className="flex items-center gap-2 text-destructive-soft-foreground dark:text-destructive-soft-foreground font-semibold text-xs">
                <AlertCircle className="h-4 w-4" />
                Dispatch Blockers Detected:
              </div>
              <ul className="mt-1 list-disc list-inside text-xs text-destructive-soft-foreground dark:text-destructive space-y-0.5">
                {gateStatus.blockers.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Embedded Plot Schedule Grid */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" />
            {t('ui.overview.plots_title')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('ui.overview.plots_desc')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 text-muted-foreground font-semibold border-b">
                <tr>
                  <th className="py-2.5 px-3">{t('ui.overview.col_plot_no')}</th>
                  <th className="py-2.5 px-3">{t('ui.overview.col_mouza')}</th>
                  <th className="py-2.5 px-3">{t('ui.overview.col_area')}</th>
                  <th className="py-2.5 px-3">{t('ui.overview.col_status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 font-mono">
                {plots.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-muted-foreground text-xs font-sans">
                      {plotsLoading
                        ? t('ui.overview.plots_loading')
                        : t('ui.overview.plots_empty')}
                    </td>
                  </tr>
                ) : (
                  plots.map((p) => (
                    <tr key={p.schedule_id} className="hover:bg-muted/20">
                      <td className="py-2.5 px-3 font-semibold text-foreground">
                        {formatPlotHumanReadable({ plotNumber: String(p.plot_no) })}
                      </td>
                      <td className="py-2.5 px-3 font-sans text-muted-foreground">
                        {formatMouzaWithJl(p.mouza, p.jl_no)}
                      </td>
                      <td className="py-2.5 px-3 font-semibold">{Number(p.area_acres || 0).toFixed(2)} ac</td>
                      <td className="py-2.5 px-3">
                        <StateBadge
                          state={
                            p.poss_status === 'TAKEN'
                              ? 'TAKEN'
                              : p.poss_status === 'INCOMPLETE'
                              ? t('ui.overview.badge_pending')
                              : t('ui.overview.badge_pending')
                          }
                          size="sm"
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
