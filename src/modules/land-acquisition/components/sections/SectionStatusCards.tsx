'use client'

import * as React from 'react'
import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  XCircle,
  Clock,
  Layers,
  Calculator,
  Coins,
  Compass,
  ListChecks,
  AlertCircle,
  ArrowRight,
  ExternalLink,
  ShieldCheck,
  Lock,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Alert, AlertTitle, AlertDescription } from '@/shared/components/ui/alert'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { ACQ_LAND_SCHEDULE } from '@/core/config/module-codes.config'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { timeAgo } from '@/lib/utils/formatters'
import { realtimePool } from '@/shared/utils/realtime-client'

export interface SectionStatusItem {
  key: string
  label: string
  isComplete: boolean
  summary: string
  errors: string[]
  lastModifiedAt: number | null
  isEditable: boolean
}

export interface SectionStatusResponse {
  allowsEdit: boolean
  allowsPlotEdit: boolean
  plotsCount: number
  totalAcres: number
  sections: SectionStatusItem[]
  gate: {
    canForward: boolean
    incompleteSectionNames: string[]
  }
}

export interface SectionStatusCardsProps {
  proposalId: string
  currentState?: string
  allowsEdit?: boolean
  onNavigateTab?: (tab: 'plots' | 'checklist' | 'cost-sheet' | 'overview') => void
  onOpenRatesModal?: () => void
  onTriggerForward?: () => void
}

