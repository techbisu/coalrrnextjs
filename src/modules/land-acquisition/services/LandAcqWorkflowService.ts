/**
 * LandAcqWorkflowService
 *
 * Connects Land Acquisition domain events to the WorkflowSpineEngine (DEC-40).
 * This is the single integration boundary for the land-acq module talking to workflow —
 * all other services remain domain-pure.
 */

import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, resolveWorkflowCode } from '@/core/config/module-codes.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { workflowSpineEngine, getAvailableRoutesUseCase } from '@/infrastructure/di/modules/workflow.di'
import { EventBus } from '@/core/notifications/EventBus'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'

export const RUN_COMPLETION_TERMINAL_STATES = new Set(['PUBLISHED', 'REJECTED', 'CANCELLED'])
export const LAND_SCHEDULE_GATE_TERMINAL_STATES = new Set(['ADMINISTRATIVE_APPROVAL'])

function parseActorUserId(actorUserId: number | string): number | null {
  const parsed = typeof actorUserId === 'number' ? actorUserId : parseInt(String(actorUserId), 10)
  if (!parsed || isNaN(parsed) || parsed <= 0) {
    return null
  }
  return parsed
}

export class LandAcqWorkflowService {
  private txManager: PrismaTransactionManager

  constructor() {
    this.txManager = new PrismaTransactionManager()
  }

