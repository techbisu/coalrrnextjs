import 'server-only';
import { db } from '@/lib/db';
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES, normalizeModuleCode, normalizeCheckableEntityType } from '@/core/config/module-codes.config';
import type {
  WorkflowSnapshot,
  WorkflowAssignmentNode,
  WorkflowActionItem,
} from '../types/snapshot.types';

export class WorkflowFallbackSnapshotService {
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
          select: { proposal_id: true, overall_status: true }
        }).catch(() => null);

        if (proposal) {
          stateCode = proposal.overall_status || 'INITIATION';
          const fallbackPhaseNames: Record<string, string> = {
            INITIATION: 'Proposal Initiation & Drafting',
            CBA_PREPARATION: 'Preparation',
            DP_PREPARATION: 'Preparation',
            RFCTLARR_PREPARATION: 'Preparation',
          };
          stateLabel = fallbackPhaseNames[stateCode] || stateCode.replace(/_/g, ' ');
          // Run-completion terminals only (CR2-b): AdministrativeApproval is a
          // terminal-FLAGGED GATE on the LAND_SCHEDULE machines — the run continues past it
          // into gazette/deed/mutation. Use the same constant the main getSnapshot path uses
          // so the two terminality interpretations cannot drift.
          isTerminal =
            proposal.overall_status === 'APPROVED' ||
            proposal.overall_status === 'REJECTED' ||
            LAND_SCHEDULE_RUN_COMPLETION_TERMINALS.has(stateCode);
        } else {
          stateCode = 'NOT_FOUND';
          stateLabel = 'Entity Not Found';
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch acq_proposal', err);
      }
    } else if (canonicalModule === MODULE_CODES.POSSESSION || canonicalEntityType === CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD) {
      try {
        const record = await (db as any).record.findFirst({
          where: {
            OR: [
              { possession_id: entityId },
              { proposal_id: entityId }
            ]
          },
          orderBy: { entry_ts: 'desc' }
        });
        if (record?.status) {
          stateCode = record.status;
          const possessionLabels: Record<string, string> = {
            AWAITING_DISPATCH: 'Awaiting Dispatch',
            DISPATCHED: 'Dispatched',
            CAPTURED: 'Captured',
            GEOTAG_VERIFIED: 'Geotag Verified',
            SIGNED_LOCKED: 'Signed & Locked',
            INCOMPLETE: 'Incomplete / Follow-up'
          };
          stateLabel = possessionLabels[stateCode] || stateCode;
          isTerminal = stateCode === 'SIGNED_LOCKED';
        } else {
          stateCode = 'AWAITING_DISPATCH';
          stateLabel = 'Awaiting Dispatch';
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch possession record', err);
      }
    } else if (canonicalModule === MODULE_CODES.RNR_PAYROLL || canonicalEntityType === CHECKABLE_ENTITY_TYPES.RNR_PAYROLL) {
      try {
        const pr = await (db as any).payroll.findFirst({
          where: {
            OR: [
              { id: entityId },
              { payroll_code: entityId }
            ]
          }
        });
        if (pr?.state) {
          stateCode = pr.state;
          stateLabel = pr.state;
          isTerminal = pr.state === 'RnRAwardApproved' || pr.state === 'Published';
        } else {
          stateCode = 'Drafting';
          stateLabel = 'Drafting';
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch R&R payroll', err);
      }
    } else if (canonicalModule === MODULE_CODES.COMPENSATION_PAYROLL || canonicalEntityType === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL) {
      try {
        const cp = await (db as any).compensation_payroll.findFirst({
          where: {
            OR: [
              { id: entityId },
              { payroll_code: entityId }
            ]
          }
        });
        if (cp?.state) {
          stateCode = cp.state;
          stateLabel = cp.state;
          isTerminal = cp.state === 'AwardApproved' || cp.state === 'Disbursed';
        } else {
          stateCode = 'Drafting';
          stateLabel = 'Drafting';
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch compensation payroll', err);
      }
    } else if (canonicalModule === MODULE_CODES.EMPLOYMENT_APP || canonicalEntityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION) {
      try {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entityId);
        const ea = await (db as any).application.findFirst({
          where: {
            OR: [
              ...(isUuid ? [{ application_id: entityId }] : []),
              { application_code: entityId }
            ]
          }
        });
        if (ea?.state) {
          stateCode = ea.state;
          stateLabel = ea.state;
          isTerminal = ea.state === 'APPOINTED' || ea.state === 'REJECTED';
        } else {
          stateCode = 'Drafting';
          stateLabel = 'Drafting';
        }
      } catch (err) {
        console.warn('[WorkflowSnapshot] Fallback: failed to fetch employment application', err);
      }
    } else if (canonicalModule === MODULE_CODES.PROJECT || canonicalEntityType === CHECKABLE_ENTITY_TYPES.PROJECT) {
      try {
        const proj = await db.project.findFirst({
          where: { projCd: entityId }
        });
        if (proj) {
          stateCode = proj.status === 1 ? 'ACTIVE' : 'DRAFT';
          stateLabel = stateCode === 'ACTIVE' ? 'Active Project' : 'Draft Project';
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
          label: h.action?.replace(/_/g, ' ') || 'Action',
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

    const currentAssignmentNode: WorkflowAssignmentNode = {
      id: `assignment-${stateCode}`,
      stageName: stateLabel,
      assignedRole: context.role || 'Unassigned',
      assignedUser: context.userId ? { id: context.userId, name: context.userName || 'Assigned User' } : undefined,
      status: 'CURRENT',
      actions,
      pendingActions: []
    };

    return {
      context: { moduleCode, entityType, entityId },
      currentState: {
        stateCode,
        label: stateLabel,
        color: 'blue',
        stepOrder: 1,
        isTerminal
      },
      currentAssignment: {
        assignedRole: currentAssignmentNode.assignedRole,
        assignedUser: currentAssignmentNode.assignedUser,
        isCurrentUserAssigned: Boolean(context.userId),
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
        canPerformTransition: true,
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
