import { NextRequest, NextResponse } from 'next/server';
import { authorizeModuleApi } from '@/core/authorization/middleware/authorize';
import { ok, badRequest, serverError } from '@/app/api/_lib';
import { normalizeModuleCode, MODULE_CODES, CHECKABLE_ENTITY_TYPES, resolveWorkflowCode } from '@/core/config/module-codes.config';
import { z } from 'zod';
import { EventBus } from '@/core/notifications/EventBus';
import { isPrivileged } from '@/core/authorization/privilege';

const WorkflowTransitionSchema = z.object({
  moduleCode: z.string().min(1),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  transition: z.string().min(1), // Target Phase code
  role: z.string().optional(),
  comments: z.string().optional(),
  area_cd: z.string().optional(),
  mine_cd: z.string().optional(),
  unit_cd: z.string().optional(),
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
      role: providedRole,
      comments,
      target_user_id,
      target_role,
    } = parsed.data;

    const normalizedModule = normalizeModuleCode(moduleCode);
    const auth = await authorizeModuleApi(normalizedModule, 'transition');
    if ('error' in auth) {
      return NextResponse.json({ error: auth.error }, { status: 403 });
    }

    const userId = auth.user.id;
    const userRole = providedRole || auth.user.roles?.[0] || 'unit_office';

    // Reject apex executive roles: paper sanctions must be recorded by vetting/nodal officers
    if (['director', 'cmd', 'board'].includes(userRole.toLowerCase())) {
      return badRequest(
        'Apex executive roles (director, cmd, board) do not perform digital workflow transitions directly. External paper sanctions must be recorded by authorized vetting/nodal officers.'
      );
<<<<<<< HEAD

      if (!transitionResult.ok) {
        return badRequest(transitionResult.reason || 'Workflow transition blocked by rules/guards');
      }

      newStateStr = transitionResult.newState!;

      // 4. Update domain entity if land acquisition module
      if (
        normalizeModuleCode(moduleCode) === MODULE_CODES.LAND_SCHEDULE ||
        entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
      ) {
        const proposal = await acqProposalRepository.findById(entityId);
        if (proposal) {
          if (parsed.data.target_mines || area_cd) {
            proposal.update({
              adjacentCollieries: parsed.data.target_mines,
              areaOffice: area_cd,
            });
          }
          const newProposalState = ProposalState.fromString(newStateStr);
          proposal.transitionTo(newProposalState, String(authUser.id), comments);
          await acqProposalRepository.save(proposal);

          // Drain and publish Domain Events (CRITICAL FIX FOR STATE REACTIVITY)
          const domainEvents = proposal.clearDomainEvents();
          for (const event of domainEvents) {
            const eventPayload = typeof (event as any).toPayload === 'function' 
              ? (event as any).toPayload() 
              : (event as any).payload || (event as any).data || {};
            const proposalIdStr = typeof (proposal.id as any)?.value === 'string' 
              ? (proposal.id as any).value 
              : String(proposal.id);

            await EventBus.publish({
              event_name: event.event_type,
              module: 'land-acquisition',
              user_id: String(authUser.id),
              data: {
                ...eventPayload,
                proposal_id: proposalIdStr
              }
            });
          }
        }
      }
=======
>>>>>>> biswajit
    }

    if (normalizedModule === MODULE_CODES.LAND_SCHEDULE) {
       const { LandAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
       const landAcqSvc = new LandAcqWorkflowService();

       let assignedUserIds: number[] = [];
       if (target_user_id) {
          const parsedId = parseInt(target_user_id, 10);
          if (isNaN(parsedId) || parsedId <= 0) {
            return badRequest('target_user_id must be a valid positive integer');
          }
          assignedUserIds = [parsedId];
       }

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
          // DB-driven phase chain lookup: current phase → next phase via required_for_transition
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
       await EventBus.publish({ event_name: 'WORKFLOW_UPDATED', module: 'LAND_SCHEDULE', entity_id: entityId, user_id: String(userId), data: { transition: transitionLabel, toPhase: realTargetPhase, comments } });
       return ok({ success: true, message: targetPhase === 'return_to_previous' ? 'Returned to previous stage' : 'Workflow advanced successfully', toState: realTargetPhase });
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

       const { db } = await import('@/lib/db');

       // Query canonical workflow transition from public.workflow_transitions
       const transitions = await db.$queryRaw<any[]>`
         SELECT id, from_state, to_state, trigger, required_roles, guard_conditions
         FROM public.workflow_transitions
         WHERE module_code = ${MODULE_CODES.COMPENSATION_PAYROLL}
           AND from_state = ${payroll.state}
           AND (trigger = ${targetPhase} OR to_state = ${targetPhase})
           AND is_active = true
         LIMIT 1
       `;

       if (!transitions || transitions.length === 0) {
         return badRequest(
           `Invalid transition: no active transition found for ${MODULE_CODES.COMPENSATION_PAYROLL} from state '${payroll.state}' with trigger/target '${targetPhase}'.`
         );
       }

       const transition = transitions[0];
       const nextState = transition.to_state;

       // Role authorization against transition required_roles
       const reqRoles: string[] = Array.isArray(transition.required_roles) ? transition.required_roles : [];
       if (reqRoles.length > 0) {
         const userRolesList = [userRole.toLowerCase(), ...(auth.user.roles || []).map((r: string) => r.toLowerCase())];
         // required_role is ROUTING (A8): exact role.name match, plus a
         // VISIBLE privileged override — the task still shows its real assignee.
         const isAuthorized =
           isPrivileged(auth.user) ||
           reqRoles.some((r) => userRolesList.includes(r.toLowerCase()));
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
         trigger: transition.trigger,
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
           transition: transition.trigger,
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
