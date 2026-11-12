'use client'

/**
 * Single Source of Truth Re-export: UnifiedWorkflowTimeline (DEC-2 / Clean Architecture)
 * Canonical implementation resides in @/shared/components/coalrr/workflow/UnifiedWorkflowTimeline
 */
export {
  UnifiedWorkflowTimeline,
  type UnifiedWorkflowTimelineProps,
  type StageStep,
  type WorkflowActionHistoryItem,
  type WorkflowHistoryItem,
  type ParallelReviewTask,
} from './workflow/UnifiedWorkflowTimeline'

export { UnifiedWorkflowTimeline as default } from './workflow/UnifiedWorkflowTimeline'
