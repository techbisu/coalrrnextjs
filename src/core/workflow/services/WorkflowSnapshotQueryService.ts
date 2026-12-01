import 'server-only';
import { db } from '@/lib/db';
import { normalizeModuleCode, normalizeCheckableEntityType } from '@/core/config/module-codes.config';
import { resolveFlow, getAllowedTransitions } from '../spine/registry';
import { GUARDS } from '../spine/guards';
import { loadEntityScope } from './TransitionRouter';
import { workflowFallbackSnapshotService } from './WorkflowFallbackSnapshotService';
import { isMultiTargetState } from '@/core/config/workflow-mapping.config';
import type {
  WorkflowSnapshot,
  WorkflowPendingAction,
  WorkflowTransitionOption,
} from '../types/snapshot.types';

function guardToPendingActionType(guardName: string): 'DOCUMENT_SIGNATURE' | 'MILESTONE' | 'CHECKLIST' {
  const g = guardName.toLowerCase();
  if (g.includes('sign') || g.includes('document') || g.includes('attest')) return 'DOCUMENT_SIGNATURE';
  if (g.includes('milestone')) return 'MILESTONE';
  return 'CHECKLIST';
}

function extractTargetCode(t: any, guardName: string): string | undefined {
  const g = guardName.toLowerCase();
  if (g.includes('sign') || g.includes('document') || g.includes('attest')) {
    return t.requiredSignatures?.[0]?.templateCode;
  }
  if (g.includes('milestone')) {
    return t.requiredMilestone;
  }
  return guardName;
}