export function SectionStatusCards({
  proposalId,
  currentState = 'Drafting',
  allowsEdit: initialAllowsEdit,
  onNavigateTab,
  onOpenRatesModal,
  onTriggerForward,
}: SectionStatusCardsProps) {
  const t = useAppTranslation('workflow')
  const queryClient = useQueryClient()

  // 1. Fetch live SectionRegistry evaluation
  const { data: sectionData, isLoading } = useQuery<{ data: SectionStatusResponse }>({
    queryKey: ['proposal-section-status', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/proposals/${proposalId}/sections`)
      if (!res.ok) {
        throw new Error('Failed to fetch proposal sections')
      }
      return res.json()
    },
    staleTime: 10 * 1000,
    refetchInterval: 20 * 1000,
  })

  // 2. Realtime SSE listener for SECTION_COMPLETED and WORKFLOW_UPDATED (multiplexed via shared pool)
  useEffect(() => {
    if (!proposalId) return
    const sseUrl = `/api/workflow/realtime/stream?entityType=${ACQ_LAND_SCHEDULE}&entityId=${encodeURIComponent(
      proposalId
    )}`

    const handleUpdate = () => {
      queryClient.invalidateQueries({
        queryKey: ['proposal-section-status', proposalId],
      })
    }

    const unsub1 = realtimePool.subscribe(sseUrl, 'SECTION_COMPLETED', handleUpdate)
    const unsub2 = realtimePool.subscribe(sseUrl, 'WORKFLOW_UPDATED', handleUpdate)

    return () => {
      unsub1()
      unsub2()
    }
  }, [proposalId, queryClient])

  const payload = sectionData?.data
  const sections = payload?.sections || []
  const allowsEdit = payload?.allowsEdit ?? initialAllowsEdit ?? true
  const allowsPlotEdit = payload?.allowsPlotEdit ?? allowsEdit
  const gate = payload?.gate ?? { canForward: false, incompleteSectionNames: [] }

  const getSectionIcon = (key: string) => {
    if (key === 'PLOT_SCHEDULE') return Layers
    if (key === 'CALCULATION_SHEET') return Calculator
    if (key === 'RATES') return Coins
    if (key === 'ADJACENT_MINES') return Compass
    if (key.startsWith('CL_CHECKLIST')) return ListChecks
    return CheckCircle2
  }

  const renderSectionAction = (sec: SectionStatusItem) => {
    switch (sec.key) {
      case 'PLOT_SCHEDULE':
        return (
          <Button
            size="sm"
            variant="outline"
            disabled={!allowsPlotEdit}
            onClick={() => onNavigateTab?.('plots')}
            className="h-7 text-xs gap-1.5"
          >
            <Layers className="h-3.5 w-3.5" />
            {t('action_open_plots', 'Open Plots Tab')}
            {!allowsPlotEdit && (
              <Lock className="h-3 w-3 text-muted-foreground ml-1" />
            )}
          </Button>
        )

      case 'CALCULATION_SHEET':
        return (
          <Button
            size="sm"
            variant={sec.isComplete ? 'outline' : 'default'}
            onClick={() => onNavigateTab?.('cost-sheet')}
            className="h-7 text-xs gap-1.5"
          >
            <Calculator className="h-3.5 w-3.5" />
            {sec.isComplete ? t('action_view_sheet', 'View Sheet') : t('action_submit_sheet', 'Submit Now')}
          </Button>
        )

      case 'RATES':
        return (
          <Button
            size="sm"
            variant={sec.isComplete ? 'outline' : 'default'}
            onClick={() => (onOpenRatesModal ? onOpenRatesModal() : onNavigateTab?.('plots'))}
            className="h-7 text-xs gap-1.5"
          >
            <Coins className="h-3.5 w-3.5" />
            {sec.isComplete ? t('action_view_rates', 'Edit Rates') : t('action_enter_rates', 'Enter Rates')}
          </Button>
        )

      case 'ADJACENT_MINES':
        return (
          <Button
            size="sm"
            variant="outline"
            onClick={() => onNavigateTab?.('overview')}
            className="h-7 text-xs gap-1.5"
          >
            <Compass className="h-3.5 w-3.5" />
            {sec.isComplete ? t('action_view_mines', 'View Colliery') : t('action_tag_mines', 'Tag Mines')}
          </Button>
        )

      default:
        if (sec.key.startsWith('CL_CHECKLIST')) {
          return (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigateTab?.('checklist')}
              className="h-7 text-xs gap-1.5"
            >
              <ListChecks className="h-3.5 w-3.5" />
              {t('action_open_checklist', 'Open Checklist')}
            </Button>
          )
        }
        return null
    }
  }

  return (
    <div className="space-y-4">
      {/* Grid of Section Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {sections.map((sec) => {
          const Icon = getSectionIcon(sec.key)
          const isComplete = sec.isComplete

          return (
            <Card
              key={sec.key}
              className={`border transition-all shadow-2xs hover:shadow-xs flex flex-col justify-between ${
                isComplete
                  ? 'border-border/70 bg-card'
                  : 'border-amber-500/40 bg-amber-50/20 dark:bg-amber-950/10'
              }`}
            >
              <CardHeader className="p-3.5 pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`p-1.5 rounded-md ${
                        isComplete
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="font-semibold text-xs text-foreground tracking-tight line-clamp-1">
                      {sec.label}
                    </span>
                  </div>

                  <Badge
                    variant="outline"
                    className={`gap-1 text-[10px] px-1.5 py-0 font-medium ${
                      isComplete
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 border-emerald-500/30'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 border-amber-500/30'
                    }`}
                  >
                    {isComplete ? (
                      <>
                        <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                        {t('complete', 'Complete')}
                      </>
                    ) : (
                      <>
                        <Clock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                        {t('incomplete', 'Incomplete')}
                      </>
                    )}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="p-3.5 pt-0 space-y-2.5">
                <p className="text-xs text-muted-foreground line-clamp-2 min-h-[2rem]">
                  {sec.summary || (isComplete ? t('verified', 'Verified') : t('pending_action', 'Action Required'))}
                </p>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40 text-[11px] text-muted-foreground">
                  <span>
                    {sec.lastModifiedAt
                      ? `${t('updated', 'Updated')} ${timeAgo(sec.lastModifiedAt)}`
                      : t('never_updated', 'Initial state')}
                  </span>
                  <div>{renderSectionAction(sec)}</div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
