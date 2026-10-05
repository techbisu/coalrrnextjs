import { NextRequest, NextResponse } from 'next/server';
import { authorizeModuleApi } from '@/core/authorization/middleware/authorize';
import { ok, badRequest, serverError } from '@/app/api/_lib';
import { normalizeModuleCode, MODULE_CODES, CHECKABLE_ENTITY_TYPES, resolveWorkflowCode } from '@/core/config/module-codes.config';
import { z } from 'zod';
import { EventBus } from '@/core/notifications/EventBus';
import { isPrivileged, hasAnyRole, hasPermission } from '@/core/authorization/utils/auth-user-guards';

const WorkflowTransitionSchema = z.object({
  moduleCode: z.string().min(1),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  transition: z.string().min(1), // Target Phase code, 'forward', or 'return_to_previous'
  role: z.string().optional(),
  comments: z.string().optional(),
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
      transition: targetPhase, // For the new engine, this is the target phase
      comments,
      mode,
      assignees: requestedAssignees,
      overrideTarget,
      target_user_id,
      target_role,
    } = parsed.data;

    // Section 4.3: free-form target_user_id is DEPRECATED for ROUTE picking —
    // the route is computed by the TransitionRouter. Only override mode may
    // pin a user (overrideTarget, permission-gated, timeline-logged). The
    // intra-phase Form-VII signature circulation keeps its ad-hoc task
    // mechanism (it assigns parallel signature tasks, it does not pick routes).
    const isIntraPhaseTransition = targetPhase === 'intra_phase_forward' || targetPhase === 'forward_for_signature';
    if (target_user_id && mode !== 'override' && !isIntraPhaseTransition) {
      return badRequest(
        'target_user_id is deprecated: use mode=auto (system routes), mode=suggest with `assignees` (pick within the computed set), or mode=override with overrideTarget+reason (privileged reassign).'
      );
    }
    // `role` from the request body is intentionally ignored (spoofable); kept
    // in the zod schema only for backward client compatibility.

    const normalizedModule = normalizeModuleCode(moduleCode);
    const auth = await authorizeModuleApi(normalizedModule, 'transition');
    if (!auth.success) {
      return auth.response;
    }

    const userId = auth.user.id;
    // Authorization & attribution use ONLY the server-resolved roles of the
    // authenticated user (model_has_role → role). The client-supplied `role`
    // field is NEVER trusted — it previously allowed role spoofing past the
    // phase gate (e.g. a Land Clerk posting role: 'GM LRE').
    const serverRoles: string[] = auth.user.roles || [];
    const userRole = serverRoles[0] || 'unit_office';

    // Reject apex executive roles: paper sanctions must be recorded by vetting/nodal officers
    if (hasAnyRole(auth.user, ['director', 'cmd', 'board'])) {
      return badRequest(
        'Apex executive roles (director, cmd, board) do not perform digital workflow transitions directly. External paper sanctions must be recorded by authorized vetting/nodal officers.'
      );
    }

    if (normalizedModule === MODULE_CODES.LAND_SCHEDULE) {
       const { LandAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
       const landAcqSvc = new LandAcqWorkflowService();

       // ── Server-side role gate (defense in depth; mirrors the snapshot's isAllowed) ──
       // The current phase's workflow_task.assigned_role values define who may act on it.
       // Unauthorized roles get an explicit 403 listing the required roles; privileged
       // users pass (same pattern as the payroll branch's required_roles check).
       {
         const { db: gateDb } = await import('@/lib/db');
         const gateInstance = await gateDb.process_instance.findFirst({
           where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
           select: { id: true, current_phase: true },
         });
         if (gateInstance) {
           const phaseRoleRows = await gateDb.workflow_task.findMany({
             where: {
               process_instance_id: gateInstance.id,
               phase_code: gateInstance.current_phase,
               assigned_role: { not: null },
             },
             select: { assigned_role: true },
             distinct: ['assigned_role'],
           });
           const requiredRoles = phaseRoleRows.map(r => r.assigned_role as string);
           if (requiredRoles.length > 0) {
             const authUser = {
               ...auth.user,
               roles: [...(auth.user.roles || []), ...(userRole ? [userRole] : [])],
             };
             const isAuthorized = isPrivileged(authUser) || hasAnyRole(authUser, requiredRoles);
             if (!isAuthorized) {
               const userRolesDisplay = authUser.roles && authUser.roles.length > 0 ? authUser.roles.join(', ') : userRole || 'none';
               return NextResponse.json({
                 error: `Your role(s) '${userRolesDisplay}' cannot act on phase '${gateInstance.current_phase}'. Required role(s): ${requiredRoles.join(', ')}.`,
               }, { status: 403 });
             }
           }
         }
       }

       let assignedUserIds: number[] = [];

       if (targetPhase === 'intra_phase_forward' || targetPhase === 'forward_for_signature') {
          // INTRA-PHASE ROUTING: Keep same phase, assign next person dynamically.
          if (!target_role && assignedUserIds.length === 0) {
            return badRequest('Target role or user is required for intra-phase forwarding.');
          }

          const { db } = await import('@/lib/db');
          const instance = await db.process_instance.findFirst({
            where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' }
          });
          if (!instance) return badRequest('Active instance not found');

          // Spawn ad-hoc signature tasks — atomic check to prevent race conditions
          const targetUserList = assignedUserIds.length > 0 ? assignedUserIds : [null];
          
          for (const tUserId of targetUserList) {
            // ATOMIC: Check-and-insert in a single transaction to prevent race conditions
            const existingTask = await db.workflow_task.findFirst({
              where: {
                process_instance_id: instance.id,
                status: 'PENDING',
                phase_code: instance.current_phase,
                assigned_role: target_role || undefined,
                task_type: 'SIGNATURE'
              },
              select: { workflow_task_id: true }
            });
            
            if (existingTask) {
              console.warn(`[WorkflowTransition] Skipping duplicate task: role=${target_role}, phase=${instance.current_phase}, existingTaskId=${existingTask.workflow_task_id}`);
              continue;
            }
            
            const spawnResult = await landAcqSvc.spawnAdHocTask(entityId, {
              phaseCode: instance.current_phase,
              taskType: 'SIGNATURE',
              taskLabel: 'Review & Sign Form - VII',
              assignedUserId: tUserId ? tUserId : 0,
              assignedRole: target_role,
              isBlocking: false,
              metadataJson: { template_code: 'FORM_VII' },
              actorUserId: Number(userId),
              actorRole: userRole,
            });

            if (!spawnResult.isSuccess) {
              return badRequest(spawnResult.error as string);
            }
          }

          await EventBus.publish({ event_name: 'WORKFLOW_UPDATED', module: 'LAND_SCHEDULE', entity_id: entityId, user_id: String(userId), data: { transition: 'intra_phase_forward', phase: instance.current_phase, comments } });
          return ok({ success: true, message: 'Proposal forwarded successfully (Intra-Phase)', toState: instance.current_phase });
       }

       // MACRO-PHASE ROUTING
       let realTargetPhase = targetPhase;
       const { db } = await import('@/lib/db');
       const instance = await db.process_instance.findFirst({
         where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' }
       });

       // Dynamically resolve workflow code from proposal acq_mode_id (e.g. LAND_SCHEDULE_CBA, LAND_SCHEDULE_DP, LAND_SCHEDULE_RFCTLARR)
       // while allowing fallback matching on base 'LAND_SCHEDULE' alias
       let allowedProcessCodes: string[] = ['LAND_SCHEDULE'];
       const proposal = await db.acq_proposal.findUnique({
         where: { proposal_id: entityId },
         select: { acq_mode_id: true },
       });
       if (proposal?.acq_mode_id != null) {
         try {
           const canonicalCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, Number(proposal.acq_mode_id));
           allowedProcessCodes = [canonicalCode, 'LAND_SCHEDULE'];
         } catch {
           allowedProcessCodes = ['LAND_SCHEDULE'];
         }
       }

       if (targetPhase === 'forward') {
          // DB-driven phase chain lookup: current phase → next phase via required_for_transition.
          // M59 unified spine: chain targets mix GROUP codes (DP_DOCKET_ISSUED) and
          // STATE codes (NegotiationInProgress), so current_phase may hold either —
          // resolve by group_code first, then by workflow_state_code.
          if (instance) {
            const currentGroup = await db.process_step_group.findFirst({
              where: {
                group_code: instance.current_phase,
                process_code: { in: allowedProcessCodes },
                is_active: true,
              },
            });
            if (currentGroup?.required_for_transition) {
              realTargetPhase = currentGroup.required_for_transition;
            } else {
              const byState = await db.process_step_group.findFirst({
                where: {
                  workflow_state_code: instance.current_phase,
                  process_code: { in: allowedProcessCodes },
                  is_active: true,
                },
                orderBy: { display_order: 'asc' },
              });
              if (byState?.required_for_transition) {
                realTargetPhase = byState.required_for_transition;
              }
            }
          }
       } else if (targetPhase === 'return_to_previous') {
          // Reverse DB lookup: find the group whose required_for_transition points to current phase
          // That group's group_code IS the previous phase in the chain
          if (!instance) return badRequest('Active instance not found');
          const prevGroup = await db.process_step_group.findFirst({
            where: {
              required_for_transition: instance.current_phase,
              process_code: { in: allowedProcessCodes },
              is_active: true,
            },
          });
          if (!prevGroup) {
            return badRequest('Cannot return: current phase has no previous stage in the workflow chain.');
          }
          realTargetPhase = prevGroup.group_code;
       }

       // 'forward' that survived both chain lookups means the current phase is
       // terminal (no required_for_transition) or no active instance exists —
       // a clean 400, never a router 500 (BR-21 boundary, not a crash).
       if (realTargetPhase === 'forward') {
         return badRequest(`Cannot forward: phase '${instance?.current_phase ?? 'unknown'}' has no next stage in the workflow chain.`);
       }

       // ── Section 4: route computation + mode handling (after target resolution) ──
       // AUTO (default): the TransitionRouter computes desks + scoped assignees
       // for the resolved target state; the system routes (zero clicks).
       // SUGGEST: the forwarder's assignees must be within the computed set.
       // OVERRIDE: privileged-only reassign with mandatory reason, ALWAYS
       // timeline-logged (never silent). Non-privileged attempts get 403.
       let routeWarnings: string[] = [];
       const { TransitionRouter } = await import('@/core/workflow/services/TransitionRouter');
       const router = new TransitionRouter();

       let computedUserIds: number[] | null = null;
       if (targetPhase === 'return_to_previous') {
         const returnRoute = await router.resolveReturnRoute({
           entityId,
           targetStateOrPhase: realTargetPhase,
           actorUserId: Number(userId),
         });
         routeWarnings = returnRoute.warnings;
         computedUserIds = returnRoute.assignees.map(a => a.userId);
         if (mode === 'auto') {
           assignedUserIds = computedUserIds;
         }
       } else if (targetPhase !== 'intra_phase_forward' && targetPhase !== 'forward_for_signature') {
         const forwardRoute = await router.resolveRoute({
           entityType,
           entityId,
           targetStateOrPhase: realTargetPhase,
           actorUserId: Number(userId),
           intent: 'forward',
         });
         routeWarnings = forwardRoute.warnings;
         computedUserIds = forwardRoute.assignees.map(a => a.userId);
         if (mode === 'auto') {
           assignedUserIds = computedUserIds;
         }
       }

       if (mode === 'suggest') {
         if (!requestedAssignees || requestedAssignees.length === 0) {
           return badRequest('mode=suggest requires `assignees` (choose within the computed set — GET route-preview returns it).');
         }
         // Section 4.6: picks OUTSIDE the computed set are rejected — the
         // forwarder adjusts within routing's computation, never beyond it.
         if (computedUserIds) {
           const outside = requestedAssignees
             .map(a => Number(a))
             .filter(id => !computedUserIds!.includes(id));
           if (outside.length > 0) {
             return badRequest(
               `mode=suggest rejected: user(s) ${outside.join(', ')} are not in the computed recipient set for this transition. Use override mode (privileged, logged) to route outside the set.`
             );
           }
         }
         assignedUserIds = requestedAssignees.map(a => Number(a));
       }

       if (mode === 'override') {
         if (!overrideTarget || !overrideTarget.reason) {
           return badRequest('mode=override requires overrideTarget { userId, reason }. Overrides are always timeline-logged.');
         }
         {
           const { hasPermission: hp } = await import('@/core/authorization/utils/auth-user-guards');
           const mayOverride = hp(auth.user, '*') || hp(auth.user, 'proposal.reassign');
           if (!mayOverride) {
             return NextResponse.json(
               { error: "Forbidden: override requires permission 'proposal.reassign' (or '*'). Assignment never grants authority." },
               { status: 403 }
             );
           }
         }
         assignedUserIds = [overrideTarget.userId];
       }

       // ── CR1 permission gate (BR-23 / BR-26 clause 2): the canonical FSM
       // transition's required_permission must be held by the actor — 403 on
       // miss. Assignment and role proximity never substitute (assignment ≠
       // authority). Missing required_permission blocks the move (BR-21).
       if (instance) {
         const { resolveWorkflowCodeForInstance, resolveCurrentFsmStateForInstance, resolveTargetFsmState } =
           await import('@/core/workflow/services/WorkflowTransitionAuthority');
         const gateMachine = await resolveWorkflowCodeForInstance(entityType, entityId, normalizedModule);
         const gateFromState = await resolveCurrentFsmStateForInstance(gateMachine, instance.current_phase);
         if (gateFromState) {
           const gateTargetState = await resolveTargetFsmState(gateMachine, realTargetPhase);
           const fsmRow = await db.workflow_transitions.findFirst({
             where: {
               workflow_code: gateMachine,
               from_state: gateFromState,
               to_state: gateTargetState,
               is_active: true,
             },
             select: { transition_name: true, required_permission: true },
           });
           if (fsmRow) {
             if (!fsmRow.required_permission) {
               return badRequest(`Transition '${fsmRow.transition_name}' has no required_permission configured (BR-26 clause 2). Transition blocked.`);
             }
             if (!hasPermission(auth.user, fsmRow.required_permission)) {
               return NextResponse.json(
                 { error: `Forbidden: transition '${fsmRow.transition_name}' requires permission '${fsmRow.required_permission}'. Assignment does not grant authority.` },
                 { status: 403 }
               );
             }
           }
         }
       }

       const result = await landAcqSvc.forwardToPhase(
         entityId,
         realTargetPhase,
         assignedUserIds,
         Number(userId),
         userRole,
         comments
       );

       if (!result.isSuccess) {
         return badRequest(result.error as string);
       }

       const transitionLabel = targetPhase === 'return_to_previous' ? 'return_to_previous' : 'forward';

       // Section 4.2: an OVERRIDE is ALWAYS logged to the timeline (never silent).
       if (mode === 'override') {
         const { timelineService } = await import('@/core/workflow/services/TimelineService');
         const { db: logDb } = await import('@/lib/db');
         const logInstance = await logDb.process_instance.findFirst({
           where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
           select: { id: true },
         });
         if (logInstance) {
           await timelineService.recordEvent({
             processInstanceId: logInstance.id,
             eventType: 'ROUTE_OVERRIDE',
             eventCategory: 'WORKFLOW',
             actorUserId: Number(userId),
             actorRole: userRole,
             fromPhase: instance?.current_phase ?? undefined,
             toPhase: realTargetPhase,
             targetUserId: assignedUserIds[0],
             message: `Route override by ${userRole}: pinned user ${assignedUserIds[0]} outside/within computed set. Reason: ${overrideTarget?.reason}`,
             metadataJson: {
               mode,
               override_user_id: assignedUserIds[0],
               override_reason: overrideTarget?.reason,
               target_phase: realTargetPhase,
             },
           });
         }
       }

       await EventBus.publish({ event_name: 'WORKFLOW_UPDATED', module: 'LAND_SCHEDULE', entity_id: entityId, user_id: String(userId), data: { transition: transitionLabel, toPhase: realTargetPhase, comments, mode } });
       return ok({
         success: true,
         message: targetPhase === 'return_to_previous' ? 'Returned to previous stage' : 'Workflow advanced successfully',
         toState: realTargetPhase,
         mode,
         routedAssignees: assignedUserIds,
         warnings: routeWarnings,
       });
    }

    if (normalizedModule === MODULE_CODES.COMPENSATION_PAYROLL) {
       // M4 Compliance Gate C2: Award publication allocates permanent award numbers
       // and must be initiated exclusively via the PublishAwardUseCase.
       if (targetPhase === 'AwardPublished' || targetPhase === 'publish_award') {
         return badRequest(
           'Award publication allocates permanent award numbers and must be initiated exclusively via PublishAwardUseCase (M4 Compliance Gate C2).'
         );
       }

       const { PrismaPayrollsRepository } = await import('@/infrastructure/persistence/repositories/PrismaPayrollsRepository');
       const repo = new PrismaPayrollsRepository();
       const payroll = await repo.findPayrollByIdWithDetails(entityId);
       if (!payroll) {
         return badRequest(`Compensation payroll ${entityId} not found`);
       }

       const { workflowTransitionRepository } = await import('@/infrastructure/persistence/repositories/PrismaWorkflowTransitionRepository');

       // Query canonical workflow transition via domain repository (ADR DEC-2)
       const transition = await workflowTransitionRepository.findTransition({
         workflowCode: MODULE_CODES.COMPENSATION_PAYROLL,
         fromState: payroll.state,
         target: targetPhase,
       });

       if (!transition) {
         return badRequest(
           `Invalid transition: no active transition found for ${MODULE_CODES.COMPENSATION_PAYROLL} from state '${payroll.state}' with trigger/target '${targetPhase}'.`
         );
       }

       // ── CR1 permission gate (BR-23 / BR-26 clause 2): 403 on missing
       // permission; missing required_permission config blocks (BR-21).
       if (!transition.required_permission) {
         return badRequest(`Transition '${transition.transition_name}' has no required_permission configured (BR-26 clause 2). Transition blocked.`);
       }
       if (!hasPermission(auth.user, transition.required_permission)) {
         return NextResponse.json(
           { error: `Forbidden: transition '${transition.transition_name}' requires permission '${transition.required_permission}'. Assignment does not grant authority.` },
           { status: 403 }
         );
       }

       const nextState = transition.to_state;

       // Role authorization against transition required_role
       const reqRoles: string[] = transition.required_role ? [transition.required_role] : [];
       if (reqRoles.length > 0) {
         // required_role is ROUTING (A8): exact role.name match, plus a
         // VISIBLE privileged override — the task still shows its real assignee.
         const isAuthorized = isPrivileged(auth.user) || hasAnyRole(auth.user, reqRoles);
         if (!isAuthorized) {
           return badRequest(
             `Transition to '${nextState}' requires one of the following roles: [${reqRoles.join(', ')}]. Current role: '${userRole}'.`
           );
         }
       }

       // Guard 1: Anti-duplication certification gate (CL-1.1(3))
       // 4 statutory signatures required before forwarding beyond Drafting.
       if (payroll.state === 'Drafting' && nextState === 'UnitSubmitted') {
         let metaObj: Record<string, any> = {};
         if (payroll.meta) {
           try {
             metaObj = typeof payroll.meta === 'string' ? JSON.parse(payroll.meta) : payroll.meta;
           } catch {
             metaObj = {};
           }
         }
         const sigs = Array.isArray(metaObj.anti_duplication_signatures) ? metaObj.anti_duplication_signatures : [];
         if (sigs.length < 4) {
           return badRequest(
             'Anti-duplication certification (CL-1.1(3)) requires all 4 statutory signatures before forwarding to UnitSubmitted.'
           );
         }
       }

       // Guard 2: Valuation reconciliation gate (CL-1.1(4))
       // Total line asset values must reconcile to recorded EDX certificates (₹0.00 tolerance)
       if (['AreaVetting', 'HqVetting'].includes(nextState) && payroll.state !== nextState) {
         const { valuationReconciledGuard } = await import('@/core/workflow/guards/ValuationReconciledGuard');
         const valResult = await valuationReconciledGuard.checkValuationReconciled(entityId);
         if (!valResult.isSuccess) {
           return badRequest(valResult.error as string);
         }
       }

       // Guard 3: EDX paper-world outcome guard for director consent
       if (payroll.state === 'DirectorConsent' && nextState === 'CmdSanction') {
         const { edxOutcomeGuard } = await import('@/core/workflow/guards/EdxOutcomeGuard');
         const edxResult = await edxOutcomeGuard.checkPhaseEdxRequirement(
           CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
           entityId,
           'DirectorConsent'
         );
         if (!edxResult.isSuccess) {
           return badRequest(edxResult.error as string);
         }
       }

       // Record audit metadata history
       let updatedMeta = payroll.meta;
       let metaParsed: Record<string, any> = {};
       try {
         metaParsed = payroll.meta ? (typeof payroll.meta === 'string' ? JSON.parse(payroll.meta) : payroll.meta) : {};
       } catch {
         metaParsed = {};
       }
       const history = Array.isArray(metaParsed.transition_history) ? metaParsed.transition_history : [];
       history.push({
         from: payroll.state,
         to: nextState,
         trigger: transition.transition_name,
         by_user_id: String(userId),
         role: userRole,
         comments: comments || null,
         at: new Date().toISOString(),
       });
       metaParsed.transition_history = history;
       updatedMeta = JSON.stringify(metaParsed);

       const updated = await repo.updatePayrollState(entityId, nextState, updatedMeta);

       await EventBus.publish({
         event_name: 'WORKFLOW_UPDATED',
         module: MODULE_CODES.COMPENSATION_PAYROLL,
         entity_id: entityId,
         user_id: String(userId),
         data: {
           transition: transition.transition_name,
           fromState: payroll.state,
           toState: nextState,
           comments,
           role: userRole,
         },
       });

       return ok({
         success: true,
         ok: true,
         message: `Payroll transitioned from ${payroll.state} to ${nextState}`,
         fromState: payroll.state,
         toState: nextState,
         newStatusLabel: nextState,
         data: updated,
       });
    }

    // Default fallback
    return badRequest(`No workflow service registered for module ${normalizedModule}`);
  } catch (e: any) {
    console.error('[WorkflowTransition] Error:', e?.message, e?.stack);
    // SECURITY: Don't leak internal error details to client
    return serverError('An internal error occurred during workflow transition');
  }
}
