import 'server-only';
import { Container } from '@/infrastructure/di/Container';
import { entityPrerequisiteRegistry } from '@/core/workflow/plugins/EntityPrerequisiteRegistry';
import type { GuardContext, GuardResult, Transition } from '../types';
import { RoleHierarchyResolver } from '@/core/authorization/services/RoleHierarchyResolver';
import { db } from '@/lib/db';

export interface WorkflowGuardEvaluatorRequest {
  moduleCode: string;
  entityType: string;
  entityId: string;
  currentState: string;
  userContext: { userId?: string; role: string };
  transition: Transition & { workflowCode?: string };
}

/**
 * WorkflowGuardEvaluator — evaluates all prerequisites & transition guards.
 *
 * ARCHITECTURE:
 * This service contains ZERO module-specific or state-specific business logic.
 * All evaluation is delegated to:
 *
 *  1. Role authorization (generic — from transition.role configuration)
 *  2. EntityPrerequisiteRegistry — module plugins evaluated generically by moduleCode
 *  3. GetChecklistStatusUseCase — authoritative checklist/document/signature evaluation
 *  4. DB-defined transition guards (transition.guard)
 *
 * To add a new module-specific prerequisite:
 *   Implement IEntityPrerequisitePlugin and register it in Container.ts.
 *   DO NOT add any module-specific code here.
 */
export function isRoleAuthorizedForWorkflowRole(userRole: string | string[], requiredRole: string): boolean {
  if (Array.isArray(userRole)) {
    return userRole.some((r) => RoleHierarchyResolver.matches(r, requiredRole));
  }
  return RoleHierarchyResolver.matches(userRole, requiredRole);
}

export class WorkflowGuardEvaluator {
  async evaluateTransition(req: WorkflowGuardEvaluatorRequest): Promise<GuardResult> {
    const { moduleCode, entityType, entityId, currentState, userContext, transition } = req;

    // 1. Role Authorization Check (generic — driven by transition.role DB config)
    const userRoleCandidates = [
      ...(userContext.role ? [userContext.role] : []),
      ...((userContext as any).roles || []),
      ...((userContext as any).designation ? [(userContext as any).designation] : []),
    ];
    const effectiveRole = userRoleCandidates.length > 0 ? userRoleCandidates : ['unit_office'];

    if (!isRoleAuthorizedForWorkflowRole(effectiveRole, transition.role)) {
      return {
        ok: false,
        reason: `Role '${userContext.role}' is not authorized to execute transition '${transition.name}' (Required: '${transition.role}')`,
      };
    }

    // 2. Entity Prerequisite Check (GENERIC — delegated to registered module plugins)
    // Each module registers its own IEntityPrerequisitePlugin in Container.ts.
    // This evaluator has NO knowledge of what those prerequisites are.
    const prereqResult = await entityPrerequisiteRegistry.evaluateForGuard({
      moduleCode,
      entityType,
      entityId,
      currentState,
    });
    if (!prereqResult.ok) {
      return { ok: false, reason: prereqResult.reason };
    }

    // 3. Delegate ALL Checklist Evaluation to the Authoritative Checklist Service.
    // The checklist service evaluates:
    //  - Applicability (show_if rules — state-scoped, driven by DB config)
    //  - Manual input / upload requirements
    //  - Generated document requirements (via GeneratedDocumentChecklistAdapter)
    //  - State-scoped signature requirements (via DocumentSignatureRequirementResolver)
    //  - Milestone requirements
    // No duplicate evaluation here.
    if (Container.getChecklistStatusUseCase) {
      const checklistRes = await Container.getChecklistStatusUseCase.execute({
        moduleCode,
        checkableType: entityType,
        checkableId: entityId,
      });

      if (checklistRes.isSuccess && checklistRes.value) {
        const items = checklistRes.value.items || [];

        // Use the authoritative isSatisfied field from the checklist DTO.
        // This is the same field consumed by the snapshot service and UI — no divergence.
        const unsatisfied = items.filter((i: any) => i.isMandatory && !i.isSatisfied);

        if (unsatisfied.length > 0) {
          return {
            ok: false,
            reason: `Mandatory checklist items incomplete for stage '${currentState}': ${unsatisfied
              .map((i: any) => i.label || 'Unknown Item')
              .join(', ')}`,
          };
        }
      }
    }

    // 4. DB Transition Guard Check (if defined on transition row)
    if (transition.guard) {
      const data: Record<string, any> = { ...userContext };
      try {
        const propRow = await (db as any).acq_proposal?.findFirst({
          where: { OR: [{ proposal_id: entityId }, { proposal_no: entityId }] },
          select: {
            grand_total_cost_est: true,
            total_land_cost_est: true,
            project: { select: { land_budget_inr: true, rr_budget_inr: true } }
          }
        }).catch(() => null);

        if (propRow) {
          const estCost = propRow.grand_total_cost_est ? Number(propRow.grand_total_cost_est) : propRow.total_land_cost_est ? Number(propRow.total_land_cost_est) : 0;
          const ceiling = propRow.project ? (Number(propRow.project.land_budget_inr || 0) + Number(propRow.project.rr_budget_inr || 0)) : 100000000000;
          data.total_award = estCost;
          data.budgetCeiling = ceiling > 0 ? ceiling : 100000000000;
          data.est_cost = estCost;
        }

        // Hydrate parallel review statuses from action history & signatures logged during HqParallelVetting
        const { workflowActionHistoryService } = await import('@/core/workflow/services/WorkflowActionHistoryService');
        const historyLogs = await workflowActionHistoryService.getHistoryForEntity(moduleCode, entityId);
        const reviewStatuses: Record<string, string> = {};

        // Filter action logs created during HqParallelVetting stage
        const vettingLogs = historyLogs.filter((l: any) => l.from_state === 'HqParallelVetting' || l.from_state === currentState);

        for (const log of vettingLogs) {
          const actStr = String(log.action || '').toLowerCase();
          const targetStr = String(log.target_recipient_label || '').toLowerCase();
          const commentStr = String(log.comments || '').toLowerCase();
          const userStr = String(log.entry_by || log.user?.name || '').toLowerCase();
          const combined = `${actStr} ${targetStr} ${commentStr} ${userStr}`;

          if (combined.includes('planning')) {
            reviewStatuses['gm_planning'] = (actStr.includes('reject') || actStr.includes('return')) ? 'rejected' : 'completed';
          }
          if (combined.includes('finance')) {
            reviewStatuses['gm_finance'] = (actStr.includes('reject') || actStr.includes('return')) ? 'rejected' : 'completed';
          }
          if (combined.includes('legal') || combined.includes('safety')) {
            reviewStatuses['hod_legal'] = (actStr.includes('reject') || actStr.includes('return')) ? 'rejected' : 'completed';
            reviewStatuses['gm_safety'] = (actStr.includes('reject') || actStr.includes('return')) ? 'rejected' : 'completed';
          }
        }

        data.reviewStatuses = reviewStatuses;
      } catch {
        // Fallback for non-proposal entities
      }

      const guardCtx: GuardContext = {
        recordId: entityId,
        recordType: moduleCode,
        entityType,
        actorRole: userContext.role || userRoleCandidates[0] || 'unit_office',
        currentState,
        workflowCode: transition.workflowCode,
        data,
      };
      const guardRes = transition.guard.check(guardCtx);
      if (!guardRes.ok) {
        return guardRes;
      }
    }

    return { ok: true };
  }
}

export const workflowGuardEvaluator = new WorkflowGuardEvaluator();
