/**
 * src/core/workflow/services/WorkflowSnapshotService.ts
 *
 * Workflow Snapshot Assembler (Fix 13 — P2).
 *
 * Computes a unified workflow snapshot for any entity in any flow state:
 *   - availableTransitions: edges that can fire from the current state
 *   - pendingActions: guard failures / unmet prerequisites (checklist,
 *     Director-consent, CMD-sanction, document signatures, etc.)
 *   - pendingChecklistItems: statutory checklist items not yet satisfied
 *
 * Surfaces these in the unified workflow UI so users can see exactly what
 * blocks progression at each tier (Unit → Area → HQ → Director → CMD).
 */
import type {
  FlowDefinition,
  GuardFn,
  GuardContext,
  TransitionEdge,
  WorkflowTaskCompleted,
} from '@/core/workflow/spine/types'
import { GUARDS } from '@/core/workflow/spine/guards'
import { FLOWS } from '@/core/workflow/spine/registry'
import { db } from '@/lib/db'

export interface PendingAction {
  id: string
  type: 'CHECKLIST' | 'MILESTONE' | 'DOCUMENT' | 'GATE' | 'CUSTOM'
  title: string
  code?: string
  status: 'PENDING' | 'BLOCKED'
  severity: 'BLOCKING' | 'WARNING'
  actionUrl?: string
  authority?: string
  referenceNo?: string
  remarks?: string
  metadata?: Record<string, unknown>
}

export interface AvailableTransition {
  action: string
  from: string
  to: string
  label?: string
  variant?: 'primary' | 'secondary' | 'danger' | 'warning'
  requiredRoles?: string[]
  guards?: string[]
  requiredMilestone?: string
  canProceed: boolean
  blocker?: string
}

export interface WorkflowSnapshot {
  entityType: string
  entityId: string
  flowCode: string
  currentState: string
  stateLabel?: string
  availableTransitions: AvailableTransition[]
  pendingActions: PendingAction[]
  canPublish: boolean
  canReject: boolean
  nextMilestone?: string
}

export class WorkflowSnapshotService {
  /**
   * Assembles a complete workflow snapshot for an entity.
   */
  async assembleSnapshot(params: {
    entityType: string
    entityId: string
    flowCode: string
    currentState: string
    actorId?: number
    actorRoles?: string[]
    actorPermissions?: string[]
  }): Promise<WorkflowSnapshot> {
    const {
      entityType,
      entityId,
      flowCode,
      currentState,
      actorId = 1,
      actorRoles = [],
      actorPermissions = [],
    } = params

    const flow = FLOWS[flowCode]
    if (!flow) {
      return {
        entityType,
        entityId,
        flowCode,
        currentState,
        availableTransitions: [],
        pendingActions: [],
        canPublish: false,
        canReject: false,
      }
    }

    const stateDef = flow.states[currentState]
    const stateLabel = stateDef?.label

    // ── Available transitions from current state ──
    const outgoingEdges: TransitionEdge[] = flow.transitions.filter(
      (t) => t.from === currentState
    )

    const availableTransitions: AvailableTransition[] = []
    const pendingActions: PendingAction[] = []

    for (const edge of outgoingEdges) {
      const canProceed = await this.evaluateTransitionBlockers({
        entityType,
        entityId,
        flowCode,
        fromState: currentState,
        toState: edge.to,
        action: edge.action,
        actorId,
        actorRoles,
        actorPermissions,
        edge,
      })

      availableTransitions.push({
        action: edge.action,
        from: edge.from,
        to: edge.to,
        label: edge.metadata?.label,
        variant: edge.metadata?.variant,
        requiredRoles: edge.requiredRoles,
        guards: edge.guards,
        requiredMilestone: edge.requiredMilestone,
        canProceed: canProceed.passed,
        blocker: canProceed.reason,
      })

      if (!canProceed.passed) {
        pendingActions.push({
          id: `${edge.action}:${edge.from}:${edge.to}`,
          type: 'GATE',
          title: edge.metadata?.label || edge.action,
          code: edge.action,
          status: 'BLOCKED',
          severity: 'BLOCKING',
          actionUrl: undefined,
          authority: undefined,
          referenceNo: undefined,
          remarks: canProceed.reason,
          metadata: { edge: edge.action, from: edge.from, to: edge.to },
        })
      }
    }

    // ── Pending checklist items ──
    const pendingChecklist = await this.evaluatePendingChecklist({
      entityType,
      entityId,
      flowCode,
      currentState,
    })
    pendingActions.push(...pendingChecklist)

    // ── Pending milestones (Director-consent, CMD-sanction, etc.) ──
    const pendingMilestones = await this.evaluatePendingMilestones({
      entityType,
      entityId,
      flowCode,
      currentState,
      outgoingEdges,
    })
    pendingActions.push(...pendingMilestones)

    // ── Publish/Reject capability ──
    const publishTransition = outgoingEdges.find(
      (t) => t.to === 'RNR_AWARD_APPROVED' || t.action === 'approve_award'
    )
    const rejectTransitions = outgoingEdges.filter((t) => t.action === 'REJECT')

    const canPublish = publishTransition
      ? (
          await this.evaluateTransitionBlockers({
            entityType,
            entityId,
            flowCode,
            fromState: currentState,
            toState: publishTransition.to,
            action: publishTransition.action,
            actorId,
            actorRoles,
            actorPermissions,
            edge: publishTransition,
          })
        ).passed
      : false

    const canReject = rejectTransitions.length > 0

    return {
      entityType,
      entityId,
      flowCode,
      currentState,
      stateLabel,
      availableTransitions,
      pendingActions,
      canPublish,
      canReject,
      nextMilestone:
        typeof stateDef?.metadata?.nextMilestone === 'string'
          ? stateDef.metadata.nextMilestone
          : undefined,
    }
  }

