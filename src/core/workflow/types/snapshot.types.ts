/**
 * Generic Core Workflow Platform — Snapshot Read Model Contracts.
 * 
 * Aggregates state, assignments, timeline, actions, and available transitions
 * into a single canonical snapshot for frontend rendering.
 */

export interface WorkflowContextReference {
  readonly moduleCode: string;   // e.g. MODULE_CODES.LAND_SCHEDULE ('LAND_SCHEDULE')
  readonly entityType: string;   // e.g. CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE ('acq_land_schedule')
  readonly entityId: string;     // e.g. "proposal-123"
}

export type WorkflowPendingActionType = 
  | 'WORKFLOW_REVIEW' 
  | 'DOCUMENT_SIGNATURE' 
  | 'CHECKLIST_ITEM' 
  | 'CHECKLIST'
  | 'GENERATED_DOCUMENT'
  | 'ACTION'
  | 'SECTION'
  | 'MILESTONE';

export type PendingActionClassification =
  | 'ACTIONABLE_BY_ME'
  | 'WAITING_ON_ASSIGNEE'
  | 'BLOCKED_BY_PREREQUISITE'
  | 'NOT_AUTHORIZED'
  | 'COMPLETED';

export interface WorkflowPendingAction {
  readonly id: string;
  readonly type: WorkflowPendingActionType;
  readonly code: string;
  readonly label: string;
  readonly description?: string;
  readonly status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED';
  readonly classification?: PendingActionClassification;
  readonly requiredRole?: string;
  readonly requiredPermission?: string;
  readonly isAuthorizedForCurrentUser: boolean;
  readonly metadata?: Record<string, unknown>;
}

export interface WorkflowActionItemAttachment {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType?: string;
  readonly storagePath: string;
}

export interface WorkflowActionItem {
  readonly id: string;
  readonly label: string;
  readonly actionCode: string;
  readonly status: 'PENDING' | 'COMPLETED';
  readonly completedAt?: string;
  readonly completedBy?: string;
  readonly completedUser?: {
    readonly id?: string | number;
    readonly name?: string;
    readonly designation?: string;
    readonly mobile?: string;
    readonly email?: string;
  };
  readonly completedRole?: string;
  readonly targetRecipientLabel?: string;
  readonly justification?: string;
  readonly attachments?: readonly WorkflowActionItemAttachment[];
  readonly documentRefId?: string;
  readonly metadata?: Record<string, unknown>;
}

export interface WorkflowRecommendationItem {
  readonly id: string;
  readonly targetType: 'MILESTONE' | 'CHECKLIST' | 'DOCUMENT_SIGNATURE' | 'WORKFLOW_ACTION';
  readonly targetCode: string;
  readonly label: string;
  readonly mode: 'RECOMMENDED' | 'REQUIRED';
  readonly reason?: string;
  readonly status: 'PENDING' | 'FULFILLED' | 'CANCELLED';
  readonly requiredBeforeTransitionId?: string;
  readonly createdBy?: string;
  readonly createdAt?: string;
}

export interface WorkflowAssignmentNode {
  readonly id: string;
  readonly stageName: string;
  /** Optional stage-specific description from process_step_group. */
  readonly stageDescription?: string;
  readonly assignedRole: string;
  readonly assignedUser?: {
    readonly id: string | number;
    readonly name: string;
  };
  readonly status: 'COMPLETED' | 'CURRENT' | 'WAITING';
  readonly completedAt?: string;
  readonly completedBy?: {
    readonly id: string | number;
    readonly name: string;
  };
  readonly actions: readonly WorkflowActionItem[];
  readonly pendingActions?: readonly WorkflowPendingAction[];
  readonly recommendations?: readonly WorkflowRecommendationItem[];
}

export interface WorkflowTransitionRecipient {
  readonly required: boolean;
  readonly selectionType?: 'AREA' | 'MINE' | 'CASCADE_AREA_MINE_UNIT' | 'USER' | null;
  readonly allowedAreaCds?: readonly string[];
  readonly allowedMineCds?: readonly string[];
}

export interface WorkflowTransitionDestination {
  readonly state: string;
  readonly label?: string;
  readonly targetRole?: string;
}

export interface WorkflowTransitionGuards {
  readonly canExecute: boolean;
  readonly blockingReasons?: ReadonlyArray<{ code: string; label: string; targetType?: string; targetCode?: string }>;
}

export interface WorkflowTransitionOption {
  readonly transitionId: string;
  readonly name: string;
  readonly label: string;
  readonly fromState: string;
  readonly toState: string;
  readonly requiredRole: string;
  readonly routingType?: 'FORCED' | 'CHOICE' | string;
  readonly targetOptionsSource?: string;
  readonly isAllowed: boolean;
  readonly disabledReason?: string;
  readonly recipient?: WorkflowTransitionRecipient;
  readonly destination?: WorkflowTransitionDestination;
  readonly reason?: { readonly required: boolean };
  readonly supportingDocument?: { readonly allowed: boolean; readonly required: boolean };
  readonly guards?: WorkflowTransitionGuards;
}

export interface CurrentUserCapabilities {
  readonly canPerformTransition: boolean;
  readonly canSignPendingDocument: boolean;
  readonly canRecordMilestone: boolean;
  readonly activeRole?: string;
}

export interface PendingWorkSummary {
  readonly actionableByMeCount: number;
  readonly waitingOnOthersCount: number;
  readonly completedCount: number;
  readonly blockedCount: number;
}

export interface WorkflowSnapshot {
  readonly context: WorkflowContextReference;
  readonly currentState: {
    readonly stateCode: string;
    readonly label: string;
    readonly color: string;
    readonly stepOrder: number;
    readonly isTerminal: boolean;
  };
  readonly currentAssignment: {
    readonly assignedRole: string;
    readonly assignedUser?: {
      readonly id: string | number;
      readonly name: string;
    };
    readonly isCurrentUserAssigned: boolean;
    readonly pendingActions: readonly WorkflowPendingAction[];
    readonly recommendations?: readonly WorkflowRecommendationItem[];
  };
  readonly assignments: readonly WorkflowAssignmentNode[];
  readonly availableTransitions: readonly WorkflowTransitionOption[];
  readonly fromUser?: {
    readonly id: number;
    readonly name: string;
    readonly role?: string;
    readonly taskCount: number;
    readonly completedCount: number;
  } | null;
  readonly nextSuggestedRecipient?: {
    readonly role?: string;
    readonly reason?: string;
    readonly count: number;
  } | null;
  readonly currentUserCapabilities: CurrentUserCapabilities;
  readonly pendingWorkSummary?: PendingWorkSummary;
  readonly pendingActions: readonly WorkflowPendingAction[];
  readonly updatedAt: string;
}
