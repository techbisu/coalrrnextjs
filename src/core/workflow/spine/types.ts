/**
 * src/core/workflow/spine/types.ts
 *
 * Core Workflow Spine Domain Types (Phase 7 Wave 1 - DEC-40, BR-29, BR-30, BR-48).
 * Defines compile-time typed state machines, transitions, guards, route parameters,
 * and data transfer objects for the single-writer workflow spine.
 */

import type { EffectiveScope } from '@/core/authorization/services/UserScopeService'

export interface ActionMetadata {
  label?: string
  variant?: 'primary' | 'secondary' | 'danger' | 'warning'
  requiresRecommendation?: boolean
  description?: string
  meta?: Record<string, unknown>
}

export interface TransitionSignatureRequirement {
  templateCode: string
  stage: string
}

export interface TransitionEdge {
  action: string
  from: string
  to: string
  requiredRoles?: string[]
  requiredPermissions?: string[]
  guards?: string[]
  requiredMilestone?: string
  requiredSignatures?: TransitionSignatureRequirement[]
  requiredChecklistStage?: string
  autoProgressable?: boolean
  metadata?: ActionMetadata
}

export interface StateDocumentRequirement {
  templateCode: string
  triggeredBy: 'onEnter' | 'manual'
}

export interface StateDefinition {
  code: string
  label: string
  assignedRole?: string
  isInitial?: boolean
  isTerminal?: boolean
  isFinal?: boolean
  phase_category?: string
  sealRequired?: boolean
  documentsToGenerate?: StateDocumentRequirement[]
  isAcquisitionNotified?: boolean
  metadata?: Record<string, unknown>
}

export interface FlowDefinition {
  flowCode: string
  moduleCode: string
  initialState: string
  states: Record<string, StateDefinition>
  transitions: TransitionEdge[]
  metadata?: Record<string, unknown>
}

export type WorkflowStateMachine = FlowDefinition

export interface EntityScopeResolution {
  area_cd?: string | null
  mine_cd?: string | null
  cross_colliery_cds?: string[] | null
}

export interface FreezeWindowResolution {
  windowDays?: number
  expiresAtTs?: number | null
  blockReason?: string | null
  postExpiryAllowedActions?: readonly string[]
}

export interface WorkflowModulePlugin {
  moduleCode: string
  flowCode: string
  flow: FlowDefinition
  guards?: Record<string, GuardFn>
  getCustomTasks?(context: GuardContext): Promise<WorkflowTaskCompleted[]> | WorkflowTaskCompleted[]
  onTransition?(action: WorkflowActionDTO, tx: unknown): Promise<void>
  onReturn?(action: WorkflowActionDTO, tx: unknown): Promise<void>
  resolveEntityScope?(
    entityId: string,
    tx?: any
  ): Promise<EntityScopeResolution | null>
  resolveFreezeWindow?(
    entityId: string,
    tx?: unknown
  ): Promise<FreezeWindowResolution | null>
}

export interface GuardBlocker {
  code: string
  label: string
  severity: 'BLOCKING' | 'WARNING'
  actionUrl?: string
}

export interface GuardContext {
  entityType: string
  entityId: string
  flowCode: string
  fromState: string
  toState: string
  action?: string
  actorId: number
  actorRoles: string[]
  actorPermissions?: string[]
  edge?: TransitionEdge
  meta?: Record<string, unknown>
  /**
   * Ambient client the guard queries through: a `TxClient` when the engine runs in a
   * transaction, otherwise the extended Prisma client. Kept structural (unknown) because
   * guards and their tests also run against partial client mocks; narrow it at the point
   * where a concrete delegate is required.
   */
  tx?: unknown
}

export interface GuardResult {
  passed: boolean
  reason?: string
  metadata?: Record<string, unknown>
  blockers?: GuardBlocker[]
}

export type GuardFn = (context: GuardContext) => Promise<GuardResult> | GuardResult

export interface WorkflowTaskCompleted {
  id: string
  taskType: 'CHECKLIST' | 'MILESTONE' | 'DOCUMENT' | 'GATE' | 'CUSTOM'
  title: string
  code?: string
  status?: string
  completedAt?: Date | string
  completedBy?: string | number
  authority?: string
  referenceNo?: string
  remarks?: string
  documentId?: string
  metadata?: Record<string, unknown>
}

export interface RouteParams {
  processId: string
  action: string
  toState: string
  actorId: number
  actorRoles: string[]
  actorPermissions?: string[]
  justification: string
  recommendation?: string | null
  inReplyTo?: string | null
  meta?: Record<string, unknown>
  attachmentFileIds?: string[]
  attachments?: any[]
  tasksCompleted?: WorkflowTaskCompleted[]
}

export interface ClaimActorContext {
  actorRoles?: string[]
  actorPermissions?: string[]
  actorScope?: EffectiveScope | null
}

export interface CreateProcessParams {
  entityType: string
  entityId: string
  flowCode: string
  initialState?: string
  claimedBy?: number | null
  pendingReview?: Record<string, unknown> | null
}

export interface ProcessDTO {
  id: string
  entityType: string
  entityId: string
  flowCode: string
  state: string
  claimedBy: number | null
  claimedByName?: string | null
  claimedByEmail?: string | null
  isTerminal?: boolean
  pendingReview: Record<string, unknown> | null
  stateEnteredAt: Date
  createdAt: Date
  /** Human-readable business code (e.g. proposal_no, claim_code, card_no) */
  businessCode?: string | null
  /** Human-readable entity type label (e.g. "Land Acquisition Proposal") */
  entityTypeLabel?: string
  /** Human-readable flow code label (e.g. "R&R Plot Allotment") */
  flowLabel?: string
  /** Human-readable workflow state label (e.g. "CMD Sanction") */
  stateLabel?: string
}

export interface WorkflowActionDTO {
  id: string
  processId: string
  entityId?: string
  entityType?: string
  action: string
  fromState: string
  toState: string
  actorId: number
  justification: string
  recommendation: string | null
  inReplyTo: string | null
  userAgent?: string | null
  ipAddress?: string | null
  meta: Record<string, unknown> | null
  tasksCompleted?: WorkflowTaskCompleted[]
  createdAt: Date
}
