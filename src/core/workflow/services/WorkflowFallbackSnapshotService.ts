import 'server-only';
import { db } from '@/lib/db';
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES, normalizeModuleCode, normalizeCheckableEntityType, WORKFLOW_STATES } from '@/core/config/module-codes.config';
import { resolveFlow } from '../spine/registry';
import type {
  WorkflowSnapshot,
  WorkflowAssignmentNode,
  WorkflowActionItem,
} from '../types/snapshot.types';

/**
 * Formats a raw workflow stateCode into a clean title-case human label
 * when no flow definition state metadata is available.
 */
export function formatPhaseLabel(stateCode: string): string {
  if (!stateCode) return '';
  if (stateCode === 'NO_WORKFLOW_INSTANCE') {
    return 'No active workflow process found — contact administrator';
  }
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
    let stateCode = 'INITIATION';
    let stateLabel = 'Initiation & Drafting';
    let isTerminal = false;

    // Local terminal classification, consistent with the main getSnapshot path:
    // only run-completion terminals close the run; AdministrativeApproval is a gate
    // terminal (M58) that does NOT close it. Read off the same shared constant so the two
    // terminality interpretations cannot drift.
    const LAND_SCHEDULE_RUN_COMPLETION_TERMINALS = new Set([
      'Published',
      'Rejected',
      'Cancelled',
    ]) as ReadonlySet<string>;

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
            proposal.overall_status === 'APPROVED' ||
            proposal.overall_status === 'REJECTED' ||
            LAND_SCHEDULE_RUN_COMPLETION_TERMINALS.has(stateCode);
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
          isTerminal = stateCode === WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED;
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
            isTerminal = stateCode === WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED;
          } else {
            stateCode = WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH;
            stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.POSSESSION);
          }
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch possession record', err);
      }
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
          isTerminal = proc.state === 'RnRAwardApproved' || proc.state === 'Published';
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
            isTerminal = pr.state === 'RnRAwardApproved' || pr.state === 'Published';
          } else {
            stateCode = 'Drafting';
            stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.RNR_PAYROLL);
          }
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch R&R payroll', err);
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
          isTerminal = proc.state === 'AwardApproved' || proc.state === 'Disbursed';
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
            isTerminal = cp.state === 'AwardApproved' || cp.state === 'Disbursed';
          } else {
            stateCode = 'Drafting';
            stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.COMPENSATION_PAYROLL);
          }
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch compensation payroll', err);
      }
    } else if (canonicalModule === MODULE_CODES.EMPLOYMENT_APP || canonicalEntityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION) {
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
          stateLabel = this.resolveStateLabel(stateCode, proc.flow_code || MODULE_CODES.EMPLOYMENT_APP);
          isTerminal = proc.state === 'APPOINTED' || proc.state === 'REJECTED';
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
            isTerminal = ea.state === 'APPOINTED' || ea.state === 'REJECTED';
          } else {
            stateCode = 'Drafting';
            stateLabel = this.resolveStateLabel(stateCode, MODULE_CODES.EMPLOYMENT_APP);
          }
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch employment application', err);
      }
    } else if (canonicalModule === MODULE_CODES.PROJECT || canonicalEntityType === CHECKABLE_ENTITY_TYPES.PROJECT) {
      try {
        const proj = await db.project.findFirst({
          where: { projCd: entityId }
        }).catch(() => null);

        if (proj) {
          stateCode = proj.status === 1 ? 'ACTIVE' : 'DRAFT';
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
        pendingActions: [],
        recommendations: []
      },
      assignments: [currentAssignmentNode],
      pendingActions: [],
      availableTransitions: [],
      pendingWorkSummary: {
        actionableByMeCount: 0,
        waitingOnOthersCount: 0,
        completedCount: actions.length,
        blockedCount: 0
      },
      currentUserCapabilities: {
        canPerformTransition: !isMissingInstance && !isTerminal,
        canSignPendingDocument: false,
        canRecordMilestone: false,
        activeRole: context.role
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
