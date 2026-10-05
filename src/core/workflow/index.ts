/**
 * Workflow Engine — barrel (Task-Driven Architecture).
 *
 * The old FSM engine (guards, states, transitions) has been replaced by
 * TaskWorkflowEngine, which orchestrates Tasks and Phases.
 */

// ─── Core Engine ─────────────────────────────────────────────────────────────
export { TaskWorkflowEngine, taskWorkflowEngine } from './TaskWorkflowEngine'
export type { AdHocTaskPayload, TransitionPhasePayload, CompleteTaskPayload, TaskType } from './TaskWorkflowEngine'

// ─── Services ─────────────────────────────────────────────────────────────────
export { ProcessInstanceService, processInstanceService } from './services/ProcessInstanceService'
export type { ProcessContext } from './services/ProcessInstanceService'

export { TimelineService, timelineService } from './services/TimelineService'
export type { RecordTimelineEventDTO } from './services/TimelineService'

export { ManualMilestoneService } from './services/ManualMilestoneService'
export { WorkflowActionHistoryService } from './services/WorkflowActionHistoryService'
export { StepTrackingService } from './services/StepTrackingService'
export { AssignmentService } from './services/AssignmentService'
export { WorkflowSnapshotQueryService, workflowSnapshotQueryService } from './services/WorkflowSnapshotQueryService'
export { WorkflowRepairService, workflowRepairService } from './services/WorkflowRepairService'
export type { WorkflowRepairRequest, WorkflowRepairResult } from './services/WorkflowRepairService'

// ─── Types ────────────────────────────────────────────────────────────────────
export type {
  ActorRole,
  RecordType,
  TaskStatus,
  TaskType as WorkflowTaskType,
  WorkflowTask,
  TimelineEvent,
} from './types'
