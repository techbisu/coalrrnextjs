import { NextRequest, NextResponse } from 'next/server';
import { authorizeModuleApi } from '@/core/authorization/middleware/authorize';
import { ok, badRequest, serverError } from '@/app/api/_lib';
import { normalizeModuleCode } from '@/core/config/module-codes.config';
import { z } from 'zod';
import { hasAnyRole, hasPermission } from '@/core/authorization/utils/auth-user-guards';
import { db } from '@/lib/db';
import { workflowSpineEngine } from '@/infrastructure/di/modules/workflow.di'
import { FLOWS } from '@/core/workflow/spine/registry'
import { transitionRouter } from '@/core/workflow/services/TransitionRouter'
import { isMultiTargetState } from '@/core/config/workflow-mapping.config'
import type { FlowDefinition } from '@/core/workflow/spine/types'

const WorkflowTransitionSchema = z.object({
  moduleCode: z.string().min(1),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  transition: z.string().min(1), // Target Phase code, 'forward', 'return', or 'return_to_previous'
  action: z.enum(['FORWARD', 'RETURN', 'PEER_FORWARD']).optional(),
  role: z.string().optional(),
  /** Required on every workflow forward/return action (schema-level, unconditional, BR-29 >= 20 chars). */
  comments: z
    .string({ error: "A justification comment is required for every workflow forward or return action." })
    .trim()
    .min(1, "A justification comment is required for every workflow forward or return action.")
    .refine((s) => s.length === 0 || s.trim().length >= 20, {
      message: "BR-29: Justification must be at least 20 characters",
    }),
  area_cd: z.string().optional(),
  mine_cd: z.string().optional(),
  unit_cd: z.string().optional(),
  // Section 4.3: routing mode. AUTO (default) = system routes to the computed
  // desks/users; SUGGEST = forwarder picks WITHIN the computed set;
  // OVERRIDE = privileged reassign outside the set (always timeline-logged).
  mode: z.enum(['auto', 'suggest', 'override']).default('auto'),
  assignees: z.array(z.union([z.string(), z.number()])).optional(),
  overrideTarget: z
    .object({ userId: z.number().int().positive(), reason: z.string().min(3) })
    .optional(),
  // DEPRECATED free-form recipient picking: rejected unless override mode.
  target_user_id: z.string().optional(),
  target_role: z.string().optional(),
  target_mines: z.array(z.string()).optional(),
  recommendations: z.array(z.any()).optional(),
  /** Optional supporting file: verified file_record id, attached to this action. */
  supportingFileId: z.string().min(1).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = WorkflowTransitionSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(`Invalid transition parameters: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
    }

    const {
      moduleCode,
      entityType,
      entityId,
      transition: targetPhase,
      action: requestedAction,
      comments,
      mode,
      assignees: requestedAssignees,
      overrideTarget,
      target_user_id,
      target_role,
      supportingFileId,
    } = parsed.data;

    // DEPRECATED free-form recipient picking: `target_user_id` bypassed the
    // computed-desk contract (Section 4.3), so it is rejected outside override
    // mode — the only sanctioned path for routing outside the computed set.
    if (target_user_id && mode !== 'override') {
      return badRequest(
        'target_user_id is deprecated outside override mode: use mode=suggest with assignees (within the computed set) or mode=override with overrideTarget { userId, reason } (privileged, always timeline-logged).'
      );
    }

    if (mode === 'suggest' && (!requestedAssignees || requestedAssignees.length === 0)) {
      return badRequest(
        'mode=suggest requires `assignees` (choose within the computed set — GET route-preview returns it).'
      );
    }

    const normalizedModule = normalizeModuleCode(moduleCode);
    const auth = await authorizeModuleApi(normalizedModule, 'transition');
    if (!auth.success) {
      return auth.response;
    }

    const actorId = Number(auth.user?.id);
    if (!auth.user?.id || !Number.isFinite(actorId) || isNaN(actorId)) {
      return NextResponse.json({ error: 'Unauthorized actor' }, { status: 401 });
    }

    if (mode === 'override') {
      if (!overrideTarget) {
        return badRequest('mode=override requires `overrideTarget: { userId, reason }`.');
      }
      if (!hasPermission(auth.user, 'proposal.reassign' as any)) {
        return NextResponse.json(
          { error: 'Forbidden: proposal.reassign permission required to override workflow assignment.' },
          { status: 403 }
        );
      }
    }

    // Reject apex executive roles: paper sanctions must be recorded by vetting/nodal officers
    if (hasAnyRole(auth.user, ['director', 'cmd', 'board'])) {
      return badRequest(
        'Apex executive roles (director, cmd, board) do not perform digital workflow transitions directly. External paper sanctions must be recorded by authorized vetting/nodal officers.'
      );
    }

    const proc = await db.process.findFirst({
      where: {
        entity_type: entityType,
        entity_id: entityId,
        flow_code: normalizedModule,
      },
      orderBy: { created_at: 'desc' },
    });
    if (!proc) {
      return badRequest('No active workflow process found for this entity');
    }

    const justification = comments.trim();

    const rawTransition = targetPhase.trim();
    const lowerTransition = rawTransition.toLowerCase();
    const isSymbolicReturn =
      lowerTransition === 'return' || lowerTransition === 'return_to_previous';
    const isSymbolicForward = lowerTransition === 'forward';
    const isReturnIntent = requestedAction === 'RETURN' || isSymbolicReturn;

    const flow = (FLOWS as Record<string, FlowDefinition | undefined>)[proc.flow_code];
    let resolvedTargetState = rawTransition;
    let resolvedAction: string = isReturnIntent
      ? 'RETURN'
      : requestedAction ?? 'FORWARD';

    if (isSymbolicReturn) {
      const returnEdge = flow?.transitions.find(
        (t) =>
          t.from === proc.state &&
          (t.action.toUpperCase() === 'RETURN' ||
            t.action.toLowerCase().startsWith('return'))
      );
      if (!returnEdge) {
        return badRequest(`Current phase "${proc.state}" has no return target`);
      }
      resolvedTargetState = returnEdge.to;
      resolvedAction = 'RETURN';
    } else if (isSymbolicForward) {
      if (requestedAction === 'PEER_FORWARD') {
        const peerEdge = flow?.transitions.find(
          (t) => t.from === proc.state && t.action.toUpperCase() === 'PEER_FORWARD'
        );
        if (!peerEdge) {
          return badRequest(`Current phase "${proc.state}" has no peer forward target`);
        }
        resolvedTargetState = peerEdge.to;
        resolvedAction = 'PEER_FORWARD';
      } else {
        const forwardCandidates = (flow?.transitions ?? []).filter(
          (t) =>
            t.from === proc.state &&
            t.to !== proc.state &&
            t.action.toUpperCase() !== 'RETURN' &&
            t.action.toUpperCase() !== 'REJECT' &&
            t.action.toUpperCase() !== 'ESCALATE' &&
            t.action.toUpperCase() !== 'PEER_FORWARD' &&
            t.action.toUpperCase() !== 'REQUEST_REVIEW' &&
            !t.action.toLowerCase().includes('reject') &&
            !t.action.toLowerCase().startsWith('return')
        );
        const forwardEdge =
          forwardCandidates.find(
            (t) => t.action.toUpperCase() === 'FORWARD' && t.metadata?.variant === 'primary'
          ) ??
          forwardCandidates.find((t) => t.action.toUpperCase() === 'FORWARD') ??
          forwardCandidates.find((t) => t.metadata?.variant === 'primary') ??
          forwardCandidates[0];
        if (!forwardEdge) {
          return badRequest(`Current phase "${proc.state}" has no forward target`);
        }
        resolvedTargetState = forwardEdge.to;
        resolvedAction =
          forwardEdge.action.toUpperCase() === 'FORWARD' ? 'FORWARD' : forwardEdge.action;
      }
    } else if (!requestedAction && !isReturnIntent && flow?.transitions) {
      const matchingEdges = flow.transitions.filter(
        (t) => t.from === proc.state && t.to === resolvedTargetState
      );
      if (matchingEdges.length > 0) {
        const hasForwardOrPeer = matchingEdges.some(
          (t) =>
            t.action.toUpperCase() === 'FORWARD' ||
            t.action.toUpperCase() === 'PEER_FORWARD'
        );
        const hasOnlyReturn = matchingEdges.every(
          (t) =>
            t.action.toUpperCase() === 'RETURN' ||
            t.action.toLowerCase().startsWith('return')
        );
        if (hasOnlyReturn) {
          resolvedAction = 'RETURN';
        } else if (!hasForwardOrPeer) {
          const specializedForward = matchingEdges.find(
            (t) =>
              t.action.toUpperCase() !== 'REJECT' &&
              !t.action.toLowerCase().includes('reject')
          );
          if (specializedForward) {
            resolvedAction = specializedForward.action;
          }
        }
      }
    }

    // GAP 2: Wire MULTI_TARGET fan-out — dispatch per-mine concurrence tasks
    // when forwarding into a multi-target state (e.g. CrossCollieryVerification).
    // Creates one pending manual_milestone per adjacent mine desk so adjacent
    // colliery managers receive Form-VII concurrence signature tasks.
    // Created INSIDE the transaction below so fan-out and spine route are atomic.
    let routeDesks: any[] = []
    let routeResult: any = null

    await db.$transaction(async (tx: any) => {
      if (isMultiTargetState(resolvedTargetState)) {
        const route = await transitionRouter.resolveRoute({
          entityType,
          entityId,
          targetStateOrPhase: resolvedTargetState,
          actorUserId: actorId,
          intent: 'forward',
          action: resolvedAction,
        })
        routeDesks = route.desks.filter(
          (d: any) => d.scope.level === 'UNIT' && d.scope.mineCd
        )
        for (const desk of routeDesks) {
          await tx.manual_milestone.create({
            data: {
              entity_type: entityType,
              entity_id: entityId,
              milestone_type: 'FORM_VII_CONCURRENCE',
              outcome: 'PENDING',
              authority_name: `Multi-mine concurrence: ${desk.scope.mineCd}`,
              reference_no: desk.scope.mineCd,
              entry_by: String(actorId),
              remarks: JSON.stringify({
                mine_cd: desk.scope.mineCd,
                area_cd: desk.scope.areaCd,
                routing_type: 'MULTI_TARGET',
                vacant: desk.vacant,
                assignee_count: desk.assignees.length,
              }),
            },
          })
        }
      }

      routeResult = await workflowSpineEngine.route({
        processId: proc.id,
        action: resolvedAction,
        toState: resolvedTargetState,
        actorId,
        actorRoles: auth.user.roles || ['Surveyor'],
      actorPermissions: auth.user.permissions || [],
      justification,
      meta: {
        mode,
        assignees: requestedAssignees,
        overrideTarget,
        supportingFileId,
        multiTargetDesks: routeDesks,
      },
    });
    });

    if (!routeResult.isSuccess) {
      const err = routeResult.error;
      return badRequest(typeof err === 'string' ? err : 'Transition failed');
    }

    const routedAssignees =
      mode === 'override' && overrideTarget
        ? [overrideTarget.userId]
        : requestedAssignees && requestedAssignees.length > 0
          ? requestedAssignees.map((a) => Number(a))
          : [actorId];

    return ok({
      success: true,
      mode,
      routedAssignees,
      ...routeResult.value,
    });
  } catch (e: any) {
    console.error('[WorkflowTransition] Error:', e?.message, e?.stack);
    // SECURITY: Don't leak internal error details to client
    return serverError('An internal error occurred during workflow transition');
  }
}
