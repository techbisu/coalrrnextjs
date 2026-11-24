'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Route, Loader2 } from 'lucide-react'
import { Progress } from '@/shared/components/ui/progress'
import { Badge } from '@/shared/components/ui/badge'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { cn } from '@/lib/utils'

export interface WorkflowStateItem {
  state_code: string
  label: string
  step_order: number
  is_terminal: boolean
  description?: string | null
}

export interface StageProgressLineProps {
  /** Optional pre-fetched workflow states */
  states?: WorkflowStateItem[]
  /** Current active state code (e.g. 'Drafting', 'UnitSubmitted') */
  currentStateCode: string
  /** Optional workflow code used to fetch states dynamically if not provided (e.g. 'RNR_PAYROLL') */
  workflowCode?: string
  /** Optional loading override */
  loading?: boolean
  /** Optional CSS classes */
  className?: string
}

/**
 * StageProgressLine — Canonical slim horizontal stage progress stepper widget.
 * Displays live workflow state machine progression with progress bar,
 * current stage badge, and full theme & i18n compliance.
 */
export function StageProgressLine({
  states: propStates,
  currentStateCode,
  workflowCode,
  loading: propLoading,
  className,
}: StageProgressLineProps) {
  const t = useAppTranslation('workflow')

  // Auto-fetch states from DB / FLOWS registry if not explicitly passed
  const { data: fetchedData, isLoading: fetchLoading } = useQuery<{
    states: WorkflowStateItem[]
  }>({
    queryKey: ['workflow-states', workflowCode],
    queryFn: async () => {
      const res = await fetch(`/api/workflow/states?workflowCode=${encodeURIComponent(workflowCode!)}`)
      if (!res.ok) return { states: [] }
      return res.json()
    },
    enabled: Boolean(!propStates && workflowCode),
    staleTime: 60 * 1000,
  })

  const rawStates = propStates ?? fetchedData?.states ?? []
  const isLoading = propLoading ?? (fetchLoading && rawStates.length === 0)

  if (isLoading && rawStates.length === 0) {
    return (
      <div className={cn('flex items-center gap-3 rounded-lg border border-border/60 bg-card px-4 py-2.5 shadow-xs', className)}>
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        <span className="text-xs text-muted-foreground">{t('stepper.loading', 'Loading stage progression...')}</span>
      </div>
    )
  }

  if (rawStates.length === 0) return null

  // Progressive staircase: exclude non-active terminal failure states like Rejected / LimitBreached
  const effectiveStates = rawStates.filter((s) => {
    if (s.state_code === currentStateCode) return true
    const codeLower = s.state_code.toLowerCase()
    if (codeLower.includes('reject') || codeLower.includes('limitbreach')) return false
    return true
  })

  const currentIdx = effectiveStates.findIndex((s) => s.state_code === currentStateCode)
  if (currentIdx < 0) return null

  const currentOrder = effectiveStates[currentIdx].step_order
  const doneCount = effectiveStates.filter((s) => s.step_order < currentOrder).length
  const pct = Math.round((doneCount / Math.max(effectiveStates.length - 1, 1)) * 100)
  const currentLabel = effectiveStates[currentIdx].label || effectiveStates[currentIdx].state_code

  return (
    <div
      className={cn(
        'flex flex-wrap sm:flex-nowrap items-center gap-3 rounded-lg border border-border/60 bg-card px-4 py-2.5 shadow-xs transition-colors',
        className
      )}
      role="region"
      aria-label={t('stepper.stage_progress', 'Stage Progress')}
    >
      <div className="flex items-center gap-2 shrink-0">
        <Route className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="text-xs font-bold uppercase tracking-wider text-foreground">
          {t('stepper.stage_progress', 'Stage Progress')}
        </span>
      </div>

      <Progress
        value={pct}
        className="h-1.5 flex-1 min-w-[120px]"
        aria-label={t('stepper.stage_progress', 'Stage Progress')}
      />

      <Badge
        variant="secondary"
        className="shrink-0 font-mono text-xs font-semibold border border-primary/20 bg-primary/5 text-primary"
      >
        {t('stepper.stage_of', {
          current: currentIdx + 1,
          total: effectiveStates.length,
          label: currentLabel,
          defaultValue: `Stage ${currentIdx + 1} of ${effectiveStates.length}: ${currentLabel}`,
        })}
      </Badge>
    </div>
  )
}

export default StageProgressLine
