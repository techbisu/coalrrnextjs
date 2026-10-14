'use client'

import * as React from 'react'
import { useQueryClient, useMutation, useQuery } from '@tanstack/react-query'
import {
  Layers, Lock, MapPin, Pencil, Trash2, CheckCircle2, AlertCircle, BookmarkCheck,
  Tag, Info, Scale, ShieldCheck
} from 'lucide-react'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { hasRole, hasAnyRole } from '@/core/authorization/utils/auth-user-guards'
import { DataTable } from '@/shared/components/coalrr'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/shared/components/ui/alert-dialog'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { formatNumber } from '@/lib/utils/formatters'
import { ANNEXURE_META, ScheduleDetail, ScheduleItem } from '../../types'
import type { Column } from '@/shared/components/coalrr'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
// eslint-disable-next-line boundaries/element-types -- sanctioned cross-module composition (docs/land-acquisition.md): LA module embeds proposal sections
import { PlotScheduleManager } from '@/modules/proposal/components/PlotScheduleManager'
// eslint-disable-next-line boundaries/element-types -- sanctioned cross-module composition (docs/land-acquisition.md): LA module embeds proposal sections
import { MouzaAbstractSection } from '@/modules/proposal/components/MouzaAbstractSection'
import { isDraftingState } from '@/core/config/module-codes.config'
// eslint-disable-next-line boundaries/element-types -- sanctioned cross-module composition (docs/land-acquisition.md): LA module embeds proposal sections
import { ProposalCostSheetSection } from '@/modules/proposal/components/ProposalCostSheetSection'

// Normalize raw db state (e.g. DRAFTING -> Drafting, SUBMITTED -> UnitSubmitted)
function getNormalizedState(stateStr: string) {
  if (!stateStr) return 'Drafting'
  if (isDraftingState(stateStr)) return 'Drafting'
  if (stateStr === 'SUBMITTED') return 'UnitSubmitted'
  return stateStr
}

export interface AnnexureSummaryData {
  a: { plots: any[]; total_acres: number; plot_count: number }
  b: { plots: any[]; total_acres: number; plot_count: number }
  c: { plots: any[]; total_acres: number; plot_count: number }
  gross_ror_area: number
  invariant: {
    total_b: number
    total_c: number
    sum_b_c: number
    gross_ror: number
    discrepancy: number
    is_valid: boolean
  }
}

/**
 * Client-side Annexure A/B/C summary over schedule items — shared single
 * source for the KPI strip and this tab's live fallback (the server
 * `/annexures` response wins once it arrives).
 */
export function computeAnnexureSummary(items: ScheduleItem[]): AnnexureSummaryData {
  let gross = 0
  let acresA = 0
  let acresB = 0
  let acresC = 0
  let countA = 0
  let countB = 0
  let countC = 0

  for (const it of items) {
    if (!it.is_active) continue
    const T = Number(it.total_ror_area || Number(it.area_acres || 0))
    const P = Number(it.previously_purchased_area || 0)
    const avail = Math.max(0, T - P)
    const state = it.annexure_state || (P === 0 ? 'A' : P === T ? 'B' : 'C')

    gross += T
    if (state === 'A') {
      acresA += T
      acresC += T
      countA += 1
      countC += 1
    } else if (state === 'B') {
      acresB += P
      countB += 1
    } else if (state === 'C') {
      acresB += P
      acresC += avail
      countB += 1
      countC += 1
    }
  }

  const b = Number(acresB.toFixed(4))
  const c = Number(acresC.toFixed(4))
  const g = Number(gross.toFixed(4))
  const discrepancy = Number(Math.abs((b + c) - g).toFixed(4))

  return {
    gross_ror_area: g,
    a: { plots: [], total_acres: Number(acresA.toFixed(4)), plot_count: countA },
    b: { plots: [], total_acres: b, plot_count: countB },
    c: { plots: [], total_acres: c, plot_count: countC },
    invariant: {
      total_b: b,
      total_c: c,
      sum_b_c: Number((b + c).toFixed(4)),
      gross_ror: g,
      discrepancy,
      is_valid: discrepancy <= 0.0001,
    },
  }
}

