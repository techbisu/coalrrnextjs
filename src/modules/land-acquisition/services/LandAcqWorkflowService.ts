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
import { workflowSpineEngine, getAvailableRoutesUseCase } from '@/infrastructure/di/modules/workflow.di'

export const RUN_COMPLETION_TERMINAL_STATES = new Set(['Published', 'Rejected', 'Cancelled'])
export const LAND_SCHEDULE_GATE_TERMINAL_STATES = new Set(['AdministrativeApproval'])

export class LandAcqWorkflowService {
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
        initialState: 'Drafting',
        claimedBy: createdByUserId,
      })

      if (!procRes.isSuccess) {
        return Fail(procRes.error as string)
      }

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
   * Domain event hooks (auto-completed/evaluated by guards in the new spine).
   */
  async onPlotAdded(_proposalId: string, _actorUserId: number): Promise<Result<void>> {
    return Ok(undefined)
  }

  async onChecklistSatisfied(
    _proposalId: string,
    _stageCode: string,
    _actorUserId: number
  ): Promise<Result<void>> {
    return Ok(undefined)
  }

  async onAdjacentMinesSelected(
    _proposalId: string,
    _actorUserId: number | string,
    _options?: { user?: any; isPrivileged?: boolean }
  ): Promise<Result<void>> {
    return Ok(undefined)
  }

  async onCostCalcSubmitted(
    _proposalId: string,
    _actorUserId: number | string,
    _options?: { user?: any; isPrivileged?: boolean }
  ): Promise<Result<void>> {
    return Ok(undefined)
  }

  async onMilestoneRecorded(
    _proposalId: string,
    _milestoneCode: string,
    _actorUserId: number
  ): Promise<Result<void>> {
    return Ok(undefined)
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
