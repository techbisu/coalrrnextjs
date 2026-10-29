import { Result, Ok, Fail } from '@/core'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, resolveWorkflowCode } from '@/core/config/module-codes.config'
import { EventBus } from '@/core/notifications/EventBus'
import { isPrivileged, hasAnyRole, hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { workflowActionHistoryService } from '@/core/workflow/services/WorkflowActionHistoryService'
import { processInstanceService } from '@/core/workflow/services/ProcessInstanceService'
import { workflowTaskRepository } from '@/infrastructure/di/modules/workflow.di'
import { acqProposalRepository } from '@/infrastructure/di/modules/proposal.di'
import { workflowTransitionRepository } from '@/infrastructure/persistence/repositories/PrismaWorkflowTransitionRepository'
import { LandAcqWorkflowService } from '@/modules/land-acquisition/services/LandAcqWorkflowService'
import { TransitionRouter } from '@/core/workflow/services/TransitionRouter'
import { timelineService } from '@/core/workflow/services/TimelineService'
import {
  resolveWorkflowCodeForInstance,
  resolveCurrentFsmStateForInstance,
  resolveTargetFsmState,
} from '@/core/workflow/services/WorkflowTransitionAuthority'
import { PrismaPayrollsRepository } from '@/infrastructure/persistence/repositories/PrismaPayrollsRepository'

export interface WorkflowTransitionParams {
  moduleCode: string
  entityType: string
  entityId: string
  targetPhase: string // Target Phase code, 'forward', or 'return_to_previous'
  comments: string
  user: {
    id: string | number
    name?: string | null
    email?: string | null
    roles?: string[]
    permissions?: string[]
  }
  mode?: 'auto' | 'suggest' | 'override'
  assignees?: (string | number)[]
  overrideTarget?: { userId: number; reason: string }
  target_role?: string
  supportingFileId?: string
}

export interface WorkflowTransitionExecutionResult {
  success: boolean
  ok?: boolean
  message: string
  toState: string
  fromState?: string
  newStatusLabel?: string
  mode?: string
  routedAssignees?: number[]
  warnings?: string[]
}

export class WorkflowEngineServer {
  private landAcqWorkflowService = new LandAcqWorkflowService()
  private payrollsRepository = new PrismaPayrollsRepository()

  async attemptTransitionAsync(
    params: WorkflowTransitionParams
  ): Promise<Result<WorkflowTransitionExecutionResult, { message: string; statusCode?: number }>> {
    const {
      moduleCode,
      entityType,
      entityId,
      targetPhase,
      comments,
      user,
      mode = 'auto',
      assignees: requestedAssignees,
      overrideTarget,
      target_role,
      supportingFileId,
    } = params

    const userId = user.id
    const serverRoles: string[] = user.roles || []
    const userRole = serverRoles[0] || 'unit_office'

    if (moduleCode === MODULE_CODES.LAND_SCHEDULE) {
      // 1. Role Gate
      const gateInstance = await processInstanceService.getActiveInstance(entityType, entityId)
      if (gateInstance) {
        const requiredRoles = await workflowTaskRepository.getDistinctRolesForPhase(
          gateInstance.id,
          gateInstance.current_phase
        )
        if (requiredRoles.length > 0) {
          const authUser = {
            ...user,
            roles: [...(user.roles || []), ...(userRole ? [userRole] : [])],
          }
          const isAuthorized = isPrivileged(authUser) || hasAnyRole(authUser, requiredRoles)
          if (!isAuthorized) {
            const userRolesDisplay =
              authUser.roles && authUser.roles.length > 0 ? authUser.roles.join(', ') : userRole || 'none'
            return Fail({
              statusCode: 403,
              message: `Your role(s) '${userRolesDisplay}' cannot act on phase '${gateInstance.current_phase}'. Required role(s): ${requiredRoles.join(', ')}.`,
            })
          }
        }
      }

      let assignedUserIds: number[] = []

      // 2. Intra-Phase Routing
      if (targetPhase === 'intra_phase_forward' || targetPhase === 'forward_for_signature') {
        if (!target_role && (!requestedAssignees || requestedAssignees.length === 0)) {
          return Fail({ message: 'target_role or assignees is required for intra-phase forward.' })
        }
        if (!gateInstance) {
          return Fail({ message: 'No active process instance found.' })
        }

        const spawnResult = await this.landAcqWorkflowService.spawnAdHocTask(entityId, {
          phaseCode: gateInstance.current_phase,
          taskType: 'CHECKLIST',
          taskLabel: targetPhase === 'forward_for_signature' ? 'Signature Circulation' : 'Intra-Phase Forward',
          assignedUserId: requestedAssignees?.[0] ? Number(requestedAssignees[0]) : Number(userId),
          assignedRole: target_role,
          actorUserId: Number(userId),
          actorRole: userRole,
          isBlocking: true,
          metadataJson: {
            template_code: 'FORM_VII',
            action_code: targetPhase === 'forward_for_signature' ? 'SIGNATURE_CIRCULATION' : 'INTRA_PHASE_FORWARD',
          },
        })

        if (!spawnResult.isSuccess) {
          return Fail({ message: spawnResult.error as string })
        }

        await EventBus.publish({
          event_name: 'WORKFLOW_UPDATED',
          module: 'LAND_SCHEDULE',
          entity_id: entityId,
          user_id: String(userId),
          data: { transition: 'intra_phase_forward', phase: gateInstance.current_phase, comments },
        })

        await workflowActionHistoryService.recordAction({
          moduleCode,
          entityId,
          action: targetPhase === 'forward_for_signature' ? 'forward_for_signature' : 'intra_phase_forward',
          fromState: gateInstance.current_phase,
          toState: gateInstance.current_phase,
          userId: Number(userId),
          userEmail: user.email ?? undefined,
          targetRecipientLabel: target_role || undefined,
          comments: comments || null,
          fileAttachmentId: supportingFileId || undefined,
        })

        return Ok({
          success: true,
          message: 'Proposal forwarded successfully (Intra-Phase)',
          toState: gateInstance.current_phase,
        })
      }

      // 3. Macro-Phase Forward / Return Target Resolution
      let realTargetPhase = targetPhase
      const instance = gateInstance

      let allowedProcessCodes: string[] = ['LAND_SCHEDULE']
      const proposal = await acqProposalRepository.getProposalById(entityId)
      if (proposal?.acq_mode_id != null) {
        try {
          const canonicalCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, Number(proposal.acq_mode_id))
          allowedProcessCodes = [canonicalCode, 'LAND_SCHEDULE']
        } catch {
          allowedProcessCodes = ['LAND_SCHEDULE']
        }
      }

      if (realTargetPhase === 'forward' && instance?.current_phase) {
        const currentGroup = await processInstanceService.getCurrentStepGroup(
          instance.current_phase,
          allowedProcessCodes
        )
        if (currentGroup?.required_for_transition) {
          realTargetPhase = currentGroup.required_for_transition
        }
      } else if (targetPhase === 'return_to_previous') {
        if (!instance) return Fail({ message: 'Active instance not found' })
        const prevGroup = await processInstanceService.getPreviousStepGroup(
          instance.current_phase,
          allowedProcessCodes
        )
        if (!prevGroup) {
          return Fail({ message: 'Cannot return: current phase has no previous stage in the workflow chain.' })
        }
        realTargetPhase = prevGroup.group_code
      }

      if (realTargetPhase === 'forward') {
        return Fail({
          message: `Cannot forward: phase '${instance?.current_phase ?? 'unknown'}' has no next stage in the workflow chain.`,
        })
      }

      // 4. Route computation + Mode handling
      let routeWarnings: string[] = []
      const router = new TransitionRouter()

      let computedUserIds: number[] | null = null
      let resolvedRoute: { assignees?: Array<{ userId: number; name: string; role: string }> } | undefined
      if (targetPhase === 'return_to_previous') {
        const returnRoute = await router.resolveReturnRoute({
          entityId,
          targetStateOrPhase: realTargetPhase,
          actorUserId: Number(userId),
        })
        routeWarnings = returnRoute.warnings
        computedUserIds = returnRoute.assignees.map((a) => a.userId)
        resolvedRoute = returnRoute
        if (mode === 'auto') {
          assignedUserIds = computedUserIds
        }
      } else if (targetPhase !== 'intra_phase_forward' && targetPhase !== 'forward_for_signature') {
        const forwardRouteResult = await router.resolveRoute({
          entityType,
          entityId,
          targetStateOrPhase: realTargetPhase,
          actorUserId: Number(userId),
          intent: 'forward',
        })
        routeWarnings = forwardRouteResult.warnings
        computedUserIds = forwardRouteResult.assignees.map((a) => a.userId)
        resolvedRoute = forwardRouteResult
        if (mode === 'auto') {
          assignedUserIds = computedUserIds
        }
      }

      if (mode === 'suggest') {
        if (!requestedAssignees || requestedAssignees.length === 0) {
          return Fail({
            message: 'mode=suggest requires `assignees` (choose within the computed set — GET route-preview returns it).',
          })
        }
        if (computedUserIds) {
          const outside = requestedAssignees
            .map((a) => Number(a))
            .filter((id) => !computedUserIds!.includes(id))
          if (outside.length > 0) {
            return Fail({
              message: `mode=suggest rejected: user(s) ${outside.join(', ')} are not in the computed recipient set for this transition. Use override mode (privileged, logged) to route outside the set.`,
            })
          }
        }
        assignedUserIds = requestedAssignees.map((a) => Number(a))
      }

      if (mode === 'override') {
        if (!overrideTarget || !overrideTarget.reason) {
          return Fail({
            message: 'mode=override requires overrideTarget { userId, reason }. Overrides are always timeline-logged.',
          })
        }
        const mayOverride = hasPermission(user, '*') || hasPermission(user, 'proposal.reassign')
        if (!mayOverride) {
          return Fail({
            statusCode: 403,
            message: "Forbidden: override requires permission 'proposal.reassign' (or '*'). Assignment never grants authority.",
          })
        }
        assignedUserIds = [overrideTarget.userId]
      }

      // 5. CR1 Permission Gate
      if (instance) {
        const gateMachine = await resolveWorkflowCodeForInstance(entityType, entityId, moduleCode)
        const gateFromState = await resolveCurrentFsmStateForInstance(gateMachine, instance.current_phase)
        if (gateFromState) {
          const gateTargetState = await resolveTargetFsmState(gateMachine, realTargetPhase)
          const fsmRow = await workflowTransitionRepository.findTransition({
            workflowCode: gateMachine,
            fromState: gateFromState,
            target: gateTargetState,
          })
          if (fsmRow) {
            if (!fsmRow.required_permission) {
              return Fail({
                message: `Transition '${fsmRow.transition_name}' has no required_permission configured (BR-26 clause 2). Transition blocked.`,
              })
            }
            if (!hasPermission(user, fsmRow.required_permission)) {
              return Fail({
                statusCode: 403,
                message: `Forbidden: transition '${fsmRow.transition_name}' requires permission '${fsmRow.required_permission}'. Assignment does not grant authority.`,
              })
            }
          }
        }
      }

      const result = await this.landAcqWorkflowService.forwardToPhase(
        entityId,
        realTargetPhase,
        assignedUserIds,
        Number(userId),
        userRole,
        comments
      )

      if (!result.isSuccess) {
        return Fail({ message: result.error as string, statusCode: String(result.error).startsWith('Forbidden:') ? 403 : undefined })
      }

      const transitionLabel = targetPhase === 'return_to_previous' ? 'return_to_previous' : 'forward'

      if (mode === 'override' && instance) {
        await timelineService.recordEvent({
          processInstanceId: instance.id,
          eventType: 'ROUTE_OVERRIDE',
          eventCategory: 'WORKFLOW',
          actorUserId: Number(userId),
          actorRole: userRole,
          fromPhase: instance.current_phase ?? undefined,
          toPhase: realTargetPhase,
          targetUserId: assignedUserIds[0],
          message: `Route override by ${userRole}: pinned user ${assignedUserIds[0]} outside/within computed set. Reason: ${overrideTarget?.reason}`,
          metadataJson: {
            mode,
            override_user_id: assignedUserIds[0],
            override_reason: overrideTarget?.reason,
            target_phase: realTargetPhase,
          },
        })
      }

      await EventBus.publish({
        event_name: 'WORKFLOW_UPDATED',
        module: 'LAND_SCHEDULE',
        entity_id: entityId,
        user_id: String(userId),
        data: { transition: transitionLabel, toPhase: realTargetPhase, comments, mode },
      })

      const recipientLabelForAction =
        assignedUserIds[0] != null && resolvedRoute?.assignees?.[0]
          ? resolvedRoute.assignees[0].name
          : undefined

      await workflowActionHistoryService.recordAction({
        moduleCode,
        entityId,
        action: transitionLabel,
        fromState: instance?.current_phase ?? '',
        toState: realTargetPhase,
        userId: Number(userId),
        userEmail: user.email ?? undefined,
        targetRecipientLabel: recipientLabelForAction,
        comments: comments || null,
        fileAttachmentId: supportingFileId || undefined,
      })

      return Ok({
        success: true,
        message:
          targetPhase === 'return_to_previous'
            ? 'Returned to previous stage'
            : 'Workflow advanced successfully',
        toState: realTargetPhase,
        mode,
        routedAssignees: assignedUserIds,
        warnings: routeWarnings,
      })
    }

    if (moduleCode === MODULE_CODES.COMPENSATION_PAYROLL) {
      if (targetPhase === 'AwardPublished' || targetPhase === 'publish_award') {
        return Fail({
          message:
            'Award publication allocates permanent award numbers and must be initiated exclusively via PublishAwardUseCase (M4 Compliance Gate C2).',
        })
      }

      const payroll = await this.payrollsRepository.findPayrollByIdWithDetails(entityId)
      if (!payroll) {
        return Fail({ message: `Compensation payroll ${entityId} not found` })
      }

      const transition = await workflowTransitionRepository.findTransition({
        workflowCode: MODULE_CODES.COMPENSATION_PAYROLL,
        fromState: payroll.state,
        target: targetPhase,
      })

      if (!transition) {
        return Fail({
          message: `Invalid transition: no active transition found for ${MODULE_CODES.COMPENSATION_PAYROLL} from state '${payroll.state}' with trigger/target '${targetPhase}'.`,
        })
      }

      if (!transition.required_permission) {
        return Fail({
          message: `Transition '${transition.transition_name}' has no required_permission configured (BR-26 clause 2). Transition blocked.`,
        })
      }
      if (!hasPermission(user, transition.required_permission)) {
        return Fail({
          statusCode: 403,
          message: `Forbidden: transition '${transition.transition_name}' requires permission '${transition.required_permission}'. Assignment does not grant authority.`,
        })
      }

      const nextState = transition.to_state
      const reqRoles: string[] = transition.required_role ? [transition.required_role] : []
      if (reqRoles.length > 0) {
        const isAuthorized = isPrivileged(user) || hasAnyRole(user, reqRoles)
        if (!isAuthorized) {
          return Fail({
            message: `Transition to '${nextState}' requires one of the following roles: [${reqRoles.join(', ')}]. Current role: '${userRole}'.`,
          })
        }
      }

      // Guard 1: Anti-duplication certification gate (CL-1.1(3))
      if (payroll.state === 'Drafting' && nextState === 'UnitSubmitted') {
        let metaObj: Record<string, any> = {}
        if (payroll.meta) {
          try {
            metaObj = typeof payroll.meta === 'string' ? JSON.parse(payroll.meta) : payroll.meta
          } catch {
            metaObj = {}
          }
        }
        const sigs = Array.isArray(metaObj.anti_duplication_signatures)
          ? metaObj.anti_duplication_signatures
          : []
        if (sigs.length < 4) {
          return Fail({
            message:
              'Anti-duplication certification (CL-1.1(3)) requires all 4 statutory signatures before forwarding to UnitSubmitted.',
          })
        }
      }

      // Guard 2: Valuation reconciliation gate (CL-1.1(4))
      if (['AreaVetting', 'HqVetting'].includes(nextState) && payroll.state !== nextState) {
        const { valuationReconciledGuard } = await import(
          '@/core/workflow/guards/ValuationReconciledGuard'
        )
        const vr = await valuationReconciledGuard.checkValuationReconciled(payroll.id)
        if (!vr.isSuccess) {
          return Fail({ message: vr.error as string })
        }
      }

      if (['DirectorConsent', 'HqVetting', 'AwardPublished'].includes(nextState)) {
        const { edxOutcomeGuard } = await import('@/core/workflow/guards/EdxOutcomeGuard')
        const edxCheck = await edxOutcomeGuard.checkPhaseEdxRequirement(
          CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          entityId,
          'DirectorConsent'
        )
        if (!edxCheck.isSuccess) {
          return Fail({ message: edxCheck.error as string })
        }
      }

      // Record audit metadata history
      let updatedMeta = payroll.meta
      let metaParsed: Record<string, any> = {}
      try {
        metaParsed = payroll.meta
          ? typeof payroll.meta === 'string'
            ? JSON.parse(payroll.meta)
            : payroll.meta
          : {}
      } catch {
        metaParsed = {}
      }
      const history = Array.isArray(metaParsed.transition_history)
        ? metaParsed.transition_history
        : []
      history.push({
        from: payroll.state,
        to: nextState,
        trigger: transition.transition_name,
        by_user_id: String(userId),
        role: userRole,
        comments: comments || null,
        at: new Date().toISOString(),
      })
      metaParsed.transition_history = history
      updatedMeta = JSON.stringify(metaParsed)

      await this.payrollsRepository.updatePayrollState(entityId, nextState, updatedMeta)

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
      })

      await workflowActionHistoryService.recordAction({
        moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
        entityId,
        action: transition.transition_name,
        fromState: payroll.state,
        toState: nextState,
        userId: Number(userId),
        userEmail: user.email ?? undefined,
        targetRecipientLabel: undefined,
        comments: comments || null,
        fileAttachmentId: supportingFileId || undefined,
      })

      return Ok({
        success: true,
        ok: true,
        message: `Payroll transitioned from ${payroll.state} to ${nextState}`,
        fromState: payroll.state,
        toState: nextState,
        newStatusLabel: nextState,
        routedAssignees: [],
        warnings: [],
      })
    }

    return Fail({ message: `No workflow service registered for module ${moduleCode}` })
  }
}

export const workflowEngineServer = new WorkflowEngineServer()
export const workflowService = workflowEngineServer
