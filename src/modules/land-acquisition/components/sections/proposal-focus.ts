'use client'

import { Calculator, Plus, ListChecks, FileSignature, Award, Clock } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { WorkflowPendingAction } from '@/core/workflow/types/snapshot.types'

export type ProposalFocusTab = 'checklist' | 'plots' | 'milestones'

export interface ResolvedFocusTarget {
  tab?: ProposalFocusTab
  anchor?: string
  ctaKey?: string
  icon: LucideIcon
}

/**
 * Maps a pending workflow action to the section of this page where its work
 * lives — driven by task metadata (`metadata.targetTab`, task_type, code),
 * never by hardcoded workflow state names.
 */
export function resolveFocusTarget(action: WorkflowPendingAction): ResolvedFocusTarget {
  const meta = (action.metadata ?? {}) as Record<string, unknown>
  const asTab = (v: unknown): ProposalFocusTab | undefined =>
    v === 'plots' || v === 'checklist' || v === 'milestones' ? (v as ProposalFocusTab) : undefined
  const metaTab = asTab(meta.targetTab)
  const type = String(action.type)
  const code = String(action.code ?? '')

  if (type === 'COST_CALC' || meta.action_code === 'COST_CALC') {
    return { tab: 'plots', anchor: 'cost-sheet-anchor', ctaKey: 'focus.open_cost_sheet', icon: Calculator }
  }
  if (type === 'DATA_ENTRY') {
    return { tab: metaTab ?? 'plots', ctaKey: 'focus.open_plots', icon: Plus }
  }
  if (type === 'CHECKLIST' || code.startsWith('CHECKLIST_')) {
    return { tab: 'checklist', ctaKey: 'focus.open_checklist', icon: ListChecks }
  }
  if (type === 'DOCUMENT_SIGNATURE' || type === 'GENERATED_DOCUMENT') {
    return { tab: 'checklist', ctaKey: 'focus.open_sign', icon: FileSignature }
  }
  if (type === 'MILESTONE') {
    return { tab: 'milestones', ctaKey: 'focus.open_milestone', icon: Award }
  }
  if (code === 'ADD_PLOT_SCHEDULE' || metaTab) {
    return { tab: metaTab ?? 'plots', ctaKey: 'focus.open_plots', icon: Plus }
  }
  return { icon: Clock }
}

/** Actionable-by-me tasks first (stable within each group). */
export function sortPendingActions(actions: readonly WorkflowPendingAction[]): WorkflowPendingAction[] {
  const rank = (a: WorkflowPendingAction) => (a.classification === 'ACTIONABLE_BY_ME' ? 0 : 1)
  return [...actions].sort((a, b) => rank(a) - rank(b))
}
