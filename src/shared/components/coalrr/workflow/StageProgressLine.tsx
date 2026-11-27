'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Route, Loader2, AlertTriangle, XCircle } from 'lucide-react'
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
  /** Current active state code (e.g. 'AWAITING_DISPATCH', 'CAPTURED', 'INCOMPLETE') */
  currentStateCode: string
  /** Optional workflow code used to fetch states dynamically if not provided (e.g. 'POSSESSION') */
  workflowCode?: string
  /** Optional loading override */
  loading?: boolean
  /** Optional CSS classes */
  className?: string
}

/** Branch/exception state codes that are not part of the linear spine progress. */
const BRANCH_STATE_CODES = new Set(['INCOMPLETE', 'REJECTED', 'RETURNED', 'SUPERSEDED', 'LimitBreached'])

function isBranchState(code: string): boolean {
  if (BRANCH_STATE_CODES.has(code)) return true
  const lower = code.toLowerCase()
  return lower.includes('limitbreach') || lower.includes('superseded')
}

/**
 * StageProgressLine — Canonical slim horizontal stage progress stepper widget.
 * Displays live workflow state machine progression with progress bar,
 * current stage badge, and full theme & i18n compliance.
 *
 * Handles possession branch states (INCOMPLETE, REJECTED) by rendering
 * the 5 sequential possession progress stages plus a contextual exception pill
 * instead of returning null on findIndex(-1).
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

  // Detect whether the current state is a branch/exception state (not on the linear spine)
  const isCurrentBranch = isBranchState(currentStateCode)

  // Build the linear spine: exclude branch states UNLESS the current code matches
  // (branch states may still appear in the states list from the DB)
  const linearStates = rawStates.filter((s) => {
    if (isBranchState(s.state_code) && s.state_code !== currentStateCode) return false
    return true
  })

  // When currently in a branch state, exclude it from linear progression display
  const spineStates = isCurrentBranch
    ? rawStates.filter((s) => !isBranchState(s.state_code))
    : linearStates

  if (spineStates.length === 0) return null

  // For branch states, the progress is anchored at the last visited linear state
  // (determined by step_order comparison or last state before the branch)
  const currentIdx = isCurrentBranch
    ? spineStates.length - 1 // show progress up to last linear step
    : spineStates.findIndex((s) => s.state_code === currentStateCode)

  // If currentIdx is still < 0, default to first step rather than returning null
  const effectiveIdx = currentIdx < 0 ? 0 : currentIdx

  const currentOrder = spineStates[effectiveIdx].step_order
  const doneCount = spineStates.filter((s) => s.step_order < currentOrder).length
  const pct = isCurrentBranch
    ? Math.round((effectiveIdx / Math.max(spineStates.length - 1, 1)) * 100)
    : Math.round((doneCount / Math.max(spineStates.length - 1, 1)) * 100)
  const currentLabel = isCurrentBranch
    ? spineStates[effectiveIdx].label || spineStates[effectiveIdx].state_code
    : (spineStates[effectiveIdx].label || spineStates[effectiveIdx].state_code)

  // Branch state badge config
  const branchConfig =
    currentStateCode === 'INCOMPLETE'
      ? {
          icon: AlertTriangle,
          label: t('stepper.branch_incomplete', 'Incomplete — Obstruction Pending'),
          cls: 'border-amber-500/40 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
        }
      : currentStateCode === 'REJECTED'
      ? {
          icon: XCircle,
          label: t('stepper.branch_rejected', 'Rejected — Re-survey Required'),
          cls: 'border-rose-500/40 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
        }
      : null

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

      {/* Branch/exception state indicator pill */}
      {isCurrentBranch && branchConfig ? (
        <Badge
          variant="outline"
          className={cn('shrink-0 font-mono text-xs font-semibold border', branchConfig.cls)}
        >
          <branchConfig.icon className="h-3 w-3 mr-1 inline-block" aria-hidden="true" />
          {branchConfig.label}
        </Badge>
      ) : (
        <Badge
          variant="secondary"
          className="shrink-0 font-mono text-xs font-semibold border border-primary/20 bg-primary/5 text-primary"
        >
          {t('stepper.stage_of', {
            current: effectiveIdx + 1,
            total: spineStates.length,
            label: currentLabel,
            defaultValue: `Stage ${effectiveIdx + 1} of ${spineStates.length}: ${currentLabel}`,
          })}
        </Badge>
      )}
    </div>
  )
}

export default StageProgressLine