// ─── Tab 1: Plots & Annexures ────────────────────────────────────────────
export function ProposalPlotsTab({
  schedule, onChanged, costSheetFirst = false,
}: {
  schedule: ScheduleDetail
  onChanged: () => void
  /** True while the calculation-sheet submission is the pending DATA work. */
  costSheetFirst?: boolean
}) {
  const qc = useQueryClient()
  const { user } = useAuth()
  const t = useAppTranslation('land_acquisition')
  const rawStatus = (schedule as any).overall_status || schedule.state || ''
  const normalizedState = getNormalizedState(rawStatus)
  const isLimitBreached = rawStatus === 'LimitBreached' || schedule.state === 'LimitBreached' || Boolean((schedule as any).is_limit_breached)
  const isDrafting = (isDraftingState(rawStatus) || isDraftingState(schedule.state) || isLimitBreached) && (!schedule.plots_locked || isLimitBreached)
  const isLocked = schedule.plots_locked && !isLimitBreached

  // Permission logic
  const hasGrievances = (schedule as any).grievances?.some((g: any) => !g.resolution)
  const isAGM = hasRole(user, 'area_gm')
  const canEdit = isDrafting || (hasGrievances && isAGM)

  // Amendment A6: Prior purchase tagging allowed during CrossCollieryVerification or Drafting
  const canTagPriorPurchase = isDrafting ||
    normalizedState === 'CrossCollieryVerification' ||
    normalizedState === 'UnitSubmitted' ||
    Boolean(schedule.adjacent_colliery) ||
    hasAnyRole(user, ['adjacent', 'surveyor', 'admin', 'Super Administrator'])

  const [editPlotId, setEditPlotId] = React.useState<string | null>(null)
  const [activeTab, setActiveTab] = React.useState<'ALL' | 'A' | 'B' | 'C'>('ALL')
  const [taggingPlot, setTaggingPlot] = React.useState<ScheduleItem | null>(null)

  // Single annexure filter: the A/B/C cards are the only filter control now.
  const toggleFilter = (tab: 'A' | 'B' | 'C') => setActiveTab(activeTab === tab ? 'ALL' : tab)
  const onCardKeyDown = (e: React.KeyboardEvent, tab: 'A' | 'B' | 'C') => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      toggleFilter(tab)
    }
  }

  // Fetch verified Annexure Statement Summary (SSOT from PriorPurchaseResolutionService)
  const { data: annexureRes, isLoading: isAnnexuresLoading } = useQuery<AnnexureSummaryData | null>({
    queryKey: ['annexures', schedule.id],
    queryFn: async (): Promise<AnnexureSummaryData | null> => {
      const r = await fetch(`/api/proposals/${schedule.id}/annexures`)
      if (!r.ok) return null
      const json = await r.json()
      return json.data as AnnexureSummaryData
    },
    staleTime: 10000,
  })

  const deleteItem = useMutation({
    mutationFn: async (plot_id: string) => {
      const r = await fetch(`/api/proposals/${schedule.id}/plots/${plot_id}`, { method: 'DELETE' })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error ?? 'Failed to remove plot')
      return data
    },
    onSuccess: () => {
      toast.success(t('plots.removed_toast'))
      qc.invalidateQueries({ queryKey: ['annexures', schedule.id] })
      onChanged()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  // Live fallback summary if API is still loading
  const liveSummary = React.useMemo(() => computeAnnexureSummary(schedule.items), [schedule.items])

  const summary: AnnexureSummaryData = annexureRes || liveSummary

  // Items to display based on activeTab
  const displayedItems = React.useMemo(() => {
    if (activeTab === 'ALL') return schedule.items
    return schedule.items.filter((it) => {
      const T = Number(it.total_ror_area || Number(it.area_acres || 0))
      const P = Number(it.previously_purchased_area || 0)
      const state = it.annexure_state || (P === 0 ? 'A' : P === T ? 'B' : 'C')

      if (activeTab === 'A') return state === 'A'
      if (activeTab === 'B') return state === 'B' || state === 'C' // Partial plots appear in B
      if (activeTab === 'C') return state === 'A' || state === 'C' // Clear & partial plots appear in C
      return true
    })
  }, [schedule.items, activeTab])

  const columns: Column<ScheduleItem>[] = [
    {
      key: 'plot_number',
      header: t('plots.col_plot'),
      sortable: true,
      render: (r) => {
        const cleanPlot = (r.plot_number || '').replace(/^(LR\s+LR\s*)/i, 'LR ')
        return (
          <div className="flex flex-col gap-0.5 py-1 min-w-[140px]">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-bold text-foreground">{cleanPlot}</span>
              {r.opt_plot_number && (
                <Badge variant="outline" className="font-mono text-xs text-muted-foreground">
                  {t('plots.prev_plot', { no: r.opt_plot_number })}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground flex items-center gap-1 truncate font-medium">
              <MapPin className="h-3 w-3 text-warning shrink-0" />
              <span>{r.mouza}{r.jl_no ? ` (JL: ${r.jl_no})` : ''}</span>
            </p>
          </div>
        )
      },
    },
    {
      key: 'total_ror_area',
      header: t('plots.col_gross'),
      align: 'right',
      sortable: true,
      render: (r) => {
        const T = Number(r.total_ror_area || Number(r.area_acres || 0))
        return (
          <div className="flex flex-col items-end py-1 font-mono text-xs">
            <span className="font-bold text-foreground">{formatNumber(T, 4)} Ac</span>
            <span className="text-xs text-muted-foreground">{t('plots.sub_total_ror')}</span>
          </div>
        )
      },
    },
    {
      key: 'previously_purchased_area',
      header: t('plots.col_prior'),
      align: 'right',
      sortable: true,
      render: (r) => {
        const P = Number(r.previously_purchased_area || 0)
        return (
          <div className="flex flex-col items-end py-1 font-mono text-xs">
            <span className={cn('font-semibold', P > 0 ? 'text-destructive font-bold' : 'text-muted-foreground')}>
              {formatNumber(P, 4)} Ac
            </span>
            {P > 0 && (
              <span className="text-xs text-destructive/80 font-sans uppercase tracking-wider">
                {t('plots.sub_excluded')}
              </span>
            )}
          </div>
        )
      },
    },
    {
      key: 'available_area',
      header: t('plots.col_net'),
      align: 'right',
      sortable: true,
      render: (r) => {
        const T = Number(r.total_ror_area || Number(r.area_acres || 0))
        const P = Number(r.previously_purchased_area || 0)
        const avail = Math.max(0, T - P)
        return (
          <div className="flex flex-col items-end py-1 font-mono text-xs">
            <span className={cn('font-bold', avail > 0 ? 'text-success-soft-foreground dark:text-success' : 'text-muted-foreground')}>
              {formatNumber(avail, 4)} Ac
            </span>
            <span className="text-xs text-muted-foreground">{t('plots.sub_annexure_c')}</span>
          </div>
        )
      },
    },
    {
      key: 'land_type',
      header: t('plots.col_land'),
      render: (r) => {
        if (r.land_types_breakdown && r.land_types_breakdown.length > 0) {
          return (
            <div className="flex flex-col gap-1 py-1 min-w-[180px]">
              {r.land_types_breakdown.map((bt, idx) => (
                <div key={idx} className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-foreground">{bt.primary_name}</span>
                    <span className="font-mono text-xs font-bold text-foreground">{formatNumber(bt.primary_area, 4)} Ac</span>
                  </div>
                  {bt.use_purpose && (
                    <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground">
                      {t('plots.purpose')}: {bt.use_purpose}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )
        }
        return <span className="text-xs font-semibold text-foreground">{r.land_type}</span>
      },
    },
    {
      key: 'annexure_state',
      header: t('plots.col_state'),
      align: 'center',
      render: (r) => {
        const T = Number(r.total_ror_area || Number(r.area_acres || 0))
        const P = Number(r.previously_purchased_area || 0)
        const state = r.annexure_state || (P === 0 ? 'A' : P === T ? 'B' : 'C')

        const stateConfig = {
          A: { badge: 'bg-success-soft text-success-soft-foreground border-success/40', label: t('plots.state_a') },
          B: { badge: 'bg-destructive-soft text-destructive-soft-foreground border-destructive/40', label: t('plots.state_b') },
          C: { badge: 'bg-info-soft text-info-soft-foreground border-info/40', label: t('plots.state_c') },
        }[state]

        return (
          <div className="flex flex-col items-center gap-1">
            <Badge variant="outline" className={cn('text-xs font-mono font-bold tracking-wide border', stateConfig.badge)}>
              {stateConfig.label}
            </Badge>
            {state === 'C' && (
              <span className="text-xs text-muted-foreground font-mono">
                {t('plots.state_c_note', { excluded: formatNumber(P, 2), acq: formatNumber(T - P, 2) })}
              </span>
            )}
          </div>
        )
      },
    },
    {
      key: 'actions' as keyof ScheduleItem,
      header: t('plots.col_actions'),
      align: 'right',
      render: (r: ScheduleItem) => (
        <div className="flex items-center justify-end gap-1">
          {canTagPriorPurchase && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setTaggingPlot(r)}
              className="h-9 gap-1.5 px-2.5 text-xs text-foreground hover:bg-muted"
              title={t('plots.tag_title')}
            >
              <Tag className="h-3.5 w-3.5 text-info" />
              <span>{t('plots.tag_p')}</span>
            </Button>
          )}

          {canEdit ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEditPlotId(r.plot_id || r.id)}
                className="h-9 w-9 p-0 text-info hover:bg-info-soft dark:hover:bg-info/40"
                title={t('plots.edit_title')}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                className="h-9 w-9 p-0 text-destructive hover:bg-destructive-soft dark:hover:bg-destructive-soft950/40"
                title={t('plots.remove_title')}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t('plots.remove_confirm_title', { plot: r.plot_number })}</AlertDialogTitle>
                    <AlertDialogDescription>
                      {t('plots.remove_confirm_desc', { plot: r.plot_number, code: schedule.schedule_code })}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t('plots.cancel')}</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => deleteItem.mutate(r.plot_id || r.id)}
                      className="bg-destructive hover:bg-destructive/90 text-white"
                    >
                      {t('plots.remove_confirm_btn')}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          ) : (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex items-center gap-1">
                    <Button variant="ghost" size="sm" disabled className="h-9 w-9 p-0 opacity-40 cursor-not-allowed">
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="sm" disabled className="h-9 w-9 p-0 opacity-40 cursor-not-allowed">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  {t('plots.locked_tooltip')}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      {/* ─── Three Statement Cards (Annexure A, B, C) ────────────────────── */}
      <div className="grid gap-3 sm:grid-cols-3">
        {/* Annexure A Card */}
        <div
          role="button"
          tabIndex={0}
          aria-pressed={activeTab === 'A'}
          onClick={() => toggleFilter('A')}
          onKeyDown={(e) => onCardKeyDown(e, 'A')}
          className={cn(
            'cursor-pointer rounded-lg border p-3 transition-all hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring',
            'border-success/40 bg-success-soft/20 text-success-soft-foreground dark:bg-success-soft/10',
            activeTab === 'A' && 'ring-2 ring-success'
          )}
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="border-success/60 bg-success/20 font-bold text-xs">
                  ANX A
                </Badge>
                <p className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('plots.card_a_head')}
                </p>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {t('annexures.statement_a_desc')}
              </p>
            </div>
            <span className="font-mono text-xl font-extrabold text-foreground tabular-nums">
              {summary.a.plot_count}
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between border-t border-success/20 pt-2 font-mono text-xs">
            <span className="text-muted-foreground">{t('plots.card_a_foot')}</span>
            <span className="text-sm font-bold text-foreground">{formatNumber(summary.a.total_acres, 4)} Ac</span>
          </div>
        </div>

        {/* Annexure B Card */}
        <div
          role="button"
          tabIndex={0}
          aria-pressed={activeTab === 'B'}
          onClick={() => toggleFilter('B')}
          onKeyDown={(e) => onCardKeyDown(e, 'B')}
          className={cn(
            'cursor-pointer rounded-lg border p-3 transition-all hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring',
            'border-destructive/40 bg-destructive-soft/20 text-destructive-soft-foreground dark:bg-destructive-soft/10',
            activeTab === 'B' && 'ring-2 ring-destructive'
          )}
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="border-destructive/60 bg-destructive/20 font-bold text-xs">
                  ANX B
                </Badge>
                <p className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('plots.card_b_head')}
                </p>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {t('annexures.statement_b_desc')}
              </p>
            </div>
            <span className="font-mono text-xl font-extrabold text-foreground tabular-nums">
              {summary.b.plot_count}
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between border-t border-destructive/20 pt-2 font-mono text-xs">
            <span className="text-muted-foreground">{t('plots.card_b_foot')}</span>
            <span className="text-sm font-bold text-destructive font-mono">{formatNumber(summary.b.total_acres, 4)} Ac</span>
          </div>
        </div>

        {/* Annexure C Card */}
        <div
          role="button"
          tabIndex={0}
          aria-pressed={activeTab === 'C'}
          onClick={() => toggleFilter('C')}
          onKeyDown={(e) => onCardKeyDown(e, 'C')}
          className={cn(
            'cursor-pointer rounded-lg border p-3 transition-all hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring',
            'border-info/40 bg-info-soft/20 text-info-soft-foreground dark:bg-info-soft/10',
            activeTab === 'C' && 'ring-2 ring-info'
          )}
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="border-info/60 bg-info/20 font-bold text-xs">
                  ANX C
                </Badge>
                <p className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('plots.card_c_head')}
                </p>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {t('annexures.statement_c_desc')}
              </p>
            </div>
            <span className="font-mono text-xl font-extrabold text-foreground tabular-nums">
              {summary.c.plot_count}
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between border-t border-info/20 pt-2 font-mono text-xs">
            <span className="text-muted-foreground">{t('plots.card_c_foot')}</span>
            <span className="text-sm font-bold text-info font-mono">{formatNumber(summary.c.total_acres, 4)} Ac</span>
          </div>
        </div>
      </div>

      {/* ─── Golden Invariant Verification Strip ───────────────────────── */}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-xs font-mono',
          summary.invariant.is_valid
            ? 'border-success/40 bg-success-soft/10 text-success-soft-foreground'
            : 'border-destructive/40 bg-destructive-soft/10 text-destructive-soft-foreground'
        )}
      >
        <div className="flex items-center gap-2">
          {summary.invariant.is_valid ? (
            <CheckCircle2 className="h-4 w-4 text-success shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-destructive shrink-0" />
          )}
          <span className="font-bold text-foreground font-sans">
            {t('plots.invariant_label')}
          </span>
          <span className="text-muted-foreground font-mono">
            Total B ({formatNumber(summary.invariant.total_b, 4)} Ac) + Total C ({formatNumber(summary.invariant.total_c, 4)} Ac) = Gross RoR ({formatNumber(summary.invariant.gross_ror, 4)} Ac)
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Badge
            variant={summary.invariant.is_valid ? 'outline' : 'destructive'}
            className="text-xs font-mono font-bold"
          >
            {summary.invariant.is_valid
              ? t('plots.invariant_ok')
              : t('plots.invariant_err', { delta: formatNumber(summary.invariant.discrepancy, 4) })}
          </Badge>
        </div>
      </div>

      {/* Cost sheet first while its submission is the pending stage task */}
      {costSheetFirst && (
        <div id="cost-sheet-anchor" className="scroll-mt-24">
          <ProposalCostSheetSection proposalId={schedule.id} readOnly={!isDrafting} />
        </div>
      )}

      {/* Mouza-Wise Land Abstract Section */}
      <MouzaAbstractSection proposalId={schedule.id} />

      {/* ─── Plots Data Table Section ──────────────────────────────────── */}
      <div className="space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-border/40">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Layers className="h-4 w-4 text-info dark:text-info" /> {t('plots.section_title')}
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              {isDrafting && !isLocked
                ? t('plots.subtitle_editable', {
                    count: schedule.items.length,
                    gross: formatNumber(summary.gross_ror_area, 4),
                    net: formatNumber(summary.c.total_acres, 4),
                  })
                : isLocked
                ? t('plots.subtitle_locked', {
                    count: schedule.items.length,
                    net: formatNumber(summary.c.total_acres, 4),
                  })
                : t('plots.subtitle_readonly', { state: schedule.state })}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <PlotScheduleManager
              proposalId={schedule.id}
              isDrafting={isDrafting && !isLocked}
              projectStateLgd={schedule.project_state_lgd}
              projectMouzas={schedule.projectMouzas}
              editPlotId={editPlotId}
              setEditPlotId={setEditPlotId}
              onChanged={() => {
                qc.invalidateQueries({ queryKey: ['annexures', schedule.id] })
                onChanged()
              }}
            />
          </div>
        </div>

        {/* Locked banner */}
        {isLocked && (
          <div className="flex items-center gap-2.5 p-3 rounded-lg bg-success-soft border border-success text-success-soft-foreground text-xs dark:bg-success-soft/30 dark:border-success dark:text-success-soft-foreground">
            <Lock className="h-4 w-4 shrink-0 text-success" />
            <div>
              <span className="font-semibold">{t('plots.lock_title')}</span>
              <span className="ml-1 text-muted-foreground">
                {' '}{t('plots.lock_desc', {
                  count: schedule.items.length,
                  net: formatNumber(summary.c.total_acres, 4),
                })}
              </span>
            </div>
          </div>
        )}

        {activeTab !== 'ALL' && (
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" className="h-9 text-xs font-semibold text-brand" onClick={() => setActiveTab('ALL')}>
              {t('plots.show_all')}
            </Button>
          </div>
        )}

        <DataTable
          columns={columns}
          data={displayedItems}
          getRowId={(r) => r.id}
          pageSize={10}
          showRecordCount={true}
          emptyMessage={t('plots.empty')}
        />
      </div>

      {/* ─── Cost sheet after the table when it is not the pending task ──── */}
      {!costSheetFirst && (
        <div id="cost-sheet-anchor" className="scroll-mt-24">
          <ProposalCostSheetSection proposalId={schedule.id} readOnly={!isDrafting} />
        </div>
      )}

      {/* ─── Prior Purchase Tagging Dialog (Amendment A6) ─────────────── */}
      <PriorPurchaseTagDialog
        isOpen={Boolean(taggingPlot)}
        plot={taggingPlot}
        proposalId={schedule.id}
        onClose={() => setTaggingPlot(null)}
        onSaved={() => {
          qc.invalidateQueries({ queryKey: ['annexures', schedule.id] })
          qc.invalidateQueries({ queryKey: ['schedules', schedule.id] })
          qc.invalidateQueries({ queryKey: ['schedule', schedule.id] })
          qc.invalidateQueries({ queryKey: ['mouza-abstract', schedule.id] })
          onChanged()
        }}
      />
    </div>
  )
}

