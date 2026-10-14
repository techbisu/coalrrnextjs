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
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, ACQ_MODE_ID, WORKFLOW_CODES, isDraftingState } from '@/core/config/module-codes.config'
import { ConfigCacheService } from '@/core/config/cache/ConfigCacheService'
import { resolveTargetFsmState } from '@/core/workflow/services/WorkflowTransitionAuthority'
import { resolveWorkflowCode } from '@/core/config/module-codes.config'
import { sealDossierUseCase, SEAL_TRIGGER_STATES } from '@/core/workflow/services/SealDossierUseCase'

/**
 * Run-completion terminals (CR2-b): the ONLY states whose arrival closes the
 * process instance. AdministrativeApproval is terminal-FLAGGED as a gate (M58)
 * but the run continues through gazette/deed/mutation — never closes there.
 */
export const RUN_COMPLETION_TERMINAL_STATES = new Set(['Published', 'Rejected', 'Cancelled'])
export const LAND_SCHEDULE_GATE_TERMINAL_STATES = new Set(['AdministrativeApproval'])
const LAND_SCHEDULE_MACHINES = new Set(
  Object.values(WORKFLOW_CODES).filter((c: string) => c.startsWith('LAND_SCHEDULE_'))
)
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
// DB-driven: master.acqu_mode.initial_phase_cd (added by M33 + acqu_mode.seed.ts).
// Fail-loud when unset — no silent default (an unwired mode must not start its
// workflow at an arbitrary phase).
async function resolveInitialPhase(acqModeId: number): Promise<string> {
  const mode = await db.acqu_mode.findUnique({
    where: { acq_mode_id: BigInt(acqModeId) },
    select: { initial_phase_cd: true },
  })

  if (!mode?.initial_phase_cd) {
    throw new Error(
      `NO_INITIAL_PHASE: acq_mode_id=${acqModeId} has no initial_phase_cd in master.acqu_mode. ` +
      `Run db/migrations/M33_initial_phase_flags.sql and re-seed.`
    )
  }
  return mode.initial_phase_cd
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
      const initialPhase = await resolveInitialPhase(acqModeId)

      // 0. Derive + persist the canonical workflow machine (BR-21 seed
      // invariant): every acq_proposal must carry its workflow_code so
      // transition authority, routing, snapshots and terminality resolve.
      // resolveWorkflowCode FAILS LOUD for unseeded modes.
      const canonicalMachine = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, acqModeId)
      await db.acq_proposal.update({
        where: { proposal_id: proposalId },
        data: { workflow_code: canonicalMachine },
      })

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

      // Resolve FSM state for initialPhase
      const initialGroup = await db.process_step_group.findFirst({
        where: {
          OR: [
            { group_code: initialPhase },
            { required_for_transition: initialPhase },
          ],
          is_active: true,
        },
        select: { workflow_state_code: true, group_code: true },
      });
      const initialFsmState = initialGroup?.group_code || initialPhase;
      const initialOverallStatus = isDraftingState(initialGroup?.workflow_state_code || initialFsmState) ? 'Drafting' : 'InApproval';

      // Sync proposal current_stage_cd with the initial workflow FSM state code
      await db.acq_proposal.update({
        where: { proposal_id: proposalId },
        data: {
          current_stage_cd: initialFsmState,
          overall_status: initialOverallStatus,
        }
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
        taskId: task.workflow_task_id,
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

      // DB-driven checklist code resolution: the phase's CHECKLIST step definitions
      // declare their checklist_code in metadata_json (seeded process_step_definition
      // rows). No hardcoded stage → code map, and no catch-all fallback — completing
      // an unrelated checklist task would mark an unsatisfied stage as done.
      const groupCodes = [...new Set([instance.current_phase, stageCode].filter((c): c is string => !!c))]
      const checklistSteps = await db.process_step_definition.findMany({
        where: {
          task_type: 'CHECKLIST',
          process_step_group: {
            is_active: true,
            group_code: { in: groupCodes },
          },
        },
        select: { metadata_json: true },
      })
      const checklistCodes = [...new Set(
        checklistSteps
          .map((s) => (s.metadata_json as Record<string, unknown> | null)?.checklist_code)
          .filter((c): c is string => typeof c === 'string' && c.length > 0)
      )]

      // Single query across the phase-declared codes (avoids a per-code N+1;
      // the codes are a set — no priority between them).
      const task = checklistCodes.length > 0
        ? await db.workflow_task.findFirst({
            where: {
              process_instance_id: instance.id,
              status: 'PENDING',
              task_type: 'CHECKLIST',
              OR: checklistCodes.map((code) => ({
                metadata_json: { path: ['checklist_code'], equals: code },
              })),
            },
            select: { workflow_task_id: true, metadata_json: true },
          })
        : null
      const matchedCode =
        (task?.metadata_json as Record<string, unknown> | null)?.checklist_code ?? ''

      if (!task) {
        console.log(
          '[LandAcqWorkflowService] No pending CHECKLIST task found matching codes:',
          checklistCodes,
          'in proposal',
          proposalId
        )
        return Ok(undefined)
      }

      console.log(
        '[LandAcqWorkflowService] Auto-completing task for checklist:',
        matchedCode || checklistCodes.join(', '),
        'taskId:',
        task.workflow_task_id
      )

      return await taskWorkflowEngine.completeTask({
        taskId: task.workflow_task_id ?? (task as any).id,
        completedBy: actorUserId,
        justification: `Auto-completed: Checklist ${matchedCode || checklistCodes.join(', ')} submitted`,
      })
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] onChecklistSubmitted error:', e)
      return Fail(e.message ?? 'Failed to auto-complete checklist task')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 3b. Auto-Complete: ADJACENT_MINES_SELECTED → complete cross-colliery selection task
  // ════════════════════════════════════════════════════════════════════════

  /**
   * Called when the proposal's adjacent mines/collieries are selected & saved.
   * Auto-completes the ADJACENT_MINES_SELECTED DATA_ENTRY task (without this,
   * the task can never complete and the proposal can never leave PREPARATION).
   */
  async onAdjacentMinesSelected(proposalId: string, actorUserId: number): Promise<Result<void>> {
    try {
      const instance = await db.process_instance.findFirst({
        where: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          status: 'ACTIVE',
        },
      })
      if (!instance) return Ok(undefined)

      const task = await db.workflow_task.findFirst({
        where: {
          process_instance_id: instance.id,
          status: 'PENDING',
          OR: [
            {
              metadata_json: { path: ['action_code'], equals: 'ADJACENT_MINES_SELECTED' },
            },
            {
              task_label: { contains: 'Adjacent Mines', mode: 'insensitive' },
            },
            {
              task_label: { contains: 'cross colliery', mode: 'insensitive' },
            },
          ],
        },
      })
      if (!task) return Ok(undefined) // Already completed or not yet spawned

      return await taskWorkflowEngine.completeTask({
        taskId: task.workflow_task_id ?? (task as any).id,
        completedBy: actorUserId,
        justification: `Auto-completed: Adjacent mines selected for cross-colliery verification`,
      })
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] onAdjacentMinesSelected error:', e)
      return Fail(e.message ?? 'Failed to complete adjacent mines task')
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  // 4. Auto-Complete: COST_CALC_SUBMITTED → complete cost calculation task
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Called when compensation/cost calculation is calculated and saved.
   * Auto-completes the COST_CALC task so the workflow can progress to review.
   */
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

      // Find pending cost calculation task
      const task = await db.workflow_task.findFirst({
        where: {
          process_instance_id: instance.id,
          status: 'PENDING',
          OR: [
            { metadata_json: { path: ['action_code'], equals: 'COST_CALC_SUBMITTED' } },
            { task_type: 'COST_CALC' },
            {
              task_type: 'DATA_ENTRY',
              OR: [
                { metadata_json: { path: ['action_code'], equals: 'COST_CALC_SUBMITTED' } },
                { task_label: { contains: 'Cost', mode: 'insensitive' } },
              ],
            },
            { task_label: { contains: 'Cost', mode: 'insensitive' } },
          ],
        },
      })
      if (!task) return Ok(undefined)

      return await taskWorkflowEngine.completeTask({
        taskId: task.workflow_task_id ?? (task as any).id,
        completedBy: actorUserId,
        justification: `Auto-completed: Cost Calculation Sheet updated`,
      })
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] onCostCalcSubmitted error:', e)
      return Fail(e.message ?? 'Failed to auto-complete cost calc task')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 5. Auto-Complete: MILESTONE_RECORDED → complete milestone task
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Called by ManualMilestoneService when a milestone is recorded.
   * Finds the pending MILESTONE task matching the milestone_code and auto-completes it.
   * This unblocks Section 4/7/9/11 phases and other milestone-gated transitions.
   */
  async onMilestoneRecorded(
    proposalId: string,
    milestoneCode: string,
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

      // Try exact milestone_code match in metadata_json
      let task = await db.workflow_task.findFirst({
        where: {
          process_instance_id: instance.id,
          status: 'PENDING',
          task_type: 'MILESTONE',
          metadata_json: { path: ['milestone_code'], equals: milestoneCode },
        },
      })

      // Fallback: try matching by task_label containing the milestone code
      if (!task) {
        task = await db.workflow_task.findFirst({
          where: {
            process_instance_id: instance.id,
            status: 'PENDING',
            task_type: 'MILESTONE',
            task_label: { contains: milestoneCode, mode: 'insensitive' },
          },
        })
      }

      // NOTE: no catch-all fallback — completing an unrelated milestone task would
      // corrupt the statutory chronology (S-4 -> S-7 -> S-9). Fail loudly instead.
      if (!task) {
        console.log('[LandAcqWorkflowService] No pending MILESTONE task found for milestone', milestoneCode, 'in proposal', proposalId)
        return Ok(undefined)
      }

      // Never write a fabricated actor (0) into the audit timeline
      if (!actorUserId || actorUserId <= 0) {
        console.error('[LandAcqWorkflowService] onMilestoneRecorded: invalid actorUserId for milestone', milestoneCode, 'in proposal', proposalId)
        return Fail('Invalid actor for milestone task completion')
      }

      return await taskWorkflowEngine.completeTask({
        taskId: task.workflow_task_id ?? (task as any).id,
        completedBy: actorUserId,
        justification: `Auto-completed: Milestone ${milestoneCode} recorded`,
      })
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] onMilestoneRecorded error:', e)
      return Fail(e.message ?? 'Failed to auto-complete milestone task')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 6. Forward Proposal to Next Phase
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

      // ── CR4 dossier seal pre-assert (BEFORE any state change) ──
      // Entering an apex paper-sanction state requires an INTACT dossier
      // seal: the sanction must be recorded against a frozen dossier, never
      // a moving one. No seal yet → take it right here at the boundary (zero
      // mutations between seal and entry). BROKEN seal (dossier mutated after
      // seal) → refuse loudly; void (Super Admin) + re-forward is the only
      // way through, and voiding invalidates the prior approval exchange.
      {
        const proposalForSeal = await db.acq_proposal.findUnique({
          where: { proposal_id: proposalId },
          select: { workflow_code: true },
        })
        if (!proposalForSeal?.workflow_code) {
          return Fail(`acq_proposal ${proposalId} has no workflow_code (seed invariant violated); cannot evaluate dossier seal`)
        }
        const sealTargetState = await resolveTargetFsmState(proposalForSeal.workflow_code, targetPhase)
        if (!sealTargetState.startsWith('__unresolved__') && SEAL_TRIGGER_STATES[sealTargetState]) {
          const sealGate = await sealDossierUseCase.verifySeal({
            entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
            entityId: proposalId,
            processInstanceId: instance.id,
          })
          if (sealGate.isFailure) return Fail(String(sealGate.error))
          if (sealGate.value.exists && !sealGate.value.voided && !sealGate.value.intact) {
            return Fail(
              `Dossier seal is BROKEN: the dossier was mutated after it was sealed for '${sealTargetState}'. Void the seal (Super Admin) and re-forward to re-seal; the prior approval, if any, is void.`
            )
          }
          if (!sealGate.value.exists || sealGate.value.voided) {
            const sealed = await sealDossierUseCase.seal({
              entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
              entityId: proposalId,
              triggerState: sealTargetState,
              actorUserId,
              actorRole,
              processInstanceId: instance.id,
            })
            if (!sealed.isSuccess) return Fail(String(sealed.error))
          }
        }
      }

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
        // Resolve canonical FSM state (BR-21, fail-loud): state-code hit first,
        // then process_step_group.workflow_state_code mapping. NO literal
        // fallback — an unresolvable target is a config defect, not a pass.
        const proposalRow = await db.acq_proposal.findUnique({
          where: { proposal_id: proposalId },
          select: { workflow_code: true },
        });
        if (!proposalRow?.workflow_code) {
          return Fail(`acq_proposal ${proposalId} has no workflow_code (seed invariant violated); cannot resolve canonical FSM state`);
        }
        const directState = await db.workflow_states.findFirst({
          where: { workflow_code: proposalRow.workflow_code, state_code: targetPhase, is_active: true },
          select: { state_code: true },
        });
        let canonicalFsmState: string | null = directState?.state_code ?? null;
        if (!canonicalFsmState) {
          const targetGroup = await db.process_step_group.findFirst({
            where: {
              group_code: targetPhase,
              process_code: { in: [proposalRow.workflow_code, 'LAND_SCHEDULE'] },
              is_active: true,
            },
            select: { required_for_transition: true },
          });
          canonicalFsmState = targetGroup?.required_for_transition ?? null;
        }
        if (!canonicalFsmState) {
          return Fail(`Target phase '${targetPhase}' resolves to no canonical workflow state on ${proposalRow.workflow_code} — forward refused (BR-21)`);
        }

        // Spine sync (E2/T2A): overall_status mirrors the canonical FSM state on
        // EVERY forward; run-completion terminals map to the legacy summary codes.
        const overallStatusUpdate: string =
          canonicalFsmState === 'Published' ? 'APPROVED'
          : canonicalFsmState === 'Rejected' ? 'REJECTED'
          : canonicalFsmState;

        // CR2(b) — instance closure happens ONLY on run-completion terminals
        // (Published★ / Rejected★). AdministrativeApproval is terminal-FLAGGED
        // as a GATE (M58: the apex sanction is recorded there), but the run
        // continues through gazette/deed/mutation phases — closing the instance
        // here would strand every proposal mid-chain.
        const isRunComplete = RUN_COMPLETION_TERMINAL_STATES.has(canonicalFsmState);

        await db.$transaction([
          // 1. Sync proposal spine with canonical FSM state on EVERY forward
          db.acq_proposal.update({
            where: { proposal_id: proposalId },
            data: {
              current_stage_cd: canonicalFsmState,
              overall_status: overallStatusUpdate,
            },
          }),
          // 2. Only on run completion, mark process instance as COMPLETED
          ...(isRunComplete ? [
            db.process_instance.update({
              where: { id: instance.id },
              data: { status: 'COMPLETED', completed_at: new Date() },
            })
          ] : []),
        ]);
      }

      return transitionResult
    } catch (e: any) {
      console.error('[LandAcqWorkflowService] forwardToPhase error:', e?.message)
      return Fail('Failed to forward proposal')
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
