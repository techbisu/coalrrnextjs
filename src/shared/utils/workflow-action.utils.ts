/**
 * Human-readable labels for canonical workflow action codes.
 *
 * Action codes are UPPER_SNAKE_CASE (e.g. RE_CAPTURE_FROM_REJECTED). Used as the
 * i18n fallback when no seeded `action_*` translation exists for a code.
 */
export function formatActionLabel(action: string): string {
  return (action || '')
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export interface WorkflowTransitionEdgeLike {
  action: string
  from?: string
  to: string
  metadata?: {
    variant?: string
  } | null
}

export const NON_FORWARD_EDGE_ACTIONS: ReadonlySet<string> = new Set([
  'RETURN',
  'REJECT',
  'REQUEST_REVIEW',
  'ESCALATE',
  'DISPUTE',
  'REVERSE',
  'FAIL_EXECUTION',
  'FLAG_INCOMPLETE',
  'REJECT_GEOTAG',
  'CANCEL',
  'SUPERSEDE',
])

/**
 * Returns true when an action code denotes a backward/return transition
 * (e.g. `RETURN`, `PAF_RETURN_TO_INTAKE`, `PAF_RETURN_TO_SURVEY`, `return_draft`).
 */
export function isReturnActionName(action?: string | null): boolean {
  const upper = (action || '').trim().toUpperCase()
  if (!upper) return false
  return (
    upper === 'RETURN' ||
    upper.startsWith('RETURN_') ||
    upper.includes('_RETURN_') ||
    upper.endsWith('_RETURN')
  )
}

/**
 * Returns true when an action code denotes a rejection transition
 * (e.g. `REJECT`, `REJECT_GEOTAG`) while preserving recovery actions like `RE_CAPTURE_FROM_REJECTED`.
 */
export function isRejectActionName(action?: string | null): boolean {
  const upper = (action || '').trim().toUpperCase()
  if (!upper) return false
  return (
    upper === 'REJECT' ||
    upper.startsWith('REJECT_') ||
    upper.includes('_REJECT_') ||
    upper.endsWith('_REJECT')
  )
}

/**
 * Returns true when a transition edge represents a return to a prior stage.
 */
export function isReturnTransition(edge: WorkflowTransitionEdgeLike): boolean {
  return isReturnActionName(edge.action)
}

/**
 * Returns true when a transition edge is NOT a forward/advancement route
 * (returns, rejections, cancellations, escalations, disputes, or advisory requests).
 */
export function isNonForwardTransition(edge: WorkflowTransitionEdgeLike): boolean {
  const upper = (edge.action || '').trim().toUpperCase()
  if (!upper) return true
  if (isReturnActionName(upper)) return true
  if (NON_FORWARD_EDGE_ACTIONS.has(upper)) return true
  if (isRejectActionName(upper)) return true
  if (edge.to === 'REJECTED') return true
  const variant = edge.metadata?.variant
  if (variant === 'warning' || variant === 'danger') return true
  return false
}

/**
 * Returns true when a transition edge represents a forward/advancement (or internal handoff)
 * route eligible for Forward selection and FORWARD fallback matching.
 */
export function isForwardTransition(edge: WorkflowTransitionEdgeLike): boolean {
  return !isNonForwardTransition(edge)
}