// ─── Prior Purchase Tagging Modal (Adjacent Colliery Attestation) ────────
function PriorPurchaseTagDialog({
  isOpen,
  plot,
  proposalId,
  onClose,
  onSaved,
}: {
  isOpen: boolean
  plot: ScheduleItem | null
  proposalId: string
  onClose: () => void
  onSaved: () => void
}) {
  const t = useAppTranslation('land_acquisition')
  const [purchasedArea, setPurchasedArea] = React.useState<string>('')
  const [sourceMine, setSourceMine] = React.useState<string>('')
  const [remarks, setRemarks] = React.useState<string>('')

  React.useEffect(() => {
    if (plot) {
      setPurchasedArea(plot.previously_purchased_area ? String(plot.previously_purchased_area) : '')
      setSourceMine('')
      setRemarks('')
    }
  }, [plot])

  const tagMutation = useMutation({
    mutationFn: async (payload: { previously_purchased_area: number; source_mine?: string; remarks?: string }) => {
      if (!plot) return
      const plotRef = plot.plot_number || plot.plot_id || plot.id
      const res = await fetch(`/api/proposals/${proposalId}/plots/${encodeURIComponent(plotRef)}/prior-purchase`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to tag prior purchase')
      return data
    },
    onSuccess: (data) => {
      toast.success(t('plots.tag_success'), {
        description: t('plots.tag_success_desc', {
          state: data.data?.annexure_state || '—',
          net: formatNumber(data.data?.available_area, 4),
        }),
      })
      onClose()
      onSaved()
    },
    onError: (err: any) => {
      toast.error(t('plots.tag_fail'), { description: err.message })
    },
  })

  if (!plot) return null

  const T = Number(plot.total_ror_area || Number(plot.area_acres || 0))
  const P = Number(purchasedArea) || 0
  const isOutOfRange = P < 0 || P > T
  const netAcq = Math.max(0, T - P)
  const predictedState = P === 0 ? 'A' : P === T ? 'B' : 'C'

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (isOutOfRange) {
      toast.error(t('plots.range_toast', { max: formatNumber(T, 4) }))
      return
    }
    tagMutation.mutate({
      previously_purchased_area: P,
      source_mine: sourceMine.trim() || undefined,
      remarks: remarks.trim() || undefined,
    })
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[480px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <Tag className="h-4 w-4 text-info" /> {t('plots.tag_title')}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t('plots.tag_desc', { plot: plot.plot_number, mouza: plot.mouza })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4 text-xs">
            {/* Plot Specs Reference Card */}
            <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/40 p-3 font-mono">
              <div>
                <span className="text-muted-foreground block text-xs">{t('plots.plot_number')}</span>
                <span className="font-bold text-foreground text-sm">{plot.plot_number}</span>
              </div>
              <div className="text-right">
                <span className="text-muted-foreground block text-xs">{t('plots.gross_ror_label')}</span>
                <span className="font-bold text-foreground text-sm">{formatNumber(T, 4)} Ac</span>
              </div>
            </div>

            {/* Prior Purchased Area Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="purchased_area" className="text-xs font-semibold">
                  {t('plots.p_label')}
                </Label>
                <span className="text-xs text-muted-foreground font-mono">
                  {t('plots.max_acres', { max: formatNumber(T, 4) })}
                </span>
              </div>
              <Input
                id="purchased_area"
                type="number"
                step="0.0001"
                min="0"
                max={T}
                value={purchasedArea}
                onChange={(e) => setPurchasedArea(e.target.value)}
                placeholder="0.0000"
                className="font-mono text-sm"
                required
              />
              {isOutOfRange && (
                <p className="text-xs text-destructive font-semibold">
                  {t('plots.range_error', { max: formatNumber(T, 4) })}
                </p>
              )}
            </div>

            {/* Derived Preview Card */}
            <div className="rounded-lg border border-border/80 bg-background/50 p-3 space-y-2">
              <div className="flex items-center justify-between font-mono">
                <span className="text-muted-foreground">{t('plots.derived_net')}</span>
                <span className="font-bold text-foreground">{formatNumber(netAcq, 4)} Ac</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t('plots.resulting_class')}</span>
                <Badge
                  variant="outline"
                  className={cn(
                    'font-mono font-bold text-xs',
                    predictedState === 'A'
                      ? 'bg-success-soft text-success-soft-foreground border-success/40'
                      : predictedState === 'B'
                      ? 'bg-destructive-soft text-destructive-soft-foreground border-destructive/40'
                      : 'bg-info-soft text-info-soft-foreground border-info/40'
                  )}
                >
                  Annexure {predictedState}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground pt-1 border-t">
                {predictedState === 'A' && t('plots.note_a')}
                {predictedState === 'B' && t('plots.note_b')}
                {predictedState === 'C' && t('plots.note_c', { p: formatNumber(P, 4), net: formatNumber(netAcq, 4) })}
              </p>
            </div>

            {/* Source Colliery / Mine */}
            <div className="space-y-1.5">
              <Label htmlFor="source_mine" className="text-xs font-semibold">
                {t('plots.source_mine')}
              </Label>
              <Input
                id="source_mine"
                value={sourceMine}
                onChange={(e) => setSourceMine(e.target.value)}
                placeholder={t('plots.source_ph')}
                className="text-xs"
              />
            </div>

            {/* Remarks / Deed Reference */}
            <div className="space-y-1.5">
              <Label htmlFor="remarks" className="text-xs font-semibold">
                {t('plots.remarks')}
              </Label>
              <Textarea
                id="remarks"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder={t('plots.remarks_ph')}
                rows={2}
                className="text-xs resize-none"
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={tagMutation.isPending}>
              {t('plots.cancel')}
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={tagMutation.isPending || isOutOfRange}
              className="gap-1.5"
            >
              <ShieldCheck className="h-4 w-4" />
              {tagMutation.isPending ? t('plots.attest_pending') : t('plots.attest_btn')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
