'use client'

import * as React from 'react'
import { useQueryClient, useMutation, useQuery } from '@tanstack/react-query'
import {
  Layers, Lock, MapPin, Pencil, Trash2, CheckCircle2, AlertCircle, BookmarkCheck,
  Tag, Info, Scale, ShieldCheck, Eye
} from 'lucide-react'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { hasRole, hasAnyRole } from '@/core/authorization/utils/auth-user-guards'
import { UniversalDataTable, type UniversalColumn } from '@/shared/components/coalrr'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Card, CardContent } from '@/shared/components/ui/card'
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
import {
  formatPlotHumanReadable,
  formatKhatianHumanReadable,
  formatMouzaWithJl,
} from '@/shared/utils/plot.utils'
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
  open,
  onOpenChange,
}: {
  schedule: ScheduleDetail
  onChanged: () => void
  costSheetFirst?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const qc = useQueryClient()
  const { user } = useAuth()
  const t = useAppTranslation('land_acquisition')
  const state = schedule.state || schedule.overall_status || ''
  const normalizedState = getNormalizedState(state)
  const isEditable = isDraftingState(state)
  const isLocked = !isEditable

  // Permission logic
  const hasGrievances = (schedule as any).grievances?.some((g: any) => !g.resolution)
  const isAGM = user ? hasRole(user, 'area_gm') : false
  const canEdit = isEditable || (hasGrievances && isAGM)

  // Amendment A6: Prior purchase tagging allowed during CrossCollieryVerification or Drafting
  const canTagPriorPurchase = isEditable ||
    normalizedState === 'CrossCollieryVerification' ||
    normalizedState === 'UnitSubmitted' ||
    Boolean(schedule.adjacent_colliery) ||
    hasAnyRole(user, ['adjacent', 'adjacent_colliery', 'surveyor', 'admin', 'Super Administrator'])

  const [editPlotId, setEditPlotId] = React.useState<string | null>(null)
  const [viewPlotOpen, setViewPlotOpen] = React.useState(false)
  const [viewPlotData, setViewPlotData] = React.useState<ScheduleItem | null>(null)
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

  const columns: UniversalColumn<ScheduleItem>[] = [
    {
      key: 'plot_number',
      header: t('plots.col_plot', 'Plot No. & Mouza'),
      weight: 2.2,
      sortable: true,
      render: (r) => {
        const displayPlot = formatPlotHumanReadable({
          plotNumber: r.plot_number,
          plotTy: (r as any).plot_ty,
          bataNo: (r as any).bata_no,
        })
        const mouzaDisplay = formatMouzaWithJl(r.mouza, r.jl_no)
        return (
          <div className="flex flex-col gap-0.5 py-1 min-w-[140px]">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-xs font-bold text-foreground">{displayPlot}</span>
              {r.opt_plot_number && (
                <Badge variant="outline" className="font-mono text-[10px] w-fit text-muted-foreground px-1 py-0">
                  {t('plots.prev_plot', { no: r.opt_plot_number })}
                </Badge>
              )}
            </div>
            {mouzaDisplay && mouzaDisplay !== '—' && (
              <p className="text-xs text-muted-foreground flex items-center gap-1 truncate font-medium">
                <MapPin className="h-3 w-3 text-warning shrink-0" />
                <span>{mouzaDisplay}</span>
              </p>
            )}
          </div>
        )
      },
    },
    {
      key: 'land_type',
      header: t('plots.col_land'),
      weight: 2.2,
      render: (r) => {
        if (r.land_types_breakdown && r.land_types_breakdown.length > 0) {
          return (
            <div className="flex flex-col gap-1 py-1 min-w-[140px]">
              {r.land_types_breakdown.map((bt, idx) => (
                <div key={idx} className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-foreground">{bt.primary_name}</span>
                    <span className="font-mono text-xs font-bold text-foreground">{formatNumber(bt.primary_area, 4)} Ac</span>
                  </div>
                  {bt.use_purpose && (
                    <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                      {t('plots.purpose')}: {bt.use_purpose}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )
        }
        return <span className="text-xs font-semibold text-foreground">{r.land_type || '—'}</span>
      },
    },
    {
      key: 'total_ror_area',
      header: t('plots.col_gross'),
      weight: 1.4,
      align: 'right',
      sortable: true,
      render: (r) => {
        const T = Number(r.total_ror_area || Number(r.area_acres || 0))
        return (
          <div className="flex flex-col items-end py-1 font-mono text-xs">
            <span className="font-bold text-foreground">{formatNumber(T, 4)} Ac</span>
            <span className="text-[10px] text-muted-foreground">{t('plots.sub_total_ror')}</span>
          </div>
        )
      },
    },
    {
      key: 'previously_purchased_area',
      header: t('plots.col_prior'),
      weight: 1.4,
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
              <span className="text-[10px] text-destructive/80 font-sans uppercase tracking-wider font-semibold">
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
      weight: 1.4,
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
            <span className="text-[10px] text-muted-foreground">{t('plots.sub_annexure_c')}</span>
          </div>
        )
      },
    },
    {
      key: 'annexure_state',
      header: t('plots.col_state'),
      weight: 1.4,
      align: 'center',
      hidden: false,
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
              <span className="text-[10px] text-muted-foreground font-mono">
                {t('plots.state_c_note', { excluded: formatNumber(P, 2), acq: formatNumber(T - P, 2) })}
              </span>
            )}
          </div>
        )
      },
    },
  ]

  const plotActionRenderer = (row: ScheduleItem) => (
    <div className="flex items-center justify-end gap-1">
      {canTagPriorPurchase && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setTaggingPlot(row)}
          className="h-8 gap-1.5 px-2 text-xs text-foreground hover:bg-muted"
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
            onClick={() => setEditPlotId(row.plot_id || row.id)}
            className="h-8 w-8 p-0 text-info hover:bg-info-soft dark:hover:bg-info/40"
            title={t('plots.edit_title')}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 text-destructive hover:bg-destructive-soft dark:hover:bg-destructive/20"
                title={t('plots.remove_title')}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t('plots.remove_confirm_title', { plot: row.plot_number })}</AlertDialogTitle>
                <AlertDialogDescription>
                  {t('plots.remove_confirm_desc', { plot: row.plot_number, code: schedule.schedule_code })}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('plots.cancel')}</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => deleteItem.mutate(row.plot_id || row.id)}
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
                <Button variant="ghost" size="sm" disabled className="h-8 w-8 p-0 opacity-40 cursor-not-allowed">
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button variant="ghost" size="sm" disabled className="h-8 w-8 p-0 opacity-40 cursor-not-allowed">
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
  )

  const plotViewRenderer = (row: ScheduleItem) => (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => {
        setViewPlotData(row)
        setViewPlotOpen(true)
      }}
      className="h-8 w-8 p-0 text-brand hover:bg-brand/50"
      title={t('plots.view_title', 'View Plot Details')}
    >
      <Eye className="h-3.5 w-3.5" />
    </Button>
  )

  return (
    <div className="space-y-4">
      {/* ─── Golden Invariant Verification Bar (BR-9 Compliance) ───────────────────────── */}
      <div
        className={cn(
          'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs',
          summary.invariant.is_valid
            ? 'border-success/40 bg-success-soft/15 dark:bg-success-soft/10 text-foreground'
            : 'border-destructive/40 bg-destructive-soft/15 dark:bg-destructive-soft/10 text-foreground'
        )}
      >
        <div className="flex items-center gap-2 flex-wrap">
          {summary.invariant.is_valid ? (
            <CheckCircle2 className="h-4 w-4 text-success shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-destructive shrink-0" />
          )}
          <span className="font-semibold text-foreground">
            {t('plots.invariant_label', 'BR-9 Golden Invariant')}:
          </span>
          <span className="font-mono text-xs text-muted-foreground">
            Statement B ({formatNumber(summary.invariant.total_b, 4)} Ac) + Statement C ({formatNumber(summary.invariant.total_c, 4)} Ac) &equiv; Gross ({formatNumber(summary.invariant.gross_ror, 4)} Ac)
          </span>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <Badge
            variant={summary.invariant.is_valid ? 'outline' : 'destructive'}
            className={cn(
              'text-xs font-mono font-bold px-2 py-0.5',
              summary.invariant.is_valid ? 'border-success text-success bg-success-soft/20 dark:bg-success/20' : ''
            )}
          >
            {summary.invariant.is_valid
              ? t('plots.invariant_ok', 'VERIFIED (B + C ≡ T)')
              : t('plots.invariant_err', { delta: formatNumber(summary.invariant.discrepancy, 4) })}
          </Badge>
        </div>
      </div>

      {/* ─── Rich Interactive 3-Card Annexure Metric Boxes ─────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5" role="tablist" aria-label="Statement Filter">
        {/* Statement A Card */}
        <div
          role="tab"
          aria-selected={activeTab === 'A'}
          aria-label={`Statement A (${summary.a.plot_count})`}
          tabIndex={0}
          onClick={() => toggleFilter('A')}
          onKeyDown={(e) => onCardKeyDown(e, 'A')}
          className={cn(
            'group relative flex flex-col justify-between p-4 rounded-xl border transition-all cursor-pointer select-none',
            activeTab === 'A'
              ? 'border-success ring-2 ring-success/60 bg-success-soft/20 dark:bg-success-soft/10 shadow-sm'
              : 'border-border/70 bg-card hover:border-success/50 hover:bg-muted/30'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold font-mono border border-success/40 bg-success-soft text-success-soft-foreground">
                Statement A
              </span>
              <span className="text-xs font-semibold text-foreground">Total Proposed Area</span>
            </div>
            {activeTab === 'A' && (
              <Badge variant="outline" className="text-[10px] h-4 px-1.5 border-success text-success bg-success-soft/30 font-semibold">
                Filtered
              </Badge>
            )}
          </div>
          <div className="my-3">
            <div className="text-2xl font-extrabold font-mono text-foreground tracking-tight">
              {formatNumber(summary.a.total_acres, 4)} <span className="text-xs font-sans text-muted-foreground font-normal">Ac</span>
            </div>
            <div className="text-xs font-medium text-muted-foreground mt-0.5">
              {summary.a.plot_count} {summary.a.plot_count === 1 ? 'Plot' : 'Plots'} Surveyed
            </div>
          </div>
          <div className="text-[11px] text-muted-foreground pt-2 border-t border-border/50">
            Gross cadastral schedule prior to deduplication
          </div>
        </div>

        {/* Statement B Card */}
        <div
          role="tab"
          aria-selected={activeTab === 'B'}
          aria-label={`Statement B (${summary.b.plot_count})`}
          tabIndex={0}
          onClick={() => toggleFilter('B')}
          onKeyDown={(e) => onCardKeyDown(e, 'B')}
          className={cn(
            'group relative flex flex-col justify-between p-4 rounded-xl border transition-all cursor-pointer select-none',
            activeTab === 'B'
              ? 'border-destructive ring-2 ring-destructive/60 bg-destructive-soft/20 dark:bg-destructive-soft/10 shadow-sm'
              : 'border-border/70 bg-card hover:border-destructive/50 hover:bg-muted/30'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold font-mono border border-destructive/40 bg-destructive-soft text-destructive-soft-foreground">
                Statement B
              </span>
              <span className="text-xs font-semibold text-foreground">Already Acquired / Excluded</span>
            </div>
            {activeTab === 'B' && (
              <Badge variant="outline" className="text-[10px] h-4 px-1.5 border-destructive text-destructive bg-destructive-soft/30 font-semibold">
                Filtered
              </Badge>
            )}
          </div>
          <div className="my-3">
            <div className="text-2xl font-extrabold font-mono text-foreground tracking-tight">
              {formatNumber(summary.b.total_acres, 4)} <span className="text-xs font-sans text-muted-foreground font-normal">Ac</span>
            </div>
            <div className="text-xs font-medium text-muted-foreground mt-0.5">
              {summary.b.plot_count} {summary.b.plot_count === 1 ? 'Plot' : 'Plots'} Excluded
            </div>
          </div>
          <div className="text-[11px] text-muted-foreground pt-2 border-t border-border/50">
            Historical purchases & excluded mining land (P &gt; 0)
          </div>
        </div>

        {/* Statement C Card */}
        <div
          role="tab"
          aria-selected={activeTab === 'C'}
          aria-label={`Statement C (${summary.c.plot_count})`}
          tabIndex={0}
          onClick={() => toggleFilter('C')}
          onKeyDown={(e) => onCardKeyDown(e, 'C')}
          className={cn(
            'group relative flex flex-col justify-between p-4 rounded-xl border transition-all cursor-pointer select-none',
            activeTab === 'C'
              ? 'border-info ring-2 ring-info/60 bg-info-soft/20 dark:bg-info-soft/10 shadow-sm'
              : 'border-border/70 bg-card hover:border-info/50 hover:bg-muted/30'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold font-mono border border-info/40 bg-info-soft text-info-soft-foreground">
                Statement C
              </span>
              <span className="text-xs font-semibold text-foreground">Net Direct Acquisition</span>
            </div>
            {activeTab === 'C' && (
              <Badge variant="outline" className="text-[10px] h-4 px-1.5 border-info text-info bg-info-soft/30 font-semibold">
                Filtered
              </Badge>
            )}
          </div>
          <div className="my-3">
            <div className="text-2xl font-extrabold font-mono text-foreground tracking-tight">
              {formatNumber(summary.c.total_acres, 4)} <span className="text-xs font-sans text-muted-foreground font-normal">Ac</span>
            </div>
            <div className="text-xs font-medium text-muted-foreground mt-0.5">
              {summary.c.plot_count} {summary.c.plot_count === 1 ? 'Plot' : 'Plots'} Net Operative
            </div>
          </div>
          <div className="text-[11px] text-muted-foreground pt-2 border-t border-border/50">
            Statutory gazette & payout scope (Available Area)
          </div>
        </div>
      </div>

      {/* Cost sheet first while its submission is the pending stage task */}
      {costSheetFirst && (
        <div id="cost-sheet-anchor" className="scroll-mt-24">
          <ProposalCostSheetSection proposalId={schedule.id} readOnly={!isEditable} open={open} onOpenChange={onOpenChange} />
        </div>
      )}

      {/* Mouza-Wise Land Abstract Section */}
      <MouzaAbstractSection proposalId={schedule.id} />

      {/* ─── Plots Data Table Section ──────────────────────────────────── */}
      <Card className="border shadow-xs bg-card overflow-hidden">
        <CardContent className="p-0">
          <div className="space-y-0">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-border/40">
              <div className="flex items-center gap-3 flex-wrap">
                <h3 className="text-sm font-semibold flex items-center gap-1.5">
                  <Layers className="h-4 w-4 text-info dark:text-info" /> {t('plots.section_title', 'Plot Schedule')}
                </h3>

                {/* Quick Filter Reset & Active Filter Indicator */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'ALL'}
                    onClick={() => setActiveTab('ALL')}
                    className={cn(
                      'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer',
                      activeTab === 'ALL'
                        ? 'bg-foreground text-background shadow-xs'
                        : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground border border-border/50'
                    )}
                  >
                    <span>All</span>
                    <span className="font-mono text-[11px] opacity-80">({schedule.items.length})</span>
                  </button>

                  {activeTab !== 'ALL' && (
                    <Badge variant="outline" className="text-xs font-mono font-medium border-primary/50 text-foreground bg-primary/5">
                      Filtered: Statement {activeTab}
                      <button
                        type="button"
                        onClick={() => setActiveTab('ALL')}
                        className="ml-1.5 text-muted-foreground hover:text-foreground font-bold cursor-pointer"
                        title="Clear filter"
                      >
                        ×
                      </button>
                    </Badge>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <PlotScheduleManager
                  proposalId={schedule.id}
                  isDrafting={isEditable}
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

            <UniversalDataTable
              columns={columns}
              data={displayedItems}
              getRowId={(r) => r.id}
              pageSize={10}
              showRecordCount={true}
              emptyMessage={t('plots.empty')}
              actionRenderer={plotActionRenderer}
              viewRenderer={plotViewRenderer}
              actionHeader={t('plots.col_actions')}
              actionWidth="140px"
              showAllColumnsBreakpoint="lg"
            />
          </div>
        </CardContent>
      </Card>

      {/* ─── Cost sheet after the table when it is not the pending task ──── */}
      {!costSheetFirst && (
        <div id="cost-sheet-anchor" className="scroll-mt-24">
          <ProposalCostSheetSection proposalId={schedule.id} readOnly={!isEditable} open={open} onOpenChange={onOpenChange} />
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
            {/* ─── View Plot Details Dialog ───────────────────────────────────── */}
            {viewPlotOpen && viewPlotData && (
              <Dialog open={viewPlotOpen} onOpenChange={setViewPlotOpen}>
                <DialogContent className="sm:max-w-[560px] p-6">
                  <DialogHeader>
                    <DialogTitle className="text-sm font-bold">Plot Details</DialogTitle>
                    <DialogDescription className="text-xs">{viewPlotData.plot_number}</DialogDescription>
                  </DialogHeader>
                  <div className="space-y-3 text-sm">
                    <div className="flex justify-between border-b border-border/40 pb-1">
                      <span className="text-muted-foreground">Plot Number</span>
                      <span className="font-mono font-bold">{viewPlotData.plot_number}</span>
                    </div>
                    <div className="flex justify-between border-b border-border/40 pb-1">
                      <span className="text-muted-foreground">Mouza / JL</span>
                      <span className="font-medium">
                        {viewPlotData.mouza}{viewPlotData.jl_no ? ` (JL: ${viewPlotData.jl_no})` : ''}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-border/40 pb-1">
                      <span className="text-muted-foreground">Gross RoR</span>
                      <span className="font-mono font-bold text-foreground">
                        {formatNumber(Number(viewPlotData.total_ror_area || Number(viewPlotData.area_acres || 0)), 4)} Ac
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-border/40 pb-1">
                      <span className="text-muted-foreground">Prior Purchased</span>
                      <span className="font-mono font-bold text-destructive">
                        {formatNumber(Number(viewPlotData.previously_purchased_area || 0), 4)} Ac
                      </span>
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" size="sm" onClick={() => setViewPlotOpen(false)}>
                      Close
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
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
