import 'server-only';
import { db } from '@/lib/db';
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES, normalizeModuleCode, normalizeCheckableEntityType } from '@/core/config/module-codes.config';
import { resolveFlow, FLOWS, getAllowedTransitions } from '../spine/registry';
import { EMPLOYMENT_STATES } from '../flows/employment.flow';
import { GUARDS } from '../spine/guards';
import { WORKFLOW_STAGE, type WorkflowStage } from '@/core/config/workflow-stages';
import type {
  WorkflowSnapshot,
  WorkflowAssignmentNode,
  WorkflowActionItem,
} from '../types/snapshot.types';
import type { GuardContext, TransitionEdge } from '../spine/types';
import type { WorkflowTransitionOption, WorkflowPendingAction, WorkflowRecommendationItem } from '../types/snapshot.types';

/**
 * Formats a raw workflow stateCode into a clean title-case human label
 * when no flow definition state metadata is available.
 */
export function formatPhaseLabel(stateCode: string): string {
  if (!stateCode) return '';
  if (stateCode === 'NO_WORKFLOW_INSTANCE') {
    return 'No active workflow process found — contact administrator';
  }
  // Intentional format check (underscore = UPPER_CASE), not a stage value comparison
  // eslint-disable-next-line no-restricted-syntax
  if (stateCode.includes('_')) {
    return stateCode
      .split('_')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');
  }
  return stateCode
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2');
}

export class WorkflowFallbackSnapshotService {
  /**
   * Resolves state label dynamically from FlowDefinition metadata,
   * falling back to the standard formatPhaseLabel formatter.
   */
  private resolveStateLabel(stateCode: string, flowOrModuleCode?: string, acqModeId?: number): string {
    if (stateCode === 'NO_WORKFLOW_INSTANCE') {
      return 'No active workflow process found — contact administrator';
    }

    if (flowOrModuleCode) {
      try {
        const flow = resolveFlow(flowOrModuleCode, { acqModeId });
        if (flow?.states?.[stateCode]?.label) {
          return flow.states[stateCode].label;
        }
      } catch {
        // Fall through to formatPhaseLabel if flow resolution fails
      }
    }

    return formatPhaseLabel(stateCode);
  }

