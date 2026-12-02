'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Route, Loader2, AlertTriangle, XCircle } from 'lucide-react'
import { Progress } from '@/shared/components/ui/progress'
import { Badge } from '@/shared/components/ui/badge'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { cn } from '@/lib/utils'

export interface WorkflowStateItem {
  state_code: string
  label: string
  step_order: number
  is_terminal: boolean
  description?: string | null
}

export interface StageProgressLineProps {
  /** Optional pre-fetched workflow states (array, object map, or response container) */
  states?: WorkflowStateItem[] | Record<string, any> | null
  /** Current active state code (e.g. 'AWAITING_DISPATCH', 'CAPTURED', 'INCOMPLETE') */
  currentStateCode: string
  /** Optional workflow code used to fetch states dynamically if not provided (e.g. 'POSSESSION') */
  workflowCode?: string
  /** Optional loading override */
  loading?: boolean
  /** Optional CSS classes */
  className?: string
}

const P = WORKFLOW_STATES.POSSESSION

/** Branch/exception state codes excluded from normal linear spine progression. */
const NON_LINEAR_EXACT_CODES = new Set<string>([
  P.INCOMPLETE,
  P.REJECTED,
  'RETURNED',
  'SUPERSEDED',
  'LIMIT_BREACHED',
])

function isExcludedFromLinear(code?: string | null): boolean {
  if (!code) return false
  if (NON_LINEAR_EXACT_CODES.has(code)) return true
  const lower = code.toLowerCase()
  return lower.includes('reject') || lower.includes('limitbreach') || lower.includes('superseded')
}

function isPossessionBranchException(
  code?: string | null,
  matchedState?: WorkflowStateItem
): boolean {
  if (!code) return false
  if (code === P.INCOMPLETE || code === 'RETURNED' || code === 'SUPERSEDED') return true
  if (code === P.REJECTED && !matchedState?.is_terminal) return true
  const lower = code.toLowerCase()
  return lower.includes('limitbreach') || lower.includes('superseded')
}

/**
 * Safely normalizes states from an array, an object with a .states array,
 * or a key-value state dictionary into a uniform WorkflowStateItem array.
 */
function normalizeWorkflowStates(raw: unknown): WorkflowStateItem[] {
  if (!raw) return []

  let candidate: unknown = raw
  if (typeof candidate === 'object' && candidate !== null && 'states' in candidate) {
    const innerStates = (candidate as { states?: unknown }).states
    if (innerStates) candidate = innerStates
  }

  if (Array.isArray(candidate)) {
    return candidate
      .filter((s): s is Record<string, any> => Boolean(s && typeof s === 'object'))
      .map((s, idx) => ({
        state_code: String(s.state_code || s.code || s.key || s.id || ''),
        label: String(s.label || s.title || s.name || s.state_code || s.code || ''),
        step_order: typeof s.step_order === 'number' ? s.step_order : idx + 1,
        is_terminal: Boolean(s.is_terminal ?? s.isTerminal ?? false),
        description: s.description ?? null,
      }))
      .filter((s) => Boolean(s.state_code))
  }

  if (typeof candidate === 'object' && candidate !== null) {
    const items: WorkflowStateItem[] = []
    for (const [key, val] of Object.entries(candidate)) {
      if (typeof val === 'string') {
        items.push({
          state_code: val || key,
          label: val || key,
          step_order: items.length + 1,
          is_terminal: false,
          description: null,
        })
      } else if (val && typeof val === 'object') {
        const item = val as Record<string, any>
        const state_code = String(item.state_code || item.code || key)
        if (state_code) {
          items.push({
            state_code,
            label: String(item.label || item.title || item.name || item.state_code || key),
            step_order: typeof item.step_order === 'number' ? item.step_order : items.length + 1,
            is_terminal: Boolean(item.is_terminal ?? item.isTerminal ?? false),
            description: item.description ?? null,
          })
        }
      }
    }
    return items
  }

  return []
}

