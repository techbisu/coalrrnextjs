/**
 * LandAcqWorkflowService
 *
 * Connects Land Acquisition domain events to the TaskWorkflowEngine.
 * This is the ONLY place in the land-acq module that talks to workflow —
 * all other services remain domain-pure.
 *
 * Responsibilities:
 *  - Initialise the process instance when a proposal is created.
 *  - React to domain events (PLOT_ADDED, CHECKLIST_SATISFIED) to auto-complete tasks.
 *  - Expose transitionPhase() for the Forward API route.
 *  - Expose spawnAdHocTask() for parallel/return routing.
 */

import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { taskWorkflowEngine } from '@/core/workflow/TaskWorkflowEngine'
import { processInstanceService } from '@/core/workflow/services/ProcessInstanceService'
import { FactResolver } from '@/core/flags/services/FactResolver'
import { AcqLandScheduleFactAdapter } from '@/core/flags/adapters/AcqLandScheduleFactAdapter'
import { EntityFlagService } from '@/core/flags/services/EntityFlagService'
import { PrismaEntityFlagRepository } from '@/core/flags/infrastructure/persistence/PrismaEntityFlagRepository'
import type { TransitionPhasePayload, AdHocTaskPayload } from '@/core/workflow/TaskWorkflowEngine'

function buildFactResolver(): FactResolver {
  const repo = new PrismaEntityFlagRepository()
  const resolver = new FactResolver(repo)
  resolver.registerAdapter(new AcqLandScheduleFactAdapter())
  return resolver
}

// ─── Determine the correct initial phase from acq_mode_id ────────────────────
function resolveInitialPhase(acqModeId: number): string {
  if (acqModeId === ACQ_MODE_ID.CBA) return 'CBA_PREPARATION'
  return 'INITIATION'
}

export class LandAcqWorkflowService {