  /**
   * Build available transitions + pending actions for a given state by evaluating
   * guards against the live database. Used to surface actionable items in the
   * unified workflow UI (canSignPendingDocument / canRecordMilestone / pendingActions).
   */
  private async buildTransitionOptions(
    flowCode: string,
    stateCode: string,
    entityId: string,
    entityType: string,
    context: { userId?: number; userName?: string; role?: string }
  ): Promise<{
    availableTransitions: WorkflowTransitionOption[];
    pendingActions: WorkflowPendingAction[];
    canSignPendingDocument: boolean;
    canRecordMilestone: boolean;
    recommendations: WorkflowRecommendationItem[];
  }> {
    const availableTransitions: WorkflowTransitionOption[] = [];
    const pendingActions: WorkflowPendingAction[] = [];
    let canSignPendingDocument = false;
    let canRecordMilestone = false;
    const recommendations: WorkflowRecommendationItem[] = [];

    let flow;
    try {
      flow = resolveFlow(flowCode);
    } catch {
      return { availableTransitions, pendingActions, canSignPendingDocument, canRecordMilestone, recommendations };
    }

    const transitions = getAllowedTransitions(flow, stateCode);

    for (const transition of transitions) {
      const guardContext: GuardContext = {
        entityType,
        entityId,
        flowCode,
        fromState: stateCode,
        toState: transition.to,
        action: transition.action,
        actorId: context.userId ?? 0,
        actorRoles: context.role ? [context.role] : [],
        edge: transition as TransitionEdge,
        meta: {},
        tx: db,
      };

      let canExecute = true;
      const blockingReasons: Array<{ code: string; label: string; targetType: string; targetCode: string }> = [];

      if (transition.guards && transition.guards.length > 0) {
        for (const guardName of transition.guards) {
          const guardFn = GUARDS[guardName as keyof typeof GUARDS];
          if (guardFn) {
            try {
              const result = await guardFn(guardContext);
              if (!result.passed) {
                canExecute = false;
                blockingReasons.push({
                  code: guardName,
                  label: result.reason || guardName,
                  targetType: 'GUARD',
                  targetCode: guardName,
                });
                // Surface unmet guard as a pending action — include transition action to avoid duplicate IDs
                pendingActions.push({
                  id: `${guardName}-${transition.action}-${entityId}`,
                  type: 'CHECKLIST_ITEM',
                  code: guardName,
                  label: result.reason || `Complete ${guardName}`,
                  description: result.reason,
                  status: 'PENDING',
                  classification: 'BLOCKED_BY_PREREQUISITE',
                  requiredRole: transition.requiredRoles?.[0],
                  isAuthorizedForCurrentUser: true,
                  metadata: { transition: transition.action, fromState: transition.from, toState: transition.to },
                });
              } else {
                // Guard passed — milestone recording may be possible
                if (guardName === 'milestoneRecorded' || guardName === 'checklistComplete') {
                  canRecordMilestone = true;
                }
                if (guardName === 'antiDuplicationSigned') {
                  canSignPendingDocument = true;
                }
              }
            } catch {
              // Guard evaluation failure — treat as blocking
              canExecute = false;
              blockingReasons.push({
                code: guardName,
                label: `${guardName} evaluation failed`,
                targetType: 'GUARD',
                targetCode: guardName,
              });
            }
          }
        }
      }

      // Include transition action in ID to prevent duplicates when multiple transitions evaluate same guard
      const transitionSuffix = `${transition.action}-${entityId}`

      if (transition.requiredMilestone) {
        canRecordMilestone = true;
        recommendations.push({
          id: `milestone-${transition.requiredMilestone}-${transitionSuffix}`,
          targetType: 'MILESTONE',
          targetCode: transition.requiredMilestone,
          label: `Record milestone: ${transition.requiredMilestone}`,
          mode: 'REQUIRED',
          reason: `Required before transition to ${transition.to}`,
          status: 'PENDING',
        });
      }

      if ((transition.requiredSignatures?.length ?? 0) > 0) {
        canSignPendingDocument = true;
        for (const sigReq of transition.requiredSignatures ?? []) {
          pendingActions.push({
            id: `signature-${sigReq.templateCode}-${transitionSuffix}`,
            type: 'DOCUMENT_SIGNATURE',
            code: sigReq.templateCode,
            label: `Sign ${sigReq.templateCode}`,
            description: `Required signature at stage ${sigReq.stage}`,
            status: 'PENDING',
            classification: 'ACTIONABLE_BY_ME',
            requiredRole: transition.requiredRoles?.[0],
            isAuthorizedForCurrentUser: true,
          });
        }
      }

      availableTransitions.push({
        transitionId: transition.action,
        name: transition.action,
        label: transition.metadata?.label || transition.action,
        fromState: transition.from,
        toState: transition.to,
        requiredRole: transition.requiredRoles?.[0] || '',
        isAllowed: canExecute,
        disabledReason: canExecute ? undefined : blockingReasons.map(b => b.label).join('; '),
        recipient: undefined,
        destination: {
          state: transition.to,
          label: undefined,
          targetRole: transition.requiredRoles?.[0],
        },
        reason: canExecute ? undefined : { required: true },
        supportingDocument: { allowed: true, required: (transition.requiredSignatures?.length ?? 0) > 0 },
        guards: {
          canExecute,
          blockingReasons: blockingReasons.map(b => ({
            code: b.code,
            label: b.label,
            targetType: b.targetType,
            targetCode: b.targetCode,
          })),
        },
      });
    }

    return { availableTransitions, pendingActions, canSignPendingDocument, canRecordMilestone, recommendations };
  }