  /**
   * Called immediately after a new acq_proposal is created.
   * Creates the process row in public.process via WorkflowSpineEngine.
   */
  async initProposalWorkflow(
    proposalId: string,
    acqModeId: number,
    createdByUserId: number
  ): Promise<Result<{ instanceId: string; phase: string; tasksSpawned: number }>> {
    try {
      const canonicalMachine = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, acqModeId)
      await db.acq_proposal.update({
        where: { proposal_id: proposalId },
        data: { workflow_code: canonicalMachine },
      })

      const procRes = await workflowSpineEngine.createProcess({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: proposalId,
        flowCode: canonicalMachine,
        initialState: WORKFLOW_STAGE.DRAFTING,
        claimedBy: createdByUserId,
      })

      if (!procRes.isSuccess) {
        return Fail(procRes.error as string)
      }

      // Publish domain event for proposal creation
      await EventBus.publish({
        event_name: 'PROPOSAL_CREATED',
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: proposalId,
        user_id: String(createdByUserId),
        data: { proposalId, acqModeId, canonicalMachine },
      })

      return Ok({
        instanceId: procRes.value.id,
        phase: procRes.value.state,
        tasksSpawned: 0,
      })
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] initProposalWorkflow error:', e)
      return Fail(e.message ?? 'Failed to initialise proposal workflow')
    }
  }

  /**
   * Domain event hooks - publish events for downstream consumers.
   */
  async onPlotAdded(proposalId: string, actorUserId: number): Promise<Result<void>> {
    try {
      const validActor = parseActorUserId(actorUserId)
      if (!validActor) {
        return Fail('Invalid actor for workflow event')
      }

      await EventBus.publish({
        event_name: 'PLOT_ADDED',
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: proposalId,
        user_id: String(validActor),
        data: { proposalId, actorUserId: validActor },
      })
      return Ok(undefined)
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] onPlotAdded error:', e)
      return Fail(e.message ?? 'Failed to publish PLOT_ADDED event')
    }
  }

  async onChecklistSatisfied(
    proposalId: string,
    stageCode: string,
    actorUserId: number
  ): Promise<Result<void>> {
    try {
      const validActor = parseActorUserId(actorUserId)
      if (!validActor) {
        return Fail('Invalid actor for workflow event')
      }

      // Check current process state to ensure stageCode does not target a stale/inactive phase
      const proc = await db.process.findFirst({
        where: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
        },
      })
      if (proc && stageCode && stageCode !== proc.state) {
        console.warn(`[onChecklistSatisfied] stageCode '${stageCode}' does not match active process state '${proc.state}' - scoping strictly to active phase`);
      }
      const effectiveStage = proc?.state || stageCode

      await EventBus.publish({
        event_name: 'CHECKLIST_SATISFIED',
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: proposalId,
        user_id: String(validActor),
        data: { proposalId, stageCode: effectiveStage, requestedStageCode: stageCode, actorUserId: validActor },
      })
      return Ok(undefined)
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] onChecklistSatisfied error:', e)
      return Fail(e.message ?? 'Failed to publish CHECKLIST_SATISFIED event')
    }
  }

  async onAdjacentMinesSelected(
    proposalId: string,
    actorUserId: number | string,
    _options?: { user?: any; isPrivileged?: boolean }
  ): Promise<Result<void>> {
    try {
      const validActor = parseActorUserId(actorUserId)
      if (!validActor) {
        return Fail('Invalid actor for workflow event')
      }

      await EventBus.publish({
        event_name: 'ADJACENT_MINES_SELECTED',
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: proposalId,
        user_id: String(validActor),
        data: { proposalId, actorUserId: validActor },
      })
      return Ok(undefined)
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] onAdjacentMinesSelected error:', e)
      return Fail(e.message ?? 'Failed to publish ADJACENT_MINES_SELECTED event')
    }
  }

  async onCostCalcSubmitted(
    proposalId: string,
    actorUserId: number | string,
    _options?: { user?: any; isPrivileged?: boolean }
  ): Promise<Result<void>> {
    try {
      const validActor = parseActorUserId(actorUserId)
      if (!validActor) {
        return Fail('Invalid actor for workflow event')
      }

      await EventBus.publish({
        event_name: 'COST_CALC_SUBMITTED',
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: proposalId,
        user_id: String(validActor),
        data: { proposalId, actorUserId: validActor },
      })
      return Ok(undefined)
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] onCostCalcSubmitted error:', e)
      return Fail(e.message ?? 'Failed to publish COST_CALC_SUBMITTED event')
    }
  }

  async onMilestoneRecorded(
    proposalId: string,
    milestoneCode: string,
    actorUserId: number
  ): Promise<Result<void>> {
    try {
      const validActor = parseActorUserId(actorUserId)
      if (!validActor) {
        return Fail('Invalid actor for workflow event')
      }

      await EventBus.publish({
        event_name: 'MILESTONE_RECORDED',
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: proposalId,
        user_id: String(validActor),
        data: { proposalId, milestoneCode, actorUserId: validActor },
      })
      return Ok(undefined)
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] onMilestoneRecorded error:', e)
      return Fail(e.message ?? 'Failed to publish MILESTONE_RECORDED event')
    }
  }

  /**
   * Forward Proposal to Next Phase using single-writer spine engine.
   */
  async forwardToPhase(
    proposalId: string,
    targetPhase: string,
    _assignedUserIds: number[],
    actorUserId: number,
    actorRole: string,
    justification?: string
  ): Promise<Result<{ newPhase: string; tasksSpawned: number }>> {
    try {
      const validActor = parseActorUserId(actorUserId)
      if (!validActor) {
        return Fail('Invalid actor for workflow event')
      }
      const proc = await db.process.findFirst({
        where: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
        },
      })
      if (!proc) return Fail('No active workflow found for this proposal')

      const trimmedJustification = justification?.trim() ?? ''
      const safeJustification =
        trimmedJustification.length >= 20
          ? trimmedJustification
          : `Transitioning proposal to ${targetPhase} phase`

      const routeRes = await workflowSpineEngine.route({
        processId: proc.id,
        action: 'FORWARD',
        toState: targetPhase,
        actorId: actorUserId,
        actorRoles: [actorRole || 'Surveyor'],
        justification: safeJustification,
      })

      if (!routeRes.isSuccess) {
        return Fail(routeRes.error as string)
      }

      // Publish domain event for proposal forwarded
      await EventBus.publish({
        event_name: 'PROPOSAL_FORWARDED',
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: proposalId,
        user_id: String(actorUserId),
        data: { 
          proposalId, 
          fromPhase: proc.state, 
          toPhase: targetPhase, 
          actorUserId, 
          actorRole,
          justification: safeJustification 
        },
      })

      return Ok({ newPhase: routeRes.value.toState, tasksSpawned: 0 })
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] forwardToPhase error:', e?.message)
      return Fail('Failed to forward proposal')
    }
  }

  /**
   * Virtual task stubs for backward-compatible action centers.
   */
  async spawnAdHocTask(
    _proposalId: string,
    _payload: any
  ): Promise<Result<{ taskId: string }>> {
    return Ok({ taskId: 'virtual' })
  }

  async getPendingTasksForUser(
    _proposalId: string,
    _userId: number
  ): Promise<Result<any[]>> {
    return Ok([])
  }

  async canForward(
    proposalId: string
  ): Promise<Result<{ allowed: boolean; blockingCount: number }>> {
    const proc = await db.process.findFirst({
      where: {
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: proposalId,
      },
    })
    if (!proc) return Ok({ allowed: false, blockingCount: 0 })

    const routesRes = await getAvailableRoutesUseCase.execute({
      processId: proc.id,
      actorRoles: ['Admin', 'Surveyor'],
    })
    if (!routesRes.isSuccess) return Ok({ allowed: false, blockingCount: 0 })

    const allowed = routesRes.value.routes.some((r) => r.allowed)
    return Ok({ allowed, blockingCount: allowed ? 0 : 1 })
  }
}

export const landAcqWorkflowService = new LandAcqWorkflowService()