  /** Evaluate whether a transition can proceed by checking its guards. */
  private async evaluateTransitionBlockers(ctx: {
    entityType: string
    entityId: string
    flowCode: string
    fromState: string
    toState: string
    action: string
    actorId: number
    actorRoles: string[]
    actorPermissions: string[]
    edge: TransitionEdge
  }): Promise<{ passed: boolean; reason?: string }> {
    const guards = ctx.edge.guards || []
    if (guards.length === 0) return { passed: true }

    for (const guardName of guards) {
      const guardFn = GUARDS[guardName]
      if (!guardFn) {
        // Unknown guard — fail closed
        return {
          passed: false,
          reason: `Guard '${guardName}' not registered`,
        }
      }

      const guardCtx: GuardContext = {
        entityType: ctx.entityType,
        entityId: ctx.entityId,
        flowCode: ctx.flowCode,
        fromState: ctx.fromState,
        toState: ctx.toState,
        action: ctx.action,
        actorId: ctx.actorId,
        actorRoles: ctx.actorRoles,
        actorPermissions: ctx.actorPermissions,
        edge: ctx.edge,
      }

      const result = await guardFn(guardCtx)
      if (!result.passed) {
        return {
          passed: false,
          reason: result.reason || `Guard '${guardName}' failed`,
        }
      }
    }

    return { passed: true }
  }

  /** Evaluate pending statutory checklist items for the current state. */
  private async evaluatePendingChecklist(ctx: {
    entityType: string
    entityId: string
    flowCode: string
    currentState: string
  }): Promise<PendingAction[]> {
    const actions: PendingAction[] = []

    try {
      // Query manual_milestone for any checklist-related incomplete items
      const milestones = await db.manual_milestone.findMany({
        where: {
          entity_id: ctx.entityId,
          outcome: { not: 'COMPLETED' },
        },
        orderBy: { entry_ts: 'asc' },
      })

      for (const m of milestones) {
        actions.push({
          id: `milestone:${m.id}`,
          type: 'MILESTONE',
          title: m.milestone_type,
          code: m.milestone_type,
          status: 'PENDING',
          severity: 'BLOCKING',
          authority: m.authority_name ?? (m.entry_by ? String(m.entry_by) : undefined),
          referenceNo: m.reference_no ?? undefined,
          remarks: m.remarks ?? undefined,
          metadata: { milestoneId: m.id, outcome: m.outcome },
        })
      }
    } catch {
      // manual_milestone table may not exist in all environments
    }

    return actions
  }

  /** Evaluate pending milestone requirements (Director-consent, CMD-sanction). */
  private async evaluatePendingMilestones(ctx: {
    entityType: string
    entityId: string
    flowCode: string
    currentState: string
    outgoingEdges: TransitionEdge[]
  }): Promise<PendingAction[]> {
    const actions: PendingAction[] = []

    // Check edges that require a milestone — if the milestone is required
    // but not yet completed, surface it as a pending action
    for (const edge of ctx.outgoingEdges) {
      if (!edge.requiredMilestone) continue

      try {
        const existing = await db.manual_milestone.findFirst({
          where: {
            entity_id: ctx.entityId,
            milestone_type: edge.requiredMilestone,
            outcome: 'COMPLETED',
          },
        })

        if (!existing) {
          actions.push({
            id: `milestone-required:${edge.requiredMilestone}`,
            type: 'MILESTONE',
            title: `Required Milestone: ${edge.requiredMilestone}`,
            code: edge.requiredMilestone,
            status: 'PENDING',
            severity: 'BLOCKING',
            authority: undefined,
            referenceNo: undefined,
            remarks: `Milestone '${edge.requiredMilestone}' must be completed before '${edge.action}' transition`,
            metadata: { edge: edge.action, milestone: edge.requiredMilestone },
          })
        }
      } catch {
        // Table may not exist
      }
    }

    return actions
  }
}

export const workflowSnapshotService = new WorkflowSnapshotService()
