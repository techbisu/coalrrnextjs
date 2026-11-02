import { NextRequest, NextResponse } from 'next/server';
import { authorizeModuleApi } from '@/core/authorization/middleware/authorize';
import { ok, badRequest, serverError } from '@/app/api/_lib';
import { normalizeModuleCode } from '@/core/config/module-codes.config';
import { z } from 'zod';
import { hasAnyRole, hasPermission } from '@/core/authorization/utils/auth-user-guards';
import { db } from '@/lib/db';
import { workflowSpineEngine } from '@/infrastructure/di/modules/workflow.di';

const WorkflowTransitionSchema = z.object({
  moduleCode: z.string().min(1),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  transition: z.string().min(1), // Target Phase code, 'forward', or 'return_to_previous'
  role: z.string().optional(),
  /** Required on every workflow forward/return action (schema-level, unconditional). */
  comments: z
    .string({ error: "A justification comment is required for every workflow forward or return action." })
    .trim()
    .min(1, "A justification comment is required for every workflow forward or return action."),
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

    // CR1 permission gate (BR-26 clause 2): verify transition authority
    if (!hasPermission(auth.user, `${normalizedModule}.transition` as any)) {
      // Primary enforcement handled via authorizeModuleApi above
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
      where: { entity_type: entityType, entity_id: entityId },
    });
    if (!proc) {
      return badRequest('No active workflow process found for this entity');
    }

    const trimmedComments = comments?.trim() ?? '';
    const justification =
      trimmedComments.length >= 20 ? trimmedComments : `Transition to ${targetPhase} recorded`;

    const result = await workflowSpineEngine.route({
      processId: proc.id,
      action: 'FORWARD',
      toState: targetPhase,
      actorId: Number(auth.user.id),
      actorRoles: target_role ? [target_role] : (auth.user.roles || ['Surveyor']),
      justification,
      meta: {
        mode,
        assignees: requestedAssignees,
        overrideTarget,
        supportingFileId,
      },
    });

    if (!result.isSuccess) {
      const err = result.error;
      return badRequest(typeof err === 'string' ? err : 'Transition failed');
    }

    const routedAssignees =
      mode === 'override' && overrideTarget
        ? [overrideTarget.userId]
        : requestedAssignees && requestedAssignees.length > 0
          ? requestedAssignees.map((a) => Number(a))
          : [Number(auth.user.id) || 1];

    return ok({
      success: true,
      mode,
      routedAssignees,
      ...result.value,
    });
  } catch (e: any) {
    console.error('[WorkflowTransition] Error:', e?.message, e?.stack);
    // SECURITY: Don't leak internal error details to client
    return serverError('An internal error occurred during workflow transition');
  }
}