export class WorkflowSnapshotQueryService {
  async getSnapshot(
    moduleCode: string,
    entityType: string,
    entityId: string,
    context: {
      userId?: number;
      userName?: string;
      userEmail?: string;
      role?: string;
      user?: any;
    },
    options?: {
      allowRepair?: boolean;
    },
  ): Promise<WorkflowSnapshot> {
    const canonicalModule = normalizeModuleCode(moduleCode);
    const canonicalEntityType = normalizeCheckableEntityType(entityType);

    if (options?.allowRepair) {
      const { workflowRepairService } = await import('./WorkflowRepairService');
      await workflowRepairService.repairWorkflow({
        moduleCode: canonicalModule,
        entityType: canonicalEntityType,
        entityId,
        userId: context.userId,
        role: context.role,
      });
    }

    // 1. Get base snapshot from fallback (state, label, history, assignments)
    const base = await workflowFallbackSnapshotService.buildEntityFallbackSnapshot(
      canonicalModule,
      canonicalEntityType,
      entityId,
      context,
    );

    // 2. If no workflow instance or terminal, return base unchanged
    if (base.currentState.stateCode === 'NO_WORKFLOW_INSTANCE' || base.currentState.isTerminal) {
      return base;
    }

    try {
      // 3. Resolve the process
      const proc = await db.process.findFirst({
        where: { entity_type: { in: [canonicalEntityType, entityType] }, entity_id: entityId },
        orderBy: { created_at: 'desc' },
        select: { id: true, flow_code: true, state: true },
      });

      if (!proc) {
        return base;
      }

      // 4. Resolve flow definition
      let flow: any;
      try {
        flow = resolveFlow(proc.flow_code);
      } catch {
        // Flow resolution may fail (e.g. LAND_SCHEDULE needs acqModeId) — return base
        return base;
      }

      if (!flow) {
        return base;
      }

      // 5. Get allowed transitions from current state
      const transitions = getAllowedTransitions(flow, proc.state);
      if (!transitions || transitions.length === 0) {
        return base;
      }

      // 6. Evaluate transitions, guards, and build pending actions
      const userRoles = (context.user?.roles || []).filter(Boolean) as string[];
      const userId = context.userId ?? 0;

      // Load entity scope once for MULTI_TARGET recipient resolution
      const entityScope = await loadEntityScope(entityId, canonicalEntityType).catch(() => ({
        areaCd: null,
        mineCd: null,
        crossCollieryCds: [],
      }));

      const availableTransitions: WorkflowTransitionOption[] = [];
      const pendingActions: WorkflowPendingAction[] = [];

      for (const t of transitions) {
        const blockingReasons: Array<{
          code: string;
          label: string;
          targetType?: string;
          targetCode?: string;
        }> = [];
        let canExecute = true;

        // Evaluate each guard on the edge
        if (t.guards && t.guards.length > 0) {
          for (const guardName of t.guards) {
            const guardFn = (GUARDS as Record<string, any>)[guardName];
            if (guardFn) {
              try {
                const res = await guardFn({
                  entityType: canonicalEntityType,
                  entityId: entityId,
                  flowCode: proc.flow_code,
                  fromState: proc.state,
                  toState: t.to,
                  actorId: userId,
                  actorRoles: userRoles,
                  edge: t,
                });
                if (!res.passed) {
                  canExecute = false;
                  blockingReasons.push({
                    code: guardName,
                    label: res.reason || guardName,
                    targetType: guardToPendingActionType(guardName),
                    targetCode: extractTargetCode(t, guardName),
                  });
                }
              } catch (err: any) {
                canExecute = false;
                blockingReasons.push({
                  code: guardName,
                  label: `Guard evaluation error: ${err.message}`,
                  targetType: 'CHECKLIST',
                  targetCode: guardName,
                });
              }
            }
          }
        }

        // Role authorization
        const isAuthorized =
          !t.requiredRoles || t.requiredRoles.length === 0
            ? true
            : t.requiredRoles.some((r: string) =>
                userRoles.some((ur) => ur.toLowerCase() === r.toLowerCase()),
              );

        // Build MULTI_TARGET recipient for cross-colliery destinations
        let routingType: 'FORCED' | 'CHOICE' | 'MULTI_TARGET' | string | undefined;
        let recipient: {
          required: boolean;
          selectionType?: 'AREA' | 'MINE' | 'CASCADE_AREA_MINE_UNIT' | 'USER' | null;
          allowedAreaCds?: readonly string[];
          allowedMineCds?: readonly string[];
        } | undefined;

        if (isMultiTargetState(t.to)) {
          routingType = 'MULTI_TARGET';
          const crossCollieryCds = entityScope.crossCollieryCds || [];
          const areaCds = new Set<string>();
          if (crossCollieryCds.length > 0) {
            // Derive area codes from adjacent mines if available
            for (const cd of crossCollieryCds) {
              areaCds.add(cd); // mine cds may double as area identifiers in some configs
            }
          }
          recipient = {
            required: true,
            selectionType: 'MINE',
            allowedMineCds: crossCollieryCds.length > 0 ? crossCollieryCds : undefined,
            allowedAreaCds: areaCds.size > 0 ? Array.from(areaCds) : undefined,
          };
        }

        // Build pending actions for unmet requirements
        if (!canExecute || !isAuthorized) {
          if (blockingReasons.length > 0) {
            for (const br of blockingReasons) {
              pendingActions.push({
                id: `pending-${proc.state}-${t.action}-${br.code}`,
                type: br.targetType as any,
                code: br.code,
                label: br.label,
                status: 'BLOCKED',
                classification: isAuthorized
                  ? ('ACTIONABLE_BY_ME' as const)
                  : canExecute
                    ? ('WAITING_ON_ASSIGNEE' as const)
                    : ('NOT_AUTHORIZED' as const),
                isAuthorizedForCurrentUser: isAuthorized,
                requiredRole: t.requiredRoles?.[0],
                metadata: { transition: t.action, fromState: t.from, toState: t.to },
              });
            }
          } else if (!isAuthorized) {
            pendingActions.push({
              id: `pending-role-${proc.state}-${t.action}`,
              type: 'CHECKLIST',
              code: 'ROLE_NOT_AUTHORIZED',
              label: `Requires role: ${t.requiredRoles?.join(', ')}`,
              status: 'BLOCKED',
              classification: 'NOT_AUTHORIZED' as const,
              isAuthorizedForCurrentUser: false,
              requiredRole: t.requiredRoles?.[0],
              metadata: { transition: t.action, fromState: t.from, toState: t.to },
            });
          }
        }

        availableTransitions.push({
          transitionId: `${t.action}:${t.from}:${t.to}`,
          name: t.action,
          label: (t.metadata as any)?.label || t.action,
          fromState: t.from,
          toState: t.to,
          requiredRole: t.requiredRoles?.[0] || '',
          isAllowed: isAuthorized && canExecute,
          disabledReason: !isAuthorized
            ? 'Role not authorized for this transition'
            : !canExecute
              ? 'Guards not satisfied'
              : undefined,
          guards: {
            canExecute,
            blockingReasons:
              blockingReasons.length > 0 ? blockingReasons : undefined,
          },
          destination: { state: t.to, targetRole: t.requiredRoles?.[0] },
          ...(routingType ? { routingType } : {}),
          ...(recipient ? { recipient } : {}),
        });
      }

      // 7. Build capabilities
      const canPerformTransition = availableTransitions.some((ta) => ta.isAllowed);
      const canSignPendingDocument = pendingActions.some(
        (p) => p.type === 'DOCUMENT_SIGNATURE' && p.classification === 'ACTIONABLE_BY_ME',
      );
      const canRecordMilestone = pendingActions.some(
        (p) => p.type === 'MILESTONE' && p.classification === 'ACTIONABLE_BY_ME',
      );

      // 8. Build summary
      const actionableByMeCount = pendingActions.filter(
        (p) => p.classification === 'ACTIONABLE_BY_ME',
      ).length;
      const waitingOnOthersCount = pendingActions.filter(
        (p) => p.classification === 'WAITING_ON_ASSIGNEE',
      ).length;
      const blockedCount = pendingActions.filter(
        (p) => p.classification === 'NOT_AUTHORIZED',
      ).length;

      // 9. Merge into base snapshot
      return {
        ...base,
        availableTransitions,
        pendingActions,
        currentAssignment: {
          ...base.currentAssignment,
          pendingActions,
        },
        currentUserCapabilities: {
          canPerformTransition,
          canSignPendingDocument,
          canRecordMilestone,
          activeRole: context.role,
        },
        pendingWorkSummary: {
          actionableByMeCount,
          waitingOnOthersCount,
          blockedCount,
          completedCount: base.pendingWorkSummary?.completedCount || 0,
        },
        updatedAt: new Date().toISOString(),
      };
    } catch (err: any) {
      // Unexpected error — return base snapshot unchanged (preserve existing behavior)
      console.error('[WorkflowSnapshotQueryService] assembler failed, using fallback:', err);
      return base;
    }
  }
}

export const workflowSnapshotQueryService = new WorkflowSnapshotQueryService();