  // ══════════════════════════════════════════════════════════════════════════
  // 1. Initialise Workflow on Proposal Creation
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Called immediately after a new acq_proposal is created.
   * Creates the process_instance and spawns the first phase's mandatory tasks.
   */
  async initProposalWorkflow(
    proposalId: string,
    acqModeId: number,
    createdByUserId: number
  ): Promise<Result<{ instanceId: string; phase: string; tasksSpawned: number }>> {
    try {
      const initialPhase = resolveInitialPhase(acqModeId)

      // 1. Get or create the process_instance
      const instanceResult = await processInstanceService.getOrCreateInstance(
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        proposalId,
        MODULE_CODES.LAND_SCHEDULE,
        initialPhase,
        String(createdByUserId)
      )
      if (!instanceResult.isSuccess) return Fail(instanceResult.error as string)

      const instance = instanceResult.value as any

      // 2. Resolve live facts for the proposal
      const resolver = buildFactResolver()
      const factsResult = await resolver.resolveFacts(
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        proposalId
      )
      const resolvedFacts = factsResult.facts

      // 3. Spawn the mandatory tasks for the initial phase
      const spawnResult = await taskWorkflowEngine.spawnPhaseTasks(
        MODULE_CODES.LAND_SCHEDULE,
        instance.id,
        initialPhase,
        [createdByUserId],
        resolvedFacts
      )

      if (!spawnResult.isSuccess) {
        return Fail(`Failed to spawn initial workflow tasks: ${spawnResult.error}`)
      }

      // Sync proposal current_stage_cd with the initial workflow phase code
      await db.acq_proposal.update({
        where: { proposal_id: proposalId },
        data: { current_stage_cd: initialPhase }
      })

      return Ok({ instanceId: instance.id, phase: initialPhase, tasksSpawned: spawnResult.value!.spawned })
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] initProposalWorkflow error:', e)
      return Fail(e.message ?? 'Failed to initialise proposal workflow')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 2. Auto-Complete: PLOT_ADDED → complete plot-schedule task
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Called by PlotScheduleService when a plot is successfully saved.
   * Finds the pending PLOT_ADDED milestone task and auto-completes it.
   */
  async onPlotAdded(proposalId: string, actorUserId: number): Promise<Result<void>> {
    try {
      // Find the process instance
      const instance = await db.process_instance.findFirst({
        where: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          status: 'ACTIVE',
        },
      })
      if (!instance) return Ok(undefined) // No active workflow — not an error

      // Find the pending ADD_PLOT_SCHEDULE or PLOT_ADDED milestone task
      const task = await db.workflow_task.findFirst({
        where: {
          process_instance_id: instance.id,
          status: 'PENDING',
          OR: [
            {
              task_type: 'MILESTONE',
              metadata_json: { path: ['milestone_code'], equals: 'PLOT_ADDED' },
            },
            {
              task_type: 'DATA_ENTRY',
              metadata_json: { path: ['action_code'], equals: 'PLOT_ADDED' },
            }
          ]
        },
      })
      if (!task) return Ok(undefined) // Already completed or not yet spawned

      // Verify business rule: at least 1 plot exists
      const plotCount = await db.plot_schedule.count({ where: { proposal_id: proposalId } })
      if (plotCount < 1) return Ok(undefined)

      // Auto-complete the task
      return await taskWorkflowEngine.completeTask({
        taskId: task.id,
        completedBy: actorUserId,
        justification: `Auto-completed: ${plotCount} plot(s) added to schedule`,
      })
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] onPlotAdded error:', e)
      return Fail(e.message ?? 'Failed to auto-complete plot task')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 3. Auto-Complete: CHECKLIST_SATISFIED → complete checklist task
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Called by the ChecklistService when all required items are satisfied.
   * Finds the pending CHECKLIST task matching the checklist_code and auto-completes it.
   */
  async onChecklistSatisfied(
    proposalId: string,
    stageCode: string,
    actorUserId: number
  ): Promise<Result<void>> {
    try {
      const instance = await db.process_instance.findFirst({
        where: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          status: 'ACTIVE',
        },
      })
      if (!instance) return Ok(undefined)

      // Map the UI stage code to the actual checklist code in the database
      let targetChecklistCode = stageCode;
      if (stageCode === 'CBA_PREPARATION' || stageCode === 'INITIATION') targetChecklistCode = 'CL_1';
      else if (stageCode === 'CBA_SECTION_4' || stageCode === 'Section4Unit') targetChecklistCode = 'CL_CBA_SEC_4';
      else if (stageCode === 'CBA_SECTION_7' || stageCode === 'Section7Unit') targetChecklistCode = 'CL_CBA_SEC_7';
      else if (stageCode === 'CBA_SECTION_9' || stageCode === 'Section9Unit') targetChecklistCode = 'CL_CBA_SEC_9';
      else if (stageCode === 'CBA_SECTION_11' || stageCode === 'Section11Unit') targetChecklistCode = 'CL_CBA_SEC_11';

      // Try exact checklist_code match first
      let task = await db.workflow_task.findFirst({
        where: {
          process_instance_id: instance.id,
          status: 'PENDING',
          task_type: 'CHECKLIST',
          metadata_json: { path: ['checklist_code'], equals: targetChecklistCode },
        },
      })
      // Fallback: match any pending CHECKLIST task (first one found)
      if (!task) {
        console.log('[LandAcqWorkflowService] No CHECKLIST task matched code', targetChecklistCode, '- trying fallback');
        task = await db.workflow_task.findFirst({
          where: {
            process_instance_id: instance.id,
            status: 'PENDING',
            task_type: 'CHECKLIST',
          },
        })
      }
      if (!task) {
        console.log('[LandAcqWorkflowService] No pending CHECKLIST task found for proposal', proposalId);
        return Ok(undefined)
      }

      return await taskWorkflowEngine.completeTask({
        taskId: task.id,
        completedBy: actorUserId,
        justification: `Auto-completed: Checklist ${targetChecklistCode} fully satisfied`,
      })
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] onChecklistSatisfied error:', e)
      return Fail(e.message ?? 'Failed to auto-complete checklist task')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 4. Auto-Complete: COST_CALC_SUBMITTED → complete cost calc task
  // ══════════════════════════════════════════════════════════════════════════

  async onCostCalcSubmitted(proposalId: string, actorUserId: number): Promise<Result<void>> {
    try {
      const instance = await db.process_instance.findFirst({
        where: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          status: 'ACTIVE',
        },
      })
      if (!instance) return Ok(undefined)

      // Try exact metadata match first
      let task = await db.workflow_task.findFirst({
        where: {
          process_instance_id: instance.id,
          status: 'PENDING',
          task_type: 'DATA_ENTRY',
          metadata_json: { path: ['action_code'], equals: 'COST_CALC_SUBMITTED' },
        },
      })
      // Fallback: match any pending DATA_ENTRY/CHECKLIST task whose label mentions cost calculation
      if (!task) {
        task = await db.workflow_task.findFirst({
          where: {
            process_instance_id: instance.id,
            status: 'PENDING',
            OR: [
              { task_type: 'DATA_ENTRY' },
              { task_type: 'CHECKLIST' },
            ],
            task_label: { contains: 'Cost', mode: 'insensitive' },
          },
        })
      }
      if (!task) return Ok(undefined)

      return await taskWorkflowEngine.completeTask({
        taskId: task.id,
        completedBy: actorUserId,
        justification: `Auto-completed: Cost Calculation Sheet updated`,
      })
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] onCostCalcSubmitted error:', e)
      return Fail(e.message ?? 'Failed to auto-complete cost calc task')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 5. Forward Proposal to Next Phase
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Called by the Forward API route.
   * Resolves live facts, then delegates to TaskWorkflowEngine.transitionPhase().
   */
  async forwardToPhase(
    proposalId: string,
    targetPhase: string,
    assignedUserIds: number[],
    actorUserId: number,
    actorRole: string,
    justification?: string
  ): Promise<Result<{ newPhase: string; tasksSpawned: number }>> {
    try {
      const instance = await db.process_instance.findFirst({
        where: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          status: 'ACTIVE',
        },
      })
      if (!instance) return Fail('No active workflow found for this proposal')

      // Resolve live facts for conditional task filtering
      const resolver = buildFactResolver()
      const factsResult = await resolver.resolveFacts(
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        proposalId
      )

      const transitionResult = await taskWorkflowEngine.transitionPhase(
        {
          instanceId: instance.id,
          targetPhase,
          assignedUserIds,
          actorUserId,
          actorRole,
          justification,
        },
        factsResult.facts
      )

      if (transitionResult.isSuccess) {
        // Sync proposal current_stage_cd with the new workflow phase code
        await db.acq_proposal.update({
          where: { proposal_id: proposalId },
          data: { current_stage_cd: targetPhase }
        })
      }

      return transitionResult
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] forwardToPhase error:', e)
      return Fail(e.message ?? 'Failed to forward proposal')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 5. Spawn Ad-Hoc Task (Parallel Review / Return / Delegation)
  // ══════════════════════════════════════════════════════════════════════════

  async spawnAdHocTask(
    proposalId: string,
    payload: Omit<AdHocTaskPayload, 'processInstanceId'>
  ): Promise<Result<{ taskId: string }>> {
    const instance = await db.process_instance.findFirst({
      where: {
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: proposalId,
        status: 'ACTIVE',
      },
    })
    if (!instance) return Fail('No active workflow found for this proposal')

    return taskWorkflowEngine.spawnAdHocTask({ ...payload, processInstanceId: instance.id })
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 6. Get user's pending tasks (for Action Center UI)
  // ══════════════════════════════════════════════════════════════════════════

  async getPendingTasksForUser(
    proposalId: string,
    userId: number
  ): Promise<Result<any[]>> {
    const instance = await db.process_instance.findFirst({
      where: {
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: proposalId,
        status: 'ACTIVE',
      },
    })
    if (!instance) return Ok([])

    return taskWorkflowEngine.getPendingTasksForUser(instance.id, userId)
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 7. Can Forward? (gate check for UI button state)
  // ══════════════════════════════════════════════════════════════════════════

  async canForward(
    proposalId: string
  ): Promise<Result<{ allowed: boolean; blockingCount: number }>> {
    const instance = await db.process_instance.findFirst({
      where: {
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: proposalId,
        status: 'ACTIVE',
      },
    })
    if (!instance) return Ok({ allowed: false, blockingCount: 0 })

    return taskWorkflowEngine.canTransition(instance.id)
  }
}

export const landAcqWorkflowService = new LandAcqWorkflowService()
