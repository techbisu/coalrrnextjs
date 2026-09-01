/**
 * Workflow Engine — Core types (Task-Driven Architecture).
 *
 * FSM types (WorkflowBranch, WorkflowCycle, Transition, TransitionGuard, etc.)
 * have been removed. The engine now routes via Tasks and Phases, not states.
 */

// ─── Entity / Role open types ─────────────────────────────────────────────────

export type RecordType =
  | 'compensation_payroll'
  | 'form_i_claim'
  | 'land_schedule'
  | 'employment_application'
  | 'LAND_SCHEDULE'
  | 'COMPENSATION_PAYROLL'
  | 'EMPLOYMENT_APP'
  | 'FORM_I_CLAIM'
  | (string & {})

export type ActorRole =
  | 'unit_office'
  | 'area_office'
  | 'gm_planning'
  | 'gm_finance'
  | 'gm_safety'
  | 'hod_legal'
  | 'gm_lre'
  | 'area_gm'
  | 'colliery_manager'
  | 'board'
  | 'system'
  | (string & {})

// ─── Task types ───────────────────────────────────────────────────────────────

export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'

export type TaskType =
  | 'SIGNATURE'
  | 'CHECKLIST'
  | 'MILESTONE'
  | 'REVIEW'
  | 'DATA_ENTRY'
  | (string & {})

/**
 * A live workflow_task row shape (used throughout the application).
 */
export interface WorkflowTask {
  readonly id: string
  readonly processInstanceId: string
  readonly phaseCode: string
  readonly taskType: TaskType
  readonly taskLabel: string
  readonly assignedUserId?: number
  readonly assignedRole?: ActorRole
  readonly assignmentScope?: Readonly<Record<string, unknown>>
  readonly isBlocking: boolean
  readonly status: TaskStatus
  readonly metadataJson?: Readonly<Record<string, unknown>>
  readonly justification?: string
  readonly dueAt?: Date
  readonly startedAt?: Date
  readonly completedAt?: Date
  readonly completedBy?: number
}

// ─── Process context ─────────────────────────────────────────────────────────

export interface ProcessContext {
  readonly processCode: string
  readonly moduleCode: string
  readonly entityType: string
  readonly entityId: string
  readonly instanceId: string
  readonly currentPhase: string
  readonly businessContext?: Readonly<Record<string, unknown>>
}

// ─── Timeline event shape ─────────────────────────────────────────────────────

export interface TimelineEvent {
  readonly id: string
  readonly processInstanceId: string
  readonly eventType: string
  readonly eventCategory: string
  readonly actorUserId?: number
  readonly actorRole?: string
  readonly fromPhase?: string
  readonly toPhase?: string
  readonly taskId?: string
  readonly documentId?: string
  readonly milestoneId?: string
  readonly targetUserId?: number
  readonly message?: string
  readonly metadataJson?: Readonly<Record<string, unknown>>
  readonly createdAt: Date
}