  async buildEntityFallbackSnapshot(
    moduleCode: string,
    entityType: string,
    entityId: string,
    context: {
      userId?: number;
      userName?: string;
      userEmail?: string;
      role?: string;
      user?: any;
    }
  ): Promise<WorkflowSnapshot> {
    let stateCode = WORKFLOW_STAGE.INITIATION;
    let stateLabel = 'Initiation & Drafting';
    let isTerminal = false;
    let availableTransitions: WorkflowTransitionOption[] = [];
    let pendingActions: WorkflowPendingAction[] = [];
    let canSignPendingDocument = false;
    let canRecordMilestone = false;
    let recommendations: WorkflowRecommendationItem[] = [];

    // Local terminal classification, consistent with the main getSnapshot path:
    // only run-completion terminals close the run; AdministrativeApproval is a gate
    // terminal (M58) that does NOT close it. Read off the same shared constant so the two
    // terminality interpretations cannot drift.
    const LAND_SCHEDULE_RUN_COMPLETION_TERMINALS = new Set([
      WORKFLOW_STAGE.PUBLISHED,
      WORKFLOW_STAGE.REJECTED,
      WORKFLOW_STAGE.CANCELLED,
    ]) as ReadonlySet<WorkflowStage>;

    const canonicalModule = normalizeModuleCode(moduleCode);
    const canonicalEntityType = normalizeCheckableEntityType(entityType);

    // 1. Resolve domain state based on entityType / moduleCode
    if (canonicalModule === MODULE_CODES.LAND_SCHEDULE || canonicalEntityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE) {
      try {
        const proposal = await db.acq_proposal.findUnique({
          where: { proposal_id: entityId },
          select: { proposal_id: true, acq_mode_id: true, overall_status: true }
        }).catch(() => null);

        const proc = await db.process.findFirst({
          where: {
            entity_type: { in: [canonicalEntityType, entityType] },
            entity_id: entityId,
          },
          select: {
            id: true,
            flow_code: true,
            state: true,
            state_entered_at: true,
            claimed_by: true,
          },
          orderBy: {
            created_at: 'desc',
          },
        }).catch(() => null);

        // Review Item 8.4: If proposal or process instance does not exist,
        // flag NO_WORKFLOW_INSTANCE loud and clear to prevent masking missing instance bugs.
        if (!proposal || !proc) {
          stateCode = 'NO_WORKFLOW_INSTANCE';
          stateLabel = 'No active workflow process found — contact administrator';
        } else {
          stateCode = proc.state;
          const acqMode = proposal.acq_mode_id ? Number(proposal.acq_mode_id) : undefined;
          stateLabel = this.resolveStateLabel(stateCode, proc.flow_code, acqMode);
          isTerminal =
            proposal.overall_status === WORKFLOW_STAGE.APPROVED ||
            proposal.overall_status === WORKFLOW_STAGE.REJECTED ||
            LAND_SCHEDULE_RUN_COMPLETION_TERMINALS.has(stateCode as WorkflowStage);
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch acq_proposal or process', err);
        stateCode = 'NO_WORKFLOW_INSTANCE';
        stateLabel = 'No active workflow process found — contact administrator';
      }
    } else if (canonicalModule === MODULE_CODES.POSSESSION || canonicalEntityType === CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD) {
      try {
        const proc = await db.process.findFirst({
          where: {
            entity_type: { in: [canonicalEntityType, entityType] },
            entity_id: entityId,
          },
          select: { id: true, flow_code: true, state: true },
          orderBy: { created_at: 'desc' },
        }).catch(() => null);

        if (proc?.state) {
          stateCode = proc.state;
          stateLabel = this.resolveStateLabel(stateCode, proc.flow_code || MODULE_CODES.POSSESSION);
          isTerminal = stateCode === WORKFLOW_STAGE.SIGNED_LOCKED;
        } else {
          const record = await (db as any).record.findFirst({
            where: {
              OR: [
                { possession_id: entityId },
                { proposal_id: entityId }
              ]
            },
            orderBy: { entry_ts: 'desc' }
          }).catch(() => null);

          if (record?.status) {
            stateCode = record.status;
            stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.POSSESSION);
            isTerminal = stateCode === WORKFLOW_STAGE.SIGNED_LOCKED;
          } else {
            stateCode = WORKFLOW_STAGE.AWAITING_DISPATCH;
            stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.POSSESSION);
          }
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch possession record', err);
      }

      // Surface actionable items: pending geodesic/encroachment/checklist/signature
      // requirements evaluated against the live record (same assembler as other modules).
      const possessionTransitionResult = await this.buildTransitionOptions(
        MODULE_CODES.POSSESSION,
        stateCode,
        entityId,
        canonicalEntityType || CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
        { userId: context.userId, userName: context.userName, role: context.role }
      );
      availableTransitions = possessionTransitionResult.availableTransitions;
      pendingActions = possessionTransitionResult.pendingActions;
      canSignPendingDocument = possessionTransitionResult.canSignPendingDocument;
      canRecordMilestone = possessionTransitionResult.canRecordMilestone;
      recommendations = possessionTransitionResult.recommendations;
    } else if (canonicalModule === MODULE_CODES.RNR_PAYROLL || canonicalEntityType === CHECKABLE_ENTITY_TYPES.RNR_PAYROLL) {
      try {
        const proc = await db.process.findFirst({
          where: {
            entity_type: { in: [canonicalEntityType, entityType] },
            entity_id: entityId,
          },
          select: { id: true, flow_code: true, state: true },
          orderBy: { created_at: 'desc' },
        }).catch(() => null);

        if (proc?.state) {
          stateCode = proc.state;
          stateLabel = this.resolveStateLabel(stateCode, proc.flow_code || MODULE_CODES.RNR_PAYROLL);
          isTerminal = proc.state === WORKFLOW_STAGE.RNR_AWARD_APPROVED || proc.state === WORKFLOW_STAGE.PUBLISHED;
        } else {
          const pr = await (db as any).payroll.findFirst({
            where: {
              OR: [
                { id: entityId },
                { payroll_code: entityId }
              ]
            }
          }).catch(() => null);

          if (pr?.state) {
            stateCode = pr.state;
            stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.RNR_PAYROLL);
            isTerminal = pr.state === WORKFLOW_STAGE.RNR_AWARD_APPROVED || pr.state === WORKFLOW_STAGE.PUBLISHED;
          } else {
            stateCode = WORKFLOW_STAGE.DRAFTING;
            stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.RNR_PAYROLL);
          }
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch R&R payroll', err);
      }
    } else if (canonicalModule === MODULE_CODES.RNR_COLONY || canonicalEntityType === CHECKABLE_ENTITY_TYPES.RNR_COLONY) {
      try {
        const trimmed = entityId.trim();
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed);
        const colony = await (db as any).colony?.findFirst({
          where: isUuid
            ? { OR: [{ colony_id: trimmed }, { colony_code: trimmed.toUpperCase() }] }
            : { colony_code: { equals: trimmed, mode: 'insensitive' } },
          select: { colony_id: true, colony_code: true, status: true },
        }).catch(() => null);

        const candidateIds = Array.from(
          new Set([entityId, colony?.colony_id, colony?.colony_code].filter(Boolean))
        ) as string[];

        const proc = await db.process.findFirst({
          where: {
            entity_type: { in: [canonicalEntityType, entityType, MODULE_CODES.RNR_COLONY] },
            entity_id: { in: candidateIds },
          },
          select: { id: true, flow_code: true, state: true },
          orderBy: { created_at: 'desc' },
        }).catch(() => null);

        if (proc?.state) {
          stateCode = proc.state;
          stateLabel = this.resolveStateLabel(stateCode, proc.flow_code || MODULE_CODES.RNR_COLONY);
          isTerminal = stateCode === WORKFLOW_STAGE.ACTIVE || stateCode === WORKFLOW_STAGE.REJECTED;
        } else if (colony?.status) {
          stateCode = colony.status.toUpperCase();
          stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.RNR_COLONY);
          isTerminal = stateCode === WORKFLOW_STAGE.ACTIVE || stateCode === WORKFLOW_STAGE.REJECTED;
        } else {
          stateCode = WORKFLOW_STAGE.PENDING_APPROVAL;
          stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.RNR_COLONY);
        }

        const colonyTransitionResult = await this.buildTransitionOptions(
          proc?.flow_code || MODULE_CODES.RNR_COLONY,
          stateCode,
          colony?.colony_id || entityId,
          canonicalEntityType || CHECKABLE_ENTITY_TYPES.RNR_COLONY,
          { userId: context.userId, userName: context.userName, role: context.role }
        );
        availableTransitions = colonyTransitionResult.availableTransitions;
        pendingActions = colonyTransitionResult.pendingActions;
        canSignPendingDocument = colonyTransitionResult.canSignPendingDocument;
        canRecordMilestone = colonyTransitionResult.canRecordMilestone;
        recommendations = colonyTransitionResult.recommendations;
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch R&R colony', err);
        stateCode = WORKFLOW_STAGE.PENDING_APPROVAL;
        stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.RNR_COLONY);
      }
    } else if (canonicalModule === MODULE_CODES.COMPENSATION_PAYROLL || canonicalEntityType === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL) {
      try {
        const proc = await db.process.findFirst({
          where: {
            entity_type: { in: [canonicalEntityType, entityType] },
            entity_id: entityId,
          },
          select: { id: true, flow_code: true, state: true },
          orderBy: { created_at: 'desc' },
        }).catch(() => null);

        if (proc?.state) {
          stateCode = proc.state;
          stateLabel = this.resolveStateLabel(stateCode, proc.flow_code || MODULE_CODES.COMPENSATION_PAYROLL);
          isTerminal = proc.state === WORKFLOW_STAGE.AWARD_PUBLISHED || proc.state === WORKFLOW_STAGE.DRAFTING;
        } else {
          const cp = await (db as any).compensation_payroll.findFirst({
            where: {
              OR: [
                { id: entityId },
                { payroll_code: entityId }
              ]
            }
          }).catch(() => null);

          if (cp?.state) {
            stateCode = cp.state;
            stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.COMPENSATION_PAYROLL);
            isTerminal = cp.state === WORKFLOW_STAGE.AWARD_PUBLISHED || cp.state === WORKFLOW_STAGE.DRAFTING;
          } else {
            stateCode = WORKFLOW_STAGE.DRAFTING;
            stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.COMPENSATION_PAYROLL);
          }
        }

        // Populate transitions, pending actions, and user capabilities for COMPENSATION_PAYROLL
        const transitionResult = await this.buildTransitionOptions(
          proc?.flow_code || MODULE_CODES.COMPENSATION_PAYROLL,
          stateCode,
          entityId,
          canonicalModule,
          { userId: context.userId, userName: context.userName, role: context.role }
        );
        availableTransitions = transitionResult.availableTransitions;
        pendingActions = transitionResult.pendingActions;
        canSignPendingDocument = transitionResult.canSignPendingDocument;
        canRecordMilestone = transitionResult.canRecordMilestone;
        recommendations = transitionResult.recommendations;
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch compensation payroll', err);
      }
    } else if (canonicalModule === MODULE_CODES.EMPLOYMENT_APP || canonicalEntityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION) {
      try {
        const proc = await db.process.findFirst({
          where: {
            entity_type: { in: [canonicalEntityType, entityType, MODULE_CODES.EMPLOYMENT_APP] },
            entity_id: entityId,
          },
          select: { id: true, flow_code: true, state: true },
          orderBy: { created_at: 'desc' },
        }).catch(() => null);

        if (proc?.state) {
          stateCode = proc.state;
          stateLabel = this.resolveStateLabel(stateCode, proc.flow_code || MODULE_CODES.EMPLOYMENT_APP);
          isTerminal = proc.state === WORKFLOW_STAGE.APPOINTED || proc.state === WORKFLOW_STAGE.REJECTED;
        } else {
          const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entityId);
          const ea = await (db as any).application.findFirst({
            where: {
              OR: [
                ...(isUuid ? [{ application_id: entityId }] : []),
                { application_code: entityId }
              ]
            }
          }).catch(() => null);

          if (ea?.state) {
            stateCode = ea.state;
            stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.EMPLOYMENT_APP);
            isTerminal = ea.state === WORKFLOW_STAGE.APPOINTED || ea.state === WORKFLOW_STAGE.REJECTED;
          } else {
            stateCode = EMPLOYMENT_STATES.FORM_V_SUBMITTED;
            stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.EMPLOYMENT_APP);
          }
        }

        const employmentTransitionResult = await this.buildTransitionOptions(
          proc?.flow_code || MODULE_CODES.EMPLOYMENT_APP,
          stateCode,
          entityId,
          canonicalEntityType || CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          { userId: context.userId, userName: context.userName, role: context.role }
        );
        availableTransitions = employmentTransitionResult.availableTransitions;
        pendingActions = employmentTransitionResult.pendingActions;
        canSignPendingDocument = employmentTransitionResult.canSignPendingDocument;
        canRecordMilestone = employmentTransitionResult.canRecordMilestone;
        recommendations = employmentTransitionResult.recommendations;
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch employment application', err);
      }
    } else if (canonicalModule === MODULE_CODES.PROJECT || canonicalEntityType === CHECKABLE_ENTITY_TYPES.PROJECT) {
      try {
        const proj = await db.project.findFirst({
          where: { projCd: entityId }
        }).catch(() => null);

        if (proj) {
          stateCode = proj.status === 1 ? WORKFLOW_STAGE.ACTIVE : WORKFLOW_STAGE.DRAFT;
          stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.PROJECT);
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch project', err);
      }
    }

    // 2. Fetch history from workflow_action (DEC-40)
    let actions: WorkflowActionItem[] = [];
    try {
      if (db?.workflow_action?.findMany) {
        const history = await db.workflow_action.findMany({
          where: {
            process: { entity_id: entityId },
          },
          orderBy: { created_at: 'asc' },
          include: {
            actor: {
              select: { user_id: true, name: true, designation: true, mobile: true, email: true },
            },
          },
        });

        actions = history.map((h: any) => ({
          id: h.id,
          label: formatPhaseLabel(h.action || 'Action'),
          actionCode: h.action,
          status: 'COMPLETED' as const,
          completedAt: h.created_at.toISOString(),
          completedBy: String(h.actor_id || ''),
          completedUser: h.actor
            ? {
                id: h.actor.user_id,
                name: h.actor.name,
                designation: h.actor.designation ?? undefined,
                mobile: h.actor.mobile ?? undefined,
                email: h.actor.email ?? undefined,
              }
            : undefined,
          targetRecipientLabel: undefined,
          justification: h.justification ?? undefined,
        }));
      }
    } catch (err) {
      console.warn('[WorkflowSnapshot] Fallback: failed to fetch workflow_action', err);
    }

    const isMissingInstance = stateCode === 'NO_WORKFLOW_INSTANCE';

    const currentAssignmentNode: WorkflowAssignmentNode = {
      id: `assignment-${stateCode}`,
      stageName: stateLabel,
      assignedRole: isMissingInstance ? 'Administrator' : (context.role || 'Unassigned'),
      assignedUser: (!isMissingInstance && context.userId) ? { id: context.userId, name: context.userName || 'Assigned User' } : undefined,
      status: 'CURRENT',
      actions,
      pendingActions: []
    };

    return {
      context: { moduleCode, entityType, entityId },
      currentState: {
        stateCode,
        label: stateLabel,
        color: isMissingInstance ? 'amber' : 'blue',
        stepOrder: 1,
        isTerminal
      },
      currentAssignment: {
        assignedRole: currentAssignmentNode.assignedRole,
        assignedUser: currentAssignmentNode.assignedUser,
        isCurrentUserAssigned: isMissingInstance ? false : Boolean(context.userId),
        pendingActions,
        recommendations,
      },
      assignments: [currentAssignmentNode],
      pendingActions,
      availableTransitions,
      pendingWorkSummary: {
        actionableByMeCount: pendingActions.filter(a => a.classification === 'ACTIONABLE_BY_ME').length,
        waitingOnOthersCount: pendingActions.filter(a => a.classification === 'WAITING_ON_ASSIGNEE').length,
        completedCount: actions.length,
        blockedCount: pendingActions.filter(a => a.classification === 'BLOCKED_BY_PREREQUISITE').length,
      },
      currentUserCapabilities: {
        canPerformTransition: !isMissingInstance && !isTerminal,
        canSignPendingDocument,
        canRecordMilestone,
        activeRole: context.role,
      },
      nextSuggestedRecipient: null,
      fromUser: context.userId ? {
        id: context.userId,
        name: context.userName || 'Current User',
        role: context.role,
        taskCount: 0,
        completedCount: actions.filter(a => a.completedBy === String(context.userId)).length
      } : null,
      updatedAt: new Date().toISOString()
    };
  }
}

export const workflowFallbackSnapshotService = new WorkflowFallbackSnapshotService();