/**
 * StageProgressLine — Canonical slim horizontal stage progress stepper widget.
 * Displays live workflow state machine progression with progress bar,
 * current stage badge, and full theme & i18n compliance.
 *
 * Handles possession branch states (INCOMPLETE, REJECTED) by rendering
 * the 5 sequential possession progress stages plus a contextual exception pill
 * anchored at the field capture stage instead of returning null or showing 100%.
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

  const rawStates = propStates ?? fetchedData
  const statesList = normalizeWorkflowStates(rawStates)
  const isLoading = propLoading ?? (fetchLoading && statesList.length === 0)

  if (isLoading && statesList.length === 0) {
    return (
      <div className={cn('flex items-center gap-3 rounded-lg border border-border/60 bg-card px-4 py-2.5 shadow-xs', className)}>
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        <span className="text-xs text-muted-foreground">{t('stepper.loading', 'Loading stage progression...')}</span>
      </div>
    )
  }

  if (statesList.length === 0) return null

  const currentMatchedState = statesList.find((s) => s.state_code === currentStateCode)
  const isCurrentBranch = isPossessionBranchException(currentStateCode, currentMatchedState)

  // When in a non-terminal branch state (INCOMPLETE, REJECTED), render the 5 linear spine steps;
  // for standard flows, exclude non-linear states unless the active state itself is a terminal match (e.g. 'Rejected').
  const linearOnly = statesList.filter((s) => !isExcludedFromLinear(s.state_code))
  const spineStates = isCurrentBranch
    ? (linearOnly.length > 0 ? linearOnly : statesList)
    : statesList.filter((s) => s.state_code === currentStateCode || !isExcludedFromLinear(s.state_code))

  if (spineStates.length === 0) return null

  // For branch states (INCOMPLETE / REJECTED), anchor progress at the field capture stage (CAPTURED)
  // rather than marking the final terminal stage (100% SIGNED_LOCKED).
  let currentIdx = -1
  if (isCurrentBranch) {
    const capturedIdx = spineStates.findIndex((s) => s.state_code === P.CAPTURED)
    currentIdx = capturedIdx >= 0 ? capturedIdx : Math.floor((spineStates.length - 1) / 2)
  } else {
    currentIdx = spineStates.findIndex((s) => s.state_code === currentStateCode)
  }

  // If currentIdx is still < 0, default to first step rather than returning null
  const effectiveIdx = currentIdx < 0 ? 0 : currentIdx

  const currentOrder = spineStates[effectiveIdx]?.step_order ?? 1
  const doneCount = spineStates.filter((s) => s.step_order < currentOrder).length
  const pct = isCurrentBranch
    ? Math.round((effectiveIdx / Math.max(spineStates.length - 1, 1)) * 100)
    : Math.round((doneCount / Math.max(spineStates.length - 1, 1)) * 100)
  const currentLabel = spineStates[effectiveIdx]?.label || spineStates[effectiveIdx]?.state_code || currentStateCode

  // Branch state badge config
  const branchConfig =
    currentStateCode === P.INCOMPLETE
      ? {
          icon: AlertTriangle,
          label: t('stepper.branch_incomplete', 'Incomplete — Obstruction Pending'),
          cls: 'border-warning-500/40 bg-warning-50 text-warning-700 dark:bg-warning-950/40 dark:text-warning-300',
        }
      : currentStateCode === P.REJECTED
      ? {
          icon: XCircle,
          label: t('stepper.branch_rejected', 'Rejected — Re-survey Required'),
          cls: 'border-destructive-500/40 bg-destructive-50 text-destructive-700 dark:bg-destructive-950/40 dark:text-destructive-300',
        }
      : {
          icon: AlertTriangle,
          label: currentMatchedState?.label || currentStateCode,
          cls: 'border-warning-500/40 bg-warning-50 text-warning-700 dark:bg-warning-950/40 dark:text-warning-300',
        }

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
      {isCurrentBranch ? (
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
