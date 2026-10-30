import 'server-only'
import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { nowEpoch } from '@/shared/utils/epoch'
import { EventBus } from '@/core/notifications/EventBus'
import { isPrivileged, hasRole, hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { timelineService } from './TimelineService'
import { TransitionRouter, type ResolvedRoute } from './TransitionRouter'
import { TaskWorkflowEngine } from '../TaskWorkflowEngine'
import { edxOutcomeGuard } from '../guards/EdxOutcomeGuard'
import { SectionRegistry } from '../sections/SectionRegistry'
import { sealDossierUseCase, SEAL_TRIGGER_STATES } from './SealDossierUseCase'
import {
  resolveWorkflowCodeForInstance,
  resolveCurrentFsmStateForInstance,
  resolveTargetFsmState,
  resolveActorPermissionNames,
} from './WorkflowTransitionAuthority'
import {
  type CanonicalRoutingAction,
  normalizeRoutingAction,
} from '@/shared/schemas/routing-action.schema'
import { randomUUID } from 'node:crypto'

export interface RoutingActionParams {
  processInstanceId?: string
  entityType: string
  entityId: string
  action: string
  toGroup?: string
  toState?: string
  targetPhase?: string
  mode?: 'AUTO' | 'SUGGEST' | 'OVERRIDE'
  justification: string
  recommendation?: string
  user: {
    id: string | number
    name?: string | null
    email?: string | null
    roles?: string[]
    permissions?: string[]
  }
  reviewerUserId?: string | number
  assignedUserIds?: (string | number)[]
  parentReturnId?: string
  supersedesId?: string
  supportingFileId?: string
}

export interface RoutingActionResult {
  routingActionId: string
  actionType: CanonicalRoutingAction
  fromState?: string | null
  toState?: string | null
  fromGroup?: string | null
  toGroup?: string | null
  status: string
  locationProjection: string
  tasksSpawned?: number
  routeSnapshot?: Record<string, unknown>
}

function sanitizeRoutingAction(action: any): any {
  if (!action) return null;
  const sanitized = {
    ...action,
    actioned_by: action.actioned_by != null ? Number(action.actioned_by) : null,
    actioned_ts: action.actioned_ts != null ? Number(action.actioned_ts) : null,
  };
  if (sanitized.parent_action) {
    sanitized.parent_action = {
      ...sanitized.parent_action,
      actioned_by: sanitized.parent_action.actioned_by != null ? Number(sanitized.parent_action.actioned_by) : null,
      actioned_ts: sanitized.parent_action.actioned_ts != null ? Number(sanitized.parent_action.actioned_ts) : null,
    };
  }
  if (sanitized.superseded_by) {
    sanitized.superseded_by = {
      ...sanitized.superseded_by,
      actioned_by: sanitized.superseded_by.actioned_by != null ? Number(sanitized.superseded_by.actioned_by) : null,
      actioned_ts: sanitized.superseded_by.actioned_ts != null ? Number(sanitized.superseded_by.actioned_ts) : null,
    };
  }
  return sanitized;
}

export class RoutingActionService {
  private transitionRouter = new TransitionRouter()
  private taskEngine = new TaskWorkflowEngine()

  /**
   * Main entry point for executing any routing action (FORWARD, RETURN, ESCALATE, REVIEW_REQUEST, REVIEW_RESPONSE).
   */
  async executeAction(
    params: RoutingActionParams
  ): Promise<Result<RoutingActionResult, { message: string; statusCode: number; details?: any }>> {
    try {
      const {
        entityType,
        entityId,
        justification,
        recommendation,
        user,
        mode = 'AUTO',
        reviewerUserId,
        assignedUserIds,
        parentReturnId,
        supersedesId,
        supportingFileId,
      } = params

      // Invariant: Justification must be non-empty and >= 20 characters
      // Exemption (A6): actor === 'SYSTEM' or mode === 'AUTO' or justification prefixed with 'SYSTEM_'
      // bypass the human >= 20 character rule using standardized system audit tokens.
      const isSystemActor =
        String(user?.id ?? '').toUpperCase() === 'SYSTEM' ||
        String((user as any)?.username ?? '').toUpperCase() === 'SYSTEM' ||
        String((params as any)?.actor ?? '').toUpperCase() === 'SYSTEM' ||
        mode === 'AUTO' ||
        (justification && justification.trim().startsWith('SYSTEM_'))

      let trimmedJustification = justification ? justification.trim() : ''
      if (isSystemActor) {
        if (!trimmedJustification || trimmedJustification.length < 20) {
          trimmedJustification = trimmedJustification
            ? (trimmedJustification.startsWith('SYSTEM_') ? trimmedJustification : `SYSTEM_EVENT: ${trimmedJustification}`)
            : 'SYSTEM_EVENT: Automated stage progression'
        }
      } else if (trimmedJustification.length < 20) {
        return Fail({
          statusCode: 400,
          message: 'Justification must contain at least 20 non-whitespace characters (BR-29).',
        })
      }

      // Resolve Process Instance
      let instance = params.processInstanceId
        ? await db.process_instance.findUnique({
            where: { id: params.processInstanceId },
            include: { process_definition: true },
          })
        : await db.process_instance.findFirst({
            where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
            include: { process_definition: true },
          })

      if (!instance) {
        return Fail({
          statusCode: 404,
          message: `Process instance not found for entity ${entityType}:${entityId}.`,
        })
      }

      const canonicalAction = normalizeRoutingAction(params.action)
      const actorUserId = typeof user.id === 'number' ? user.id : parseInt(String(user.id), 10) || 1
      const actorRole = (user.roles && user.roles[0]) || 'User'
      const nowTs = nowEpoch()

      // ──────────────────────────────────────────────────────────────────────────
      // 1. REVIEW_REQUEST: Advisory review forward WITHOUT state advancement
      // ──────────────────────────────────────────────────────────────────────────
      if (canonicalAction === 'REVIEW_REQUEST') {
        const targetReviewer = reviewerUserId
          ? typeof reviewerUserId === 'number'
            ? reviewerUserId
            : parseInt(String(reviewerUserId), 10)
          : null

        const taskResult = await this.taskEngine.spawnAdHocTask({
          processInstanceId: instance.id,
          phaseCode: instance.current_phase,
          taskType: 'REVIEW',
          taskLabel: `Advisory Review: ${trimmedJustification.slice(0, 60)}...`,
          assignedUserId: targetReviewer ?? actorUserId,
          isBlocking: false, // Non-blocking: does not block formal forward
          metadataJson: {
            is_advisory: true,
            requested_by: actorUserId,
            recommendation,
          },
          actorUserId,
          actorRole,
        })

        if (!taskResult.isSuccess) {
          return Fail({
            statusCode: 500,
            message: `Failed to spawn advisory review task: ${taskResult.error}`,
          })
        }

        const routingActionId = randomUUID()
        const locationProjection = `${instance.current_phase} (Out for review with ${targetReviewer ? `User #${targetReviewer}` : 'Reviewer'})`

        await db.workflow_routing_action.create({
          data: {
            routing_action_id: routingActionId,
            process_instance_id: instance.id,
            entity_type: entityType,
            entity_id: entityId,
            action_type: 'REVIEW_REQUEST',
            from_group: instance.current_phase,
            from_state: instance.current_phase,
            to_group: instance.current_phase,
            to_state: instance.current_phase,
            mode,
            justification: trimmedJustification,
            recommendation: recommendation ?? null,
            actioned_by: BigInt(actorUserId),
            actioned_role: actorRole,
            actioned_ts: BigInt(nowTs),
            route_snapshot: { reviewer_id: targetReviewer, is_advisory: true },
            status: 'EXECUTED',
            supersedes_id: supersedesId ?? null,
            parent_return_id: parentReturnId ?? null,
          },
        }).catch((err: any) => {
          console.warn('[RoutingActionService] workflow_routing_action insert warning:', err?.message)
        })

        if (supportingFileId) {
          await this.attachFile(routingActionId, supportingFileId, String(actorUserId))
        }

        await timelineService.recordEvent({
          processInstanceId: instance.id,
          eventType: 'REVIEW_REQUESTED',
          eventCategory: 'WORKFLOW',
          actorUserId,
          actorRole,
          targetUserId: targetReviewer ?? undefined,
          message: trimmedJustification,
          metadataJson: {
            routing_action_id: routingActionId,
            location_projection: locationProjection,
          },
        })

        const reviewerIdNum = reviewerUserId
          ? (typeof reviewerUserId === 'number' ? reviewerUserId : parseInt(String(reviewerUserId), 10))
          : 0

        await EventBus.publish({
          event_name: 'WORKFLOW_ROUTE_CHANGED',
          module: instance.process_definition?.module_code || MODULE_CODES.LAND_SCHEDULE,
          entity_id: entityId,
          user_id: String(actorUserId),
          data: {
            routing_action_id: routingActionId,
            entity_type: entityType,
            entity_id: entityId,
            assignees: reviewerIdNum > 0 ? [reviewerIdNum] : [],
            desks: ['REVIEWER'],
            mode,
            action_type: 'REVIEW_REQUEST',
          },
        }).catch(() => {})

        return Ok({
          routingActionId,
          actionType: 'REVIEW_REQUEST',
          fromState: instance.current_phase,
          toState: instance.current_phase,
          status: 'EXECUTED',
          locationProjection,
          tasksSpawned: 1,
        })
      }

      // ──────────────────────────────────────────────────────────────────────────
      // 2. REVIEW_RESPONSE: Reviewer completes advisory review
      // ──────────────────────────────────────────────────────────────────────────
      if (canonicalAction === 'REVIEW_RESPONSE') {
        const pendingReviewTask = await db.workflow_task.findFirst({
          where: {
            process_instance_id: instance.id,
            task_type: { in: ['REVIEW', 'ADVISORY_REVIEW'] },
            status: 'PENDING',
            assigned_user_id: actorUserId,
          },
        })

        if (pendingReviewTask) {
          await this.taskEngine.completeTask({
            taskId: pendingReviewTask.workflow_task_id,
            completedBy: actorUserId,
            justification: trimmedJustification,
            user,
          })
        }

        const routingActionId = randomUUID()
        const locationProjection = `${instance.current_phase} (Review Completed)`

        await db.workflow_routing_action.create({
          data: {
            routing_action_id: routingActionId,
            process_instance_id: instance.id,
            entity_type: entityType,
            entity_id: entityId,
            action_type: 'REVIEW_RESPONSE',
            from_group: instance.current_phase,
            from_state: instance.current_phase,
            to_group: instance.current_phase,
            to_state: instance.current_phase,
            mode,
            justification: trimmedJustification,
            recommendation: recommendation ?? null,
            actioned_by: BigInt(actorUserId),
            actioned_role: actorRole,
            actioned_ts: BigInt(nowTs),
            route_snapshot: { completed_task_id: pendingReviewTask?.workflow_task_id ?? null },
            status: 'EXECUTED',
            supersedes_id: supersedesId ?? null,
            parent_return_id: parentReturnId ?? null,
          },
        }).catch((err: any) => {
          console.warn('[RoutingActionService] workflow_routing_action insert warning:', err?.message)
        })

        if (supportingFileId) {
          await this.attachFile(routingActionId, supportingFileId, String(actorUserId))
        }

        await timelineService.recordEvent({
          processInstanceId: instance.id,
          eventType: 'REVIEW_COMPLETED',
          eventCategory: 'WORKFLOW',
          actorUserId,
          actorRole,
          message: trimmedJustification,
          metadataJson: {
            routing_action_id: routingActionId,
            parent_return_id: parentReturnId,
          },
        })

        await EventBus.publish({
          event_name: 'WORKFLOW_ROUTE_CHANGED',
          module: instance.process_definition?.module_code || MODULE_CODES.LAND_SCHEDULE,
          entity_id: entityId,
          user_id: String(actorUserId),
          data: {
            routing_action_id: routingActionId,
            entity_type: entityType,
            entity_id: entityId,
            assignees: [actorUserId],
            desks: [actorRole],
            mode,
            action_type: 'REVIEW_RESPONSE',
          },
        }).catch(() => {})

        return Ok({
          routingActionId,
          actionType: 'REVIEW_RESPONSE',
          fromState: instance.current_phase,
          toState: instance.current_phase,
          status: 'EXECUTED',
          locationProjection,
        })
      }

      // ──────────────────────────────────────────────────────────────────────────
      // 3. FORMAL ROUTING: FORWARD, RETURN, ESCALATE
      // ──────────────────────────────────────────────────────────────────────────
      let targetStateOrPhase = params.targetPhase || params.toState || params.toGroup
      if (!targetStateOrPhase && canonicalAction === 'FORWARD') {
        const currentGroup = await db.process_step_group.findFirst({
          where: {
            OR: [
              { group_code: instance.current_phase },
              { workflow_state_code: instance.current_phase },
            ],
            is_active: true,
          },
          orderBy: { display_order: 'asc' },
          select: { group_code: true, required_for_transition: true, workflow_state_code: true },
        })

        if (currentGroup?.required_for_transition) {
          targetStateOrPhase = currentGroup.required_for_transition
        } else {
          // Fallback to state machine's forward transition for the active instance's current phase
          const machineCode = await resolveWorkflowCodeForInstance(
            entityType,
            entityId,
            instance.process_definition?.module_code ?? MODULE_CODES.LAND_SCHEDULE
          ).catch(() => null)

          if (machineCode) {
            const fromFsmState = await resolveCurrentFsmStateForInstance(machineCode, instance.current_phase)
            if (fromFsmState) {
              const forwardTrans = await db.workflow_transitions.findFirst({
                where: {
                  workflow_code: machineCode,
                  from_state: fromFsmState,
                  is_active: true,
                },
                orderBy: { sort_order: 'asc' },
                select: { to_state: true, transition_name: true },
              })
              if (forwardTrans) {
                targetStateOrPhase = forwardTrans.to_state || forwardTrans.transition_name
              }
            }
          }
        }
      }

      if (!targetStateOrPhase) {
        return Fail({
          statusCode: 400,
          message: 'Target state or group must be specified for formal workflow routing.',
        })
      }

      const machineCode = await resolveWorkflowCodeForInstance(
        entityType,
        entityId,
        instance.process_definition?.module_code ?? MODULE_CODES.LAND_SCHEDULE
      )
      const fromFsmState = await resolveCurrentFsmStateForInstance(machineCode, instance.current_phase)
      const toFsmState = await resolveTargetFsmState(machineCode, targetStateOrPhase)

      // 3.1 Authority Verification
      const fsmTransition = fromFsmState
        ? await db.workflow_transitions.findFirst({
            where: {
              workflow_code: machineCode,
              from_state: fromFsmState,
              is_active: true,
              OR: [
                { to_state: targetStateOrPhase },
                { to_state: toFsmState },
              ],
            },
            select: { transition_name: true, required_role: true },
          })
        : null

      if (fsmTransition && fsmTransition.required_role) {
        const requiredPermission = fsmTransition.required_role
        const actorPerms = await resolveActorPermissionNames(actorUserId)
        const hasAuth =
          isPrivileged(user) ||
          hasPermission(user, '*') ||
          actorPerms.has(requiredPermission) ||
          hasPermission(user, requiredPermission)

        if (!hasAuth) {
          return Fail({
            statusCode: 403,
            message: `Forbidden: Transition requires permission '${requiredPermission}'. Assignment does not grant authority (assignment ≠ authority).`,
          })
        }
      }

      // 3.2 Formal Guards (FORWARD / ESCALATE only)
      if (canonicalAction === 'FORWARD' || canonicalAction === 'ESCALATE') {
        const guardFailures: string[] = []

        // Guard A: Zero blocking tasks
        const blockingCount = await db.workflow_task.count({
          where: {
            process_instance_id: instance.id,
            is_blocking: true,
            status: 'PENDING',
            phase_code: instance.current_phase,
          },
        })

        if (blockingCount > 0) {
          // Dynamic section check
          let entityData: any = null
          if (
            entityType === 'acq_land_schedule' ||
            entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
          ) {
            entityData = await db.acq_proposal.findUnique({
              where: { proposal_id: entityId },
              include: { plot_schedule: true },
            }).catch(() => null)
          }

          const pendingTasks = await db.workflow_task.findMany({
            where: {
              process_instance_id: instance.id,
              is_blocking: true,
              status: 'PENDING',
              phase_code: instance.current_phase,
            },
          })

          for (const task of pendingTasks) {
            const meta = (task.metadata_json as any) || {}
            const sectionKey = meta.section_key || (task.task_type === 'SECTION' ? task.task_label : null)
            if (sectionKey && entityData) {
              const isComplete = SectionRegistry.isComplete(entityData, sectionKey)
              if (!isComplete) {
                const summary = SectionRegistry.summary(entityData, sectionKey)
                guardFailures.push(`Section ${sectionKey} incomplete: ${summary}`)
              }
            } else {
              guardFailures.push(`Pending task: ${task.task_label}`)
            }
          }
        }

        // Mandatory section pre-conditions for Land Acquisition proposals
        if (
          entityType === 'acq_land_schedule' ||
          entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
        ) {
          const proposal = await db.acq_proposal.findUnique({
            where: { proposal_id: entityId },
            include: { plot_schedule: true },
          }).catch(() => null)

          if (proposal) {
            const rawSubmissions = await db.checklist_submission.findMany({
              where: { checkable_id: entityId },
              include: {
                checklist_requirement_rule: {
                  select: { chk_code: true },
                },
              },
            }).catch(() => [])

            const checklistSubmissions = rawSubmissions.map((s) => ({
              checklist_code: s.checklist_requirement_rule?.chk_code || s.chk_id,
              status: s.status,
            }))

            const entityForRegistry = {
              ...proposal,
              plotsCount: proposal.plot_schedule.length,
              plots: proposal.plot_schedule,
              checklist_submissions: checklistSubmissions,
            }

            const gate = SectionRegistry.evaluateProposalGate(entityForRegistry, proposal.acq_mode_id)
            if (!gate.canForward) {
              for (const name of gate.incompleteSectionNames) {
                guardFailures.push(`Mandatory section incomplete: ${name}`)
              }
            }
          }
        }

        // Guard B: Mandatory checklist
        const unsatisfiedChecklist = await db.process_step_definition.count({
          where: {
            process_step_group: {
              group_code: instance.current_phase,
              process_code: instance.process_definition?.process_code ?? 'LAND_SCHEDULE',
            },
            task_type: 'CHECKLIST',
            is_mandatory: true,
          },
        })
        if (unsatisfiedChecklist > 0) {
          const checklistTask = await db.workflow_task.findFirst({
            where: {
              process_instance_id: instance.id,
              phase_code: instance.current_phase,
              task_type: 'CHECKLIST',
              status: 'PENDING',
            },
          })
          if (checklistTask) {
            guardFailures.push(`Mandatory checklist not submitted for phase ${instance.current_phase}`)
          }
        }

        // Guard C: EDX outcome guard
        const edxCheck = await edxOutcomeGuard.checkPhaseEdxRequirement(
          entityType,
          entityId,
          instance.current_phase
        )
        if (!edxCheck.isSuccess) {
          guardFailures.push(`EDX Requirement unmet: ${edxCheck.error}`)
        }

        if (guardFailures.length > 0) {
          return Fail({
            statusCode: 409,
            message: `Forward gate rejected: ${guardFailures.join('; ')}`,
            details: guardFailures,
          })
        }
      }

      // 3.2.1 Apex State Dossier Sealing Gate (CR4 / DEC-9)
      if (canonicalAction === 'FORWARD') {
        const isLandSchedule =
          entityType === 'acq_land_schedule' ||
          entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
        if (isLandSchedule) {
          const proposal = await db.acq_proposal.findUnique({
            where: { proposal_id: entityId },
            select: { workflow_code: true },
          })
          const machineCode = proposal?.workflow_code ?? 'LAND_SCHEDULE_CBA'
          const sealTargetState = await resolveTargetFsmState(machineCode, targetStateOrPhase)
          if (!sealTargetState.startsWith('__unresolved__') && SEAL_TRIGGER_STATES[sealTargetState]) {
            const sealGate = await sealDossierUseCase.verifySeal({
              entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
              entityId,
              processInstanceId: instance.id,
            })
            if (sealGate.isFailure) {
              return Fail({ statusCode: 500, message: String(sealGate.error) })
            }
            if (sealGate.value.exists && !sealGate.value.voided && !sealGate.value.intact) {
              return Fail({
                statusCode: 409,
                message: `Dossier seal is BROKEN: the dossier was mutated after it was sealed for '${sealTargetState}'. Void the seal (Super Admin) and re-forward to re-seal.`,
              })
            }
            if (!sealGate.value.exists || sealGate.value.voided) {
              const sealed = await sealDossierUseCase.seal({
                entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
                entityId,
                triggerState: sealTargetState,
                actorUserId,
                actorRole,
                processInstanceId: instance.id,
                allowEmpty: true,
              })
              if (!sealed.isSuccess) {
                return Fail({ statusCode: 500, message: String(sealed.error) })
              }
            }
          }
        }
      }

      // 3.3 Route Resolution
      let resolvedRoute: ResolvedRoute | null = null
      try {
        resolvedRoute = await this.transitionRouter.resolveRoute({
          entityType,
          entityId,
          targetStateOrPhase,
          actorUserId,
          intent: canonicalAction === 'RETURN' ? 'return' : 'forward',
        })
      } catch (e: any) {
        console.warn('[RoutingActionService] TransitionRouter resolveRoute fallback:', e?.message)
      }

      const assignedUsers = assignedUserIds ?? (resolvedRoute?.assignees.map(a => a.userId) ?? [])

      // 3.4 Execute State Transition via TaskWorkflowEngine
      const transitionResult = await this.taskEngine.transitionPhase({
        instanceId: instance.id,
        targetPhase: targetStateOrPhase,
        actorUserId,
        actorRole,
        justification: trimmedJustification,
        assignedUserIds: assignedUsers,
      })

      if (!transitionResult.isSuccess) {
        return Fail({
          statusCode: 500,
          message: `Failed to transition workflow: ${transitionResult.error}`,
        })
      }

      // B1: Auto-cancel lingering advisory review tasks on FORWARD or RETURN
      if (canonicalAction === 'FORWARD' || canonicalAction === 'RETURN') {
        try {
          await db.workflow_task.updateMany({
            where: {
              process_instance_id: instance.id,
              status: 'PENDING',
              task_type: 'REVIEW',
            },
            data: {
              status: 'CANCELLED',
              updt_ts: new Date(),
              updt_by: String(actorUserId),
            },
          })
        } catch (err: any) {
          console.warn('[RoutingActionService] Failed to auto-cancel advisory review tasks:', err?.message)
        }
      }

      const routingActionId = randomUUID()
      const locationProjection = `${targetStateOrPhase}`

      await db.workflow_routing_action.create({
        data: {
          routing_action_id: routingActionId,
          process_instance_id: instance.id,
          entity_type: entityType,
          entity_id: entityId,
          action_type: canonicalAction,
          from_group: instance.current_phase,
          from_state: fromFsmState ?? instance.current_phase,
          to_group: params.toGroup ?? targetStateOrPhase,
          to_state: toFsmState ?? targetStateOrPhase,
          mode,
          justification: trimmedJustification,
          recommendation: recommendation ?? null,
          actioned_by: BigInt(actorUserId),
          actioned_role: actorRole,
          actioned_ts: BigInt(nowTs),
          route_snapshot: (resolvedRoute as any) ?? {},
          status: 'EXECUTED',
          supersedes_id: supersedesId ?? null,
          parent_return_id: parentReturnId ?? null,
        },
      }).catch((err: any) => {
        console.warn('[RoutingActionService] workflow_routing_action insert warning:', err?.message)
      })

      if (supportingFileId) {
        await this.attachFile(routingActionId, supportingFileId, String(actorUserId))
      }

      await timelineService.recordEvent({
        processInstanceId: instance.id,
        eventType: `ROUTING_${canonicalAction}`,
        eventCategory: 'WORKFLOW',
        actorUserId,
        actorRole,
        fromPhase: instance.current_phase,
        toPhase: targetStateOrPhase,
        message: trimmedJustification,
        metadataJson: {
          routing_action_id: routingActionId,
          mode,
          route_snapshot: resolvedRoute ?? {},
        },
      })

      const assigneeIds = (assignedUsers || [])
        .map((u: any) => (typeof u === 'number' ? u : parseInt(String(u), 10)))
        .filter((n: number) => !isNaN(n) && n > 0)
      const targetDesks = resolvedRoute?.desks && resolvedRoute.desks.length > 0
        ? resolvedRoute.desks.map((d: any) => d.role)
        : [targetStateOrPhase].filter(Boolean)

      await EventBus.publish({
        event_name: 'WORKFLOW_ROUTE_CHANGED',
        module: instance.process_definition?.module_code || MODULE_CODES.LAND_SCHEDULE,
        entity_id: entityId,
        user_id: String(actorUserId),
        data: {
          routing_action_id: routingActionId,
          entity_type: entityType,
          entity_id: entityId,
          assignees: assigneeIds,
          desks: targetDesks,
          mode,
          action_type: canonicalAction,
        },
      }).catch(() => {})

      return Ok({
        routingActionId,
        actionType: canonicalAction,
        fromState: fromFsmState ?? instance.current_phase,
        toState: toFsmState ?? targetStateOrPhase,
        fromGroup: instance.current_phase,
        toGroup: params.toGroup ?? targetStateOrPhase,
        status: 'EXECUTED',
        locationProjection,
        tasksSpawned: transitionResult.value?.tasksSpawned ?? 0,
        routeSnapshot: (resolvedRoute as any) ?? {},
      })
    } catch (e: any) {
      console.error('[RoutingActionService] executeAction error:', e)
      return Fail({
        statusCode: 500,
        message: e.message ?? 'Internal error executing routing action.',
      })
    }
  }

  /**
   * Safe Re-Execution of a routing action.
   */
  async reExecuteAction(
    actionId: string,
    params: Omit<RoutingActionParams, 'processInstanceId' | 'entityType' | 'entityId' | 'action'> & {
      action?: string
    }
  ): Promise<Result<RoutingActionResult, { message: string; statusCode: number }>> {
    try {
      const originalAction = await db.workflow_routing_action.findUnique({
        where: { routing_action_id: actionId },
        include: { process_instance: true },
      })

      if (!originalAction) {
        return Fail({
          statusCode: 404,
          message: `Routing action '${actionId}' not found.`,
        })
      }

      if (originalAction.status !== 'EXECUTED') {
        return Fail({
          statusCode: 400,
          message: `Cannot re-execute routing action in status '${originalAction.status}'.`,
        })
      }

      const actorUserId = typeof params.user.id === 'number' ? params.user.id : parseInt(String(params.user.id), 10) || 1
      const isOriginalActor = String(originalAction.actioned_by) === String(actorUserId)
      const hasPrivilege = isPrivileged(params.user) || hasPermission(params.user, '*')

      if (!isOriginalActor && !hasPrivilege) {
        return Fail({
          statusCode: 403,
          message: 'Only the original actioner or a privileged supervisor may re-execute a routing action.',
        })
      }

      // Pre-condition 1: Zero tasks completed in target phase
      const targetPhase = originalAction.to_state || originalAction.to_group
      const completedTasksInTarget = targetPhase
        ? await db.workflow_task.count({
            where: {
              process_instance_id: originalAction.process_instance_id,
              phase_code: targetPhase,
              status: 'COMPLETED',
            },
          })
        : 0

      if (completedTasksInTarget > 0) {
        return Fail({
          statusCode: 409,
          message: `Cannot re-execute: ${completedTasksInTarget} task(s) have already been completed in the target phase.`,
        })
      }

      // Mark original action SUPERSEDED
      await db.workflow_routing_action.update({
        where: { routing_action_id: actionId },
        data: { status: 'SUPERSEDED' },
      })

      // Cancel spawned tasks in the target phase
      if (targetPhase) {
        await db.workflow_task.updateMany({
          where: {
            process_instance_id: originalAction.process_instance_id,
            phase_code: targetPhase,
            status: 'PENDING',
          },
          data: { status: 'CANCELLED' },
        })
      }

      // Revert process_instance current_phase to from_group / from_state
      const revertPhase = originalAction.from_group || originalAction.from_state
      if (revertPhase) {
        await db.process_instance.update({
          where: { id: originalAction.process_instance_id },
          data: { current_phase: revertPhase },
        })
      }

      // Execute corrected action linking supersedes_id
      return this.executeAction({
        processInstanceId: originalAction.process_instance_id,
        entityType: originalAction.entity_type,
        entityId: originalAction.entity_id,
        action: params.action || originalAction.action_type,
        toGroup: params.toGroup,
        toState: params.toState,
        targetPhase: params.targetPhase,
        mode: params.mode || (originalAction.mode as any),
        justification: params.justification,
        recommendation: params.recommendation,
        user: params.user,
        assignedUserIds: params.assignedUserIds,
        supersedesId: actionId,
        supportingFileId: params.supportingFileId,
      })
    } catch (e: any) {
      console.error('[RoutingActionService] reExecuteAction error:', e)
      return Fail({
        statusCode: 500,
        message: e.message ?? 'Internal error re-executing routing action.',
      })
    }
  }

  /**
   * Fetch routing action by ID with relations.
   */
  async getRoutingActionById(id: string): Promise<any> {
    try {
      const action = await db.workflow_routing_action.findUnique({
        where: { routing_action_id: id },
        include: {
          process_instance: true,
          superseded_by: true,
          parent_action: true,
        },
      })
      if (!action) return null

      // Attachments
      const attachments = await db.file_attachment.findMany({
        where: { entity_type: 'workflow_routing_action', entity_id: id },
        include: { file_record: true },
      })

      return {
        ...sanitizeRoutingAction(action),
        attachments,
      }
    } catch {
      return null
    }
  }

  /**
   * Fetch routing history for an entity.
   */
  async getRoutingHistory(entityType: string, entityId: string): Promise<any[]> {
    try {
      const actions = await db.workflow_routing_action.findMany({
        where: { entity_type: entityType, entity_id: entityId },
        include: {
          parent_action: true,
          superseded_by: true,
        },
        orderBy: { created_at: 'desc' },
      })

      const actionIds: string[] = actions.map((a: any) => String(a.routing_action_id))
      const actorIds: number[] = Array.from(
        new Set<number>(
          actions
            .map((a: any) => Number(a.actioned_by))
            .filter((n: number) => !isNaN(n) && n > 0)
        )
      )

      // Batch load actor users
      const users = actorIds.length > 0
        ? await db.user.findMany({
            where: { user_id: { in: actorIds } },
            select: { user_id: true, name: true, email: true, designation: true },
          })
        : []
      const userMap = new Map(users.map(u => [Number(u.user_id), u]))

      // Batch load file attachments
      const attachments = actionIds.length > 0
        ? await db.file_attachment.findMany({
            where: {
              entity_type: 'workflow_routing_action',
              entity_id: { in: actionIds },
            },
            include: { file_record: true },
          })
        : []
      const attachmentMap = new Map<string, any[]>()
      for (const att of attachments) {
        const arr = attachmentMap.get(att.entity_id) || []
        arr.push(att)
        attachmentMap.set(att.entity_id, arr)
      }

      // Check task completion for target phases to determine reExecute eligibility
      const targetPhases: string[] = Array.from(
        new Set<string>(
          actions
            .map((a: any) => a.to_state || a.to_group)
            .filter((s: any): s is string => Boolean(s))
        )
      )
      const instanceIds: string[] = Array.from(
        new Set<string>(
          actions
            .map((a: any) => a.process_instance_id)
            .filter((s: any): s is string => Boolean(s))
        )
      )

      const completedTasks = instanceIds.length > 0 && targetPhases.length > 0
        ? await db.workflow_task.findMany({
            where: {
              process_instance_id: { in: instanceIds },
              phase_code: { in: targetPhases },
              status: 'COMPLETED',
            },
            select: { process_instance_id: true, phase_code: true },
          })
        : []

      const completedTaskCounts = new Map<string, number>()
      for (const t of completedTasks) {
        const key = `${t.process_instance_id}:${t.phase_code}`
        completedTaskCounts.set(key, (completedTaskCounts.get(key) || 0) + 1)
      }

      return actions.map((rawAction: any) => {
        const a = sanitizeRoutingAction(rawAction)
        const actorId = a.actioned_by
        const actor = actorId ? userMap.get(actorId) : null
        const targetPhase = a.to_state || a.to_group
        const key = `${a.process_instance_id}:${targetPhase}`
        const completedInTarget = completedTaskCounts.get(key) || 0
        const canReExecute = a.status === 'EXECUTED' && completedInTarget === 0

        return {
          ...a,
          actor: actor ? { id: actor.user_id, name: actor.name, email: actor.email, designation: actor.designation } : null,
          attachments: attachmentMap.get(a.routing_action_id) || [],
          canReExecute,
          completedTasksInTarget: completedInTarget,
        }
      })
    } catch (e: any) {
      console.error('[RoutingActionService.getRoutingHistory] error:', e)
      return []
    }
  }

  private async attachFile(routingActionId: string, fileId: string, actorId: string): Promise<void> {
    try {
      await db.file_attachment.create({
        data: {
          file_attachment_id: randomUUID(),
          file_id: fileId,
          entity_type: 'workflow_routing_action',
          entity_id: routingActionId,
          attached_by: actorId,
          entry_ts: new Date(),
          updt_ts: new Date(),
        },
      })
    } catch (e: any) {
      console.warn('[RoutingActionService] file_attachment create error:', e?.message)
    }
  }
}

export const routingActionService = new RoutingActionService()
