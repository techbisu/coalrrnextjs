/**
 * TaskWorkflowEngine — The core Task-Driven workflow orchestrator.
 *
 * Responsibilities (exactly three):
 *  1. spawnPhaseTasks()   — Read DB templates, evaluate show_if vs. FactResolver facts,
 *                           bulk-insert workflow_task rows for the active phase.
 *  2. completeTask()      — Mark a task COMPLETED, write a timeline_event, broadcast SSE.
 *  3. transitionPhase()   — Assert zero blocking-pending tasks, advance current_phase,
 *                           call spawnPhaseTasks() for the new phase.
 *
 * This engine is Prisma-aware (calls db directly) — it lives in the service layer only.
 * It NEVER throws; every public method returns Result<T>.
 */

import { db } from '@/lib/db'
import type { Prisma } from '@/lib/generated/prisma/client'
import { EventBus } from '@/core/notifications/EventBus'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, isDraftingState, normalizeCheckableEntityType, normalizeModuleCode } from '@/core/config/module-codes.config'
import { Audit } from '@/core/audit/services/AuditService'
import { nowEpoch } from '@/shared/utils/epoch'
import { Result, Ok, Fail } from '@/core'
import { timelineService } from './services/TimelineService'
import { edxOutcomeGuard } from './guards/EdxOutcomeGuard'
import { checklistFullySatisfiedGuard } from './guards/ChecklistFullySatisfiedGuard'
import { evaluateConditionNode } from '@/core/rules'
import { resolveActorPermissionNames, resolveWorkflowCodeForInstance, resolveCurrentFsmStateForInstance, resolveTargetFsmState } from './services/WorkflowTransitionAuthority'
import { SectionRegistry } from './sections/SectionRegistry'
import { isPrivileged, hasRole, hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { checklistTaskSpawnerService } from './services/ChecklistTaskSpawnerService'

const RUN_COMPLETION_TERMINAL_STATES = new Set(['Published', 'Rejected', 'Cancelled'])

// ─── Step definition type (matches Prisma process_step_definition) ─────────
interface StepDefinition {
  id: string
  step_key: string
  step_label: string
  step_order: number
  required_role: string | null
  show_if: Record<string, unknown> | null
  is_mandatory: boolean
  task_type: string
  metadata_json: Record<string, unknown> | null
  completion_source?: string
  completion_key?: string | null
  section_key?: string | null
}

// ─── Process definition type (matches Prisma process_definition) ───────────
interface ProcessDefinition {
  id: string
  process_code: string
  module_code: string
  name: string
}

// ─── Model_has_role with included role relation ────────────────────────────
interface ModelHasRoleWithRole {
  model_id: string
  model_type: string
  role: { name: string } | null
}

// ─── Task type enum (mirrors process_step_definition.task_type values) ──────
export type TaskType =
  | 'SIGNATURE'
  | 'CHECKLIST'
  | 'MILESTONE'
  | 'REVIEW'
  | 'DATA_ENTRY'
  | (string & {})

// ─── Payload for manually spawning an ad-hoc task (parallel / delegation) ───
export interface AdHocTaskPayload {
  processInstanceId: string
  phaseCode: string
  taskType: TaskType
  taskLabel: string
  assignedUserId: number | string
  assignedRole?: string
  isBlocking?: boolean
  metadataJson?: Record<string, unknown>
  dueAt?: Date
  actorUserId?: number | string
  actorRole?: string
}

// ─── Payload for transitioning to the next macro-phase ───────────────────────
export interface TransitionPhasePayload {
  instanceId: string
  targetPhase: string
  /** User IDs to bulk-assign spawned tasks (optional: engine resolves role-based if absent) */
  assignedUserIds?: (number | string)[]
  actorUserId: number | string
  actorRole: string
  justification?: string
}

// ─── Payload for completing a task ───────────────────────────────────────────
export interface CompleteTaskPayload {
  taskId: string
  completedBy: number | string
  justification?: string
  metadataJson?: Record<string, unknown>
  user?: {
    id: string | number
    roles?: string[]
    permissions?: string[]
  }
  isPrivileged?: boolean
}

export class TaskWorkflowEngine {

  // ══════════════════════════════════════════════════════════════════════════
  // 1. spawnPhaseTasks
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Reads process_step_group → process_step_definition templates for the given
   * process_code + phase_code, evaluates show_if rules against FactResolver facts,
   * and bulk-inserts workflow_task rows assigned to the provided userIds.
   *
   * @param processCode   e.g. 'LAND_SCHEDULE'
   * @param instanceId    process_instance.id
   * @param phaseCode     e.g. 'CBA_SECTION_4'
   * @param assignedUserIds  One user per spawned task (mapped by required_role if needed)
   * @param resolvedFacts Live facts from FactResolver for conditional filtering
   */
  async spawnPhaseTasks(
    processCode: string,
    instanceId: string,
    phaseCode: string,
    assignedUserIds: (number | string)[],
    resolvedFacts: Record<string, unknown> = {}
  ): Promise<Result<{ spawned: number }>> {
    try {
      // 0. Spawn checklist desk tasks in lockstep with phase transition
      let checklistSpawned = 0
      try {
        const instance = await db.process_instance.findUnique({
          where: { id: instanceId },
          select: {
            entity_type: true,
            entity_id: true,
            process_definition: { select: { module_code: true } },
          },
        })
        if (instance) {
          const chkRes = await checklistTaskSpawnerService.spawnTasksForChecklistStage({
            processInstanceId: instanceId,
            moduleCode: instance.process_definition?.module_code || processCode,
            checkableType: instance.entity_type,
            checkableId: instance.entity_id,
            phaseCode,
            stageCode: phaseCode,
          })
          checklistSpawned = chkRes.spawned
        }
      } catch (chkErr) {
        console.warn('[TaskWorkflowEngine] Checklist desk task spawning warning:', chkErr)
      }

      // 1. Find the phase group template
      // Support matching by group_code or canonical required_for_transition
      const group = await db.process_step_group.findFirst({
        where: {
          process_code: processCode,
          OR: [
            { group_code: phaseCode },
            { required_for_transition: phaseCode },
          ],
          is_active: true,
        },
        include: {
          process_step_definition: {
            orderBy: { step_order: 'asc' },
          },
        },
      })

      if (!group) {
        // No template defined — not an error, return checklist spawned count
        return Ok({ spawned: checklistSpawned })
      }

      // 2. Filter by show_if rules against live facts via unified evaluateConditionNode
      const eligibleSteps = group.process_step_definition.filter((step) => {
        if (!step.show_if) return true
        return evaluateConditionNode(step.show_if, resolvedFacts)
      })

      if (eligibleSteps.length === 0) {
        return Ok({ spawned: checklistSpawned })
      }

      // IDEMPOTENCY GUARD: if this phase already has non-checklist tasks, do NOT re-spawn
      const candidatePhaseCodes = [phaseCode]
      if (group.required_for_transition && !candidatePhaseCodes.includes(group.required_for_transition)) {
        candidatePhaseCodes.push(group.required_for_transition)
      }
      if (group.group_code && !candidatePhaseCodes.includes(group.group_code)) {
        candidatePhaseCodes.push(group.group_code)
      }

      const existingCount = await db.workflow_task.count({
        where: {
          process_instance_id: instanceId,
          phase_code: { in: candidatePhaseCodes },
          task_type: { not: 'CHECKLIST' },
        },
      })
      if (existingCount > 0) {
        return Ok({ spawned: checklistSpawned })
      }

      // 3. Resolve per-role user assignments
      // If assignedUserIds provided, look up each user's role and match against step required_role.
      // Exact matching against normalized canonical role.name per A8 invariant.
      const norm = (s: string) => s.toLowerCase().replace(/[-_\s]/g, '')
      let roleUserMap: Map<string, number> = new Map()
      if (assignedUserIds.length > 0) {
        // Deduplicate user IDs
        const uniqueUserIds = [...new Set(assignedUserIds.filter(id => Boolean(id)))]
        if (uniqueUserIds.length > 0) {
          // Roles are in model_has_role → role tables, not on the user model
          const modelRoles = await db.model_has_role.findMany({
            where: { model_id: { in: uniqueUserIds.map(String) }, model_type: 'user' },
            include: { role: true },
          })
          // Build normalized canonical role.name → userId mapping (first user per role wins)
          for (const mr of modelRoles) {
            const mrTyped = mr as ModelHasRoleWithRole
            const roleName = mrTyped.role?.name
            const parsed = parseInt(mr.model_id, 10)
            const userId = isNaN(parsed) ? null : parsed
            if (roleName && userId !== null) {
              const nr = norm(roleName)
              if (!roleUserMap.has(nr)) {
                roleUserMap.set(nr, userId)
              }
            }
          }
        }
      }

      // 4. Batch-resolve role → userId for unmatched roles (prevents N+1 queries)
      const unmatchedRoles = [...new Set(
        eligibleSteps
          .filter(s => {
            if (!s.required_role) return false
            const nr = norm(s.required_role)
            return !roleUserMap.has(nr)
          })
          .map(s => s.required_role!)
      )]

      const roleFallbackMap: Map<string, number> = new Map()
      if (unmatchedRoles.length > 0) {
        const dbRoles = await db.model_has_role.findMany({
          where: { model_type: 'user', role: { name: { in: unmatchedRoles, mode: 'insensitive' } } },
          include: { role: true },
        })
        for (const mr of dbRoles) {
          const mrTyped = mr as ModelHasRoleWithRole
          const roleName = mrTyped.role?.name
          if (roleName && !roleFallbackMap.has(norm(roleName))) {
            roleFallbackMap.set(norm(roleName), parseInt(mr.model_id, 10))
          }
        }
      }

      // 5. Bulk insert workflow_task rows (skipDuplicates handles idempotency)
      const now = new Date()
      await db.workflow_task.createMany({
        data: eligibleSteps.map((step) => {
          const requiredRole = step.required_role || ''
          const normReqRole = norm(requiredRole)

          // Direct exact match on normalized canonical role.name per A8 invariant
          let assignedUserId: number | null = null
          if (normReqRole && roleUserMap.has(normReqRole)) {
            assignedUserId = roleUserMap.get(normReqRole) ?? null
          }

          // Fallback: batch-resolved DB lookup (exact normalized match)
          if (!assignedUserId && normReqRole) {
            assignedUserId = roleFallbackMap.get(normReqRole) ?? null
          }

          // Final fallback: first user in the list (legacy behavior)
          if (!assignedUserId && assignedUserIds.length > 0) {
            const firstId = assignedUserIds[0]
            const parsed = typeof firstId === 'number' ? firstId : parseInt(String(firstId), 10)
            assignedUserId = isNaN(parsed) ? null : parsed
          }

          return {
            process_instance_id: instanceId,
            phase_code: phaseCode,
            task_type: (step as StepDefinition).task_type ?? 'REVIEW',
            task_label: step.step_label,
            assigned_role: step.required_role,
            assigned_user_id: assignedUserId,
            is_blocking: step.is_mandatory,
            metadata_json: ((step as StepDefinition).metadata_json ?? {}) as Prisma.InputJsonValue,
            status: 'PENDING',
            entry_ts: now,
            updt_ts: now,
          }
        }),
        skipDuplicates: true,
      })

      return Ok({ spawned: eligibleSteps.length + checklistSpawned })
    } catch (e: any) {
      console.error('[TaskWorkflowEngine] spawnPhaseTasks error:', e)
      return Fail(e.message ?? 'Failed to spawn phase tasks')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 2. completeTask
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Marks a workflow_task as COMPLETED and records a TASK_COMPLETED timeline event.
   * Idempotent + race-safe: the PENDING→COMPLETED transition is claimed via a
   * conditional updateMany, and ONLY the winner records the timeline event —
   * one task can therefore never produce more than one TASK_COMPLETED event,
   * regardless of double-clicks, concurrent callers, or retry loops. (Root
   * cause of the 386-event Action History spam: every duplicate task row each
   * produced its own completion event; dedupe at the reader was a symptom fix.)
   */
  async completeTask(payload: CompleteTaskPayload): Promise<Result<void>> {
    try {
      const now = new Date()

      const completedByNum = typeof payload.completedBy === 'number'
        ? (isNaN(payload.completedBy) ? null : payload.completedBy)
        : (payload.completedBy && !isNaN(Number(payload.completedBy)) ? Number(payload.completedBy) : null)
      const updtByStr = typeof payload.completedBy === 'string' && payload.completedBy ? payload.completedBy : undefined

      // 0. Assignment Pin Verification: Ensure actor authorization before claim
      const preTask = await db.workflow_task.findUnique({
        where: { workflow_task_id: payload.taskId },
      })
      if (!preTask) return Ok(undefined)
      if (preTask.status !== 'PENDING') return Ok(undefined)

      const completedByStr = String(payload.completedBy)
      const isDirectAssignee =
        preTask.assigned_user_id !== null &&
        preTask.assigned_user_id !== undefined &&
        String(preTask.assigned_user_id) === completedByStr

      let isAuthorized = isDirectAssignee
      let isOverride = false

      if (!isAuthorized) {
        if (payload.user) {
          if (isPrivileged(payload.user) || hasPermission(payload.user, '*')) {
            isAuthorized = true
            isOverride = true
          } else if (preTask.assigned_role && hasRole(payload.user, preTask.assigned_role)) {
            isAuthorized = true
          }
        } else if (payload.isPrivileged) {
          isAuthorized = true
          isOverride = true
        }
      }

      if (!isAuthorized && preTask.assigned_user_id !== null && preTask.assigned_user_id !== undefined) {
        return Fail(
          `Forbidden: Task '${preTask.task_label}' is assigned to user ${preTask.assigned_user_id} (${preTask.assigned_role || 'No desk'}). Current actor ${payload.completedBy} is not authorized.`
        )
      }

      // 1. ATOMIC CLAIM: transition PENDING → COMPLETED. count = 0 means the
      //    task was already completed (or vanished) — idempotent no-op, and
      //    critically, NO second timeline event is ever written.
      const claimed = await db.workflow_task.updateMany({
        where: { workflow_task_id: payload.taskId, status: 'PENDING' },
        data: {
          status: 'COMPLETED',
          completed_by: completedByNum,
          updt_by: updtByStr,
          completed_at: now,
          justification: payload.justification ?? null,
          metadata_json: payload.metadataJson
            ? ({ ...payload.metadataJson } as Prisma.InputJsonValue)
            : undefined,
          updt_ts: now,
        },
      })
      if (claimed.count === 0) {
        return Ok(undefined)
      }
      const task = await db.workflow_task.findUnique({
        where: { workflow_task_id: payload.taskId },
      })
      if (!task) return Ok(undefined)

      // 2. Write a timeline_event row (with TIMELINE_OVERRIDE if privileged override)
      await timelineService.recordEvent({
        processInstanceId: task.process_instance_id,
        eventType: isOverride ? 'TIMELINE_OVERRIDE' : 'TASK_COMPLETED',
        eventCategory: task.task_type,
        taskId: task.workflow_task_id,
        actorUserId: payload.completedBy,
        actorRole: task.assigned_role ?? undefined,
        message: isOverride
          ? `Privileged override: ${payload.justification || 'Administrative completion'}`
          : payload.justification,
        metadataJson: {
          task_label: task.task_label,
          phase_code: task.phase_code,
          override: isOverride,
          originalAssignee: task.assigned_user_id,
        },
      })

      // Publish to outbox for SSE real-time refresh
      // Resolve entity_id and module_code from process_instance for SSE matching
      const pi = await db.process_instance.findUnique({
        where: { id: task.process_instance_id },
        select: {
          entity_id: true,
          process_definition: { select: { module_code: true } },
        },
      });
      const moduleCode = pi?.process_definition?.module_code || MODULE_CODES.LAND_SCHEDULE;
      await EventBus.publish({
        event_name: 'WORKFLOW_UPDATED',
        module: moduleCode,
        entity_id: pi?.entity_id,
        user_id: String(payload.completedBy),
        data: { action: 'task_completed', task_id: task.workflow_task_id, task_label: task.task_label, phase: task.phase_code }
      }).catch(() => {});

      return Ok(undefined)
    } catch (e: any) {
      console.error('[TaskWorkflowEngine] completeTask error:', e)
      return Fail(e.message ?? 'Failed to complete task')
    }
  }

  /**
   * Completes any pending tasks waiting for a domain event hook.
   * Matches on task_type = 'EVENT' or metadata event_name / action_code / milestone_code.
   */
  async completeEventTask(
    processInstanceId: string,
    eventName: string,
    completedBy: number | string,
    metadata?: Record<string, unknown>
  ): Promise<Result<{ completedCount: number }>> {
    try {
      const matchingTasks = await db.workflow_task.findMany({
        where: {
          process_instance_id: processInstanceId,
          status: 'PENDING',
        },
      })

      let completedCount = 0
      for (const task of matchingTasks) {
        const meta = (task.metadata_json as any) || {}
        const matches =
          task.task_type === 'EVENT' ||
          meta.event_name === eventName ||
          meta.action_code === eventName ||
          meta.milestone_code === eventName

        if (matches) {
          const res = await this.completeTask({
            taskId: task.workflow_task_id,
            completedBy,
            justification: `Domain event hook: ${eventName}`,
            metadataJson: metadata,
          })
          if (res.isSuccess) {
            completedCount++
          }
        }
      }
      return Ok({ completedCount })
    } catch (e: any) {
      console.error('[TaskWorkflowEngine] completeEventTask error:', e)
      return Fail(e.message ?? 'Failed to complete event task')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  /**
   * Decoupled polymorphic checklist task completion across any entity type.
   * Finds the active process instance, locates pending CHECKLIST tasks matching
   * the stage or candidate checklist codes, and marks them complete.
   */
  async completeChecklistTask(params: {
    entityType: string
    entityId: string
    stageCode: string
    completedBy: number | string
  }): Promise<Result<{ completed: boolean; taskId?: string }>> {
    try {
      let canonicalType = params.entityType
      try {
        canonicalType = normalizeCheckableEntityType(params.entityType)
      } catch {}

      const targetEntityTypes = Array.from(new Set([params.entityType, canonicalType]))

      // 1. Query active process_instance
      const instance = await db.process_instance.findFirst({
        where: {
          entity_type: { in: targetEntityTypes },
          entity_id: params.entityId,
          status: 'ACTIVE',
        },
        orderBy: { started_at: 'desc' },
      })

      if (!instance) {
        return Ok({ completed: false })
      }

      // 2. Query step definitions for group [instance.current_phase, params.stageCode] where task_type = 'CHECKLIST'
      const candidateGroups = Array.from(
        new Set([instance.current_phase, params.stageCode].filter(Boolean))
      )

      const stepDefs = await db.process_step_definition.findMany({
        where: {
          process_step_group: {
            OR: [
              { group_code: { in: candidateGroups } },
              { required_for_transition: { in: candidateGroups } },
              { workflow_state_code: { in: candidateGroups } },
            ],
          },
          task_type: 'CHECKLIST',
        },
      })

      // 3. Extract candidate checklist_code values from step definition metadata_json
      const candidateChecklistCodes = new Set<string>()
      for (const def of stepDefs) {
        const meta = (def.metadata_json as any) || {}
        if (meta.checklist_code) candidateChecklistCodes.add(String(meta.checklist_code))
        if (meta.chk_code) candidateChecklistCodes.add(String(meta.chk_code))
        if (meta.code) candidateChecklistCodes.add(String(meta.code))
        if (def.step_key) candidateChecklistCodes.add(String(def.step_key))
      }

      // 4. Query pending workflow_task on instance.id where status = 'PENDING', task_type = 'CHECKLIST'
      const pendingTasks = await db.workflow_task.findMany({
        where: {
          process_instance_id: instance.id,
          status: 'PENDING',
          task_type: 'CHECKLIST',
        },
      })

      if (pendingTasks.length === 0) {
        return Ok({ completed: false })
      }

      const matchedTask =
        pendingTasks.find((task) => {
          if (
            task.phase_code === params.stageCode ||
            task.phase_code === instance.current_phase ||
            candidateGroups.includes(task.phase_code)
          ) {
            return true
          }

          const taskMeta = (task.metadata_json as any) || {}
          const taskChecklistCode = String(
            taskMeta.checklist_code || taskMeta.chk_code || taskMeta.code || ''
          )

          if (taskChecklistCode && candidateChecklistCodes.has(taskChecklistCode)) {
            return true
          }

          if (candidateChecklistCodes.has(task.task_label)) {
            return true
          }

          if (taskMeta.stage_code === params.stageCode || taskMeta.stageCode === params.stageCode) {
            return true
          }

          return false
        }) || pendingTasks[0]

      if (!matchedTask) {
        return Ok({ completed: false })
      }

      // 5. Complete the task
      const completeRes = await this.completeTask({
        taskId: matchedTask.workflow_task_id,
        completedBy: params.completedBy,
        justification: 'Checklist stage satisfied',
        isPrivileged: true,
      })

      if (!completeRes.isSuccess) {
        return Fail(`Failed to complete checklist task: ${completeRes.error}`)
      }

      return Ok({ completed: true, taskId: matchedTask.workflow_task_id })
    } catch (e: any) {
      console.error('[TaskWorkflowEngine] completeChecklistTask error:', e)
      return Fail(e.message ?? 'Failed to complete checklist task')
    }
  }

  // 3. transitionPhase
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Validates no blocking tasks are pending, advances current_phase on the
   * process_instance, records a PHASE_TRANSITION timeline event, then spawns
   * the tasks for the new phase.
   */
  async transitionPhase(
    payload: TransitionPhasePayload,
    resolvedFacts: Record<string, unknown> = {}
  ): Promise<Result<{ newPhase: string; tasksSpawned: number }>> {
    try {
      // 1. Load the instance
      const instance = await db.process_instance.findUnique({
        where: { id: payload.instanceId },
        include: { process_definition: true },
      })
      if (!instance) return Fail('Process instance not found')

      // Retire ALL_TASKS sentinel: guard against treating ALL_TASKS as target phase
      if (payload.targetPhase === 'ALL_TASKS') {
        return Fail('Invalid target phase: ALL_TASKS sentinel cannot be used as a transition destination.')
      }

      // ── CR1 enforcement gate (BR-23, BR-26 clause 2): the FSM transition's
      // required_permission must be held by the actor. Assignment and role
      // proximity NEVER substitute for the permission (assignment ≠ authority).
      // Fail-loud (BR-21): a transition row without a resolvable
      // required_permission blocks the move — it never degrades to allow.
      {
        const machineCode = await resolveWorkflowCodeForInstance(
          instance.entity_type,
          instance.entity_id,
          instance.process_definition.module_code,
        )
        const fromState = await resolveCurrentFsmStateForInstance(
          machineCode,
          instance.current_phase,
        )
        const fsmTransition = fromState
          ? await db.workflow_transitions.findFirst({
              where: {
                workflow_code: machineCode,
                from_state: fromState,
                is_active: true,
                OR: [
                  { to_state: payload.targetPhase },
                  { to_state: await resolveTargetFsmState(machineCode, payload.targetPhase) },
                ],
              },
              select: { transition_name: true, to_state: true, required_role: true, required_permission: true },
            })
          : null
        if (fsmTransition) {
          const required_permission = fsmTransition.required_permission || fsmTransition.required_role
          if (!required_permission) {
            return Fail(
              `Transition '${fsmTransition.transition_name}' (${machineCode}: ${fromState} → ${fsmTransition.to_state}) has no required_permission configured (BR-26 clause 2). Transition blocked.`
            )
          }
          const actorPerms = await resolveActorPermissionNames(payload.actorUserId)
          const hasPerm = actorPerms.has('*') || actorPerms.has(required_permission) || (fsmTransition.required_permission && actorPerms.has(fsmTransition.required_permission)) || (fsmTransition.required_role && actorPerms.has(`tier.${fsmTransition.required_role}`))
          if (!hasPerm) {
            return Fail(
              `Forbidden: transition '${fsmTransition.transition_name}' requires permission '${required_permission}'. Assignment does not grant authority (assignment ≠ authority).`
            )
          }
        }
        // No matching FSM row: the route/guard layer remains responsible for
        // validating the move (phase groups may route by chain rather than FSM).
      }

      // 2. Enforce the blocking gate
      // For intra-phase forwarding: allow when current user's own tasks are done
      // For macro-phase forwarding: require ALL blocking tasks to be done
      const isIntraPhase = payload.targetPhase === 'forward' || payload.targetPhase === 'INTRA_PHASE' || payload.targetPhase === 'forward_for_signature' || payload.targetPhase === 'intra_phase_forward';
      
      if (isIntraPhase) {
        // Intra-phase: only check tasks assigned to the current user
        const actorUserIdNum = typeof payload.actorUserId === 'number'
          ? (isNaN(payload.actorUserId) ? null : payload.actorUserId)
          : (payload.actorUserId && !isNaN(Number(payload.actorUserId)) ? Number(payload.actorUserId) : null)

        const userBlockingCount = await db.workflow_task.count({
          where: {
            process_instance_id: payload.instanceId,
            is_blocking: true,
            status: 'PENDING',
            phase_code: instance.current_phase,
            assigned_user_id: actorUserIdNum,
          },
        })
        if (userBlockingCount > 0) {
          return Fail(
            `Cannot forward: you still have ${userBlockingCount} pending task(s) to complete.`
          )
        }
      } else {
        // Macro-phase: all blocking tasks must be done
        const blockingCount = await db.workflow_task.count({
          where: {
            process_instance_id: payload.instanceId,
            is_blocking: true,
            status: 'PENDING',
            phase_code: instance.current_phase,
          },
        })

        if (blockingCount > 0) {
          const blockingTasks = await db.workflow_task.findMany({
            where: {
              process_instance_id: payload.instanceId,
              is_blocking: true,
              status: 'PENDING',
              phase_code: instance.current_phase,
            },
          })

          // Dynamic section resolution: check if tasks are SECTION-backed
          let entityData: any = null
          if (
            instance.entity_type === 'acq_land_schedule' ||
            instance.entity_type === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
          ) {
            try {
              entityData = await db.acq_proposal.findUnique({
                where: { proposal_id: instance.entity_id },
                include: { plot_schedule: true },
              })
            } catch {}
          }

          const blockedItems: string[] = []
          const completedItems: string[] = []
          let genuineBlockingCount = 0

          for (const task of blockingTasks) {
            const meta = (task.metadata_json as any) || {}
            const sectionKey =
              meta.section_key ||
              (task.task_type === 'SECTION' ? task.task_label : null) ||
              (meta.action_code === 'PLOT_ADDED' ? 'PLOT_SCHEDULE' :
               meta.action_code === 'COST_CALC_SUBMITTED' ? 'CALCULATION_SHEET' :
               meta.action_code === 'ADJACENT_MINES_SELECTED' ? 'ADJACENT_MINES' : null)

            if (sectionKey && entityData) {
              const isComp = SectionRegistry.isComplete(entityData, sectionKey)
              const summary = SectionRegistry.summary(entityData, sectionKey)
              if (isComp) {
                completedItems.push(`${sectionKey} ${summary}`)
              } else {
                genuineBlockingCount++
                blockedItems.push(`${sectionKey} not submitted`)
              }
            } else {
              genuineBlockingCount++
              blockedItems.push(task.task_label || task.task_type)
            }
          }

          if (genuineBlockingCount > 0) {
            const blockedStr = blockedItems.length > 0 ? `Blocked: ${blockedItems.join('; ')}` : `${genuineBlockingCount} blocking task(s) are still PENDING`
            const compStr = completedItems.length > 0 ? `; ${completedItems.join('; ')}` : ''
            return Fail(
              `Cannot advance to "${payload.targetPhase}": ${blockedStr}${compStr}.`
            )
          }
        }
      }

      const edxCheck = await edxOutcomeGuard.checkPhaseEdxRequirement(
        instance.entity_type,
        instance.entity_id,
        instance.current_phase,
        payload.targetPhase
      )
      if (!edxCheck.isSuccess) {
        return Fail(`Cannot advance: ${edxCheck.error}`)
      }

      const checklistCheck = await checklistFullySatisfiedGuard.checkPhaseChecklistRequirement(
        instance.entity_type,
        instance.entity_id,
        instance.current_phase,
        payload.targetPhase
      )
      if (!checklistCheck.isSuccess) {
        return Fail(`Cannot advance: ${checklistCheck.error}`)
      }

      const fromPhase = instance.current_phase

      // ── Resolve Macro Status for Single-Writer Invariant ──
      const isLandSchedule =
        instance.entity_type === 'acq_land_schedule' ||
        instance.entity_type === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE

      let machineCode = 'LAND_SCHEDULE_CBA'
      let canonicalFsmState = payload.targetPhase
      let overallStatusUpdate: string | null = null
      let isRunComplete = false

      if (isLandSchedule && instance.entity_id) {
        try {
          machineCode = await resolveWorkflowCodeForInstance(
            instance.entity_type,
            instance.entity_id,
            instance.process_definition?.module_code ?? MODULE_CODES.LAND_SCHEDULE
          )
        } catch {}

        canonicalFsmState = await resolveTargetFsmState(machineCode, payload.targetPhase)
        if (canonicalFsmState.startsWith('__unresolved__')) {
          const direct = await db.workflow_states.findFirst({
            where: { state_code: payload.targetPhase, is_active: true },
            select: { state_code: true },
          })
          if (direct) {
            canonicalFsmState = direct.state_code
          }
        }

        if (!canonicalFsmState.startsWith('__unresolved__')) {
          if (canonicalFsmState === 'Published') {
            overallStatusUpdate = 'APPROVED'
            isRunComplete = true
          } else if (canonicalFsmState === 'Rejected') {
            overallStatusUpdate = 'REJECTED'
            isRunComplete = true
          } else if (canonicalFsmState === 'Cancelled') {
            overallStatusUpdate = 'CANCELLED'
            isRunComplete = true
          } else if (isDraftingState(canonicalFsmState)) {
            overallStatusUpdate = 'Drafting'
          } else {
            overallStatusUpdate = canonicalFsmState
          }
        }
      }

      // 3. Single-Writer Execution: Advance micro hop (current_phase) and macro hop (overall_status)
      await db.process_instance.update({
        where: { id: payload.instanceId },
        data: {
          current_phase: payload.targetPhase,
          ...(isRunComplete ? { status: 'COMPLETED', completed_at: new Date() } : {}),
          updt_ts: new Date(),
        },
      })

      if (isLandSchedule && instance.entity_id && overallStatusUpdate) {
        await db.acq_proposal.update({
          where: { proposal_id: instance.entity_id },
          data: {
            overall_status: overallStatusUpdate,
            updt_ts: nowEpoch(),
          },
        }).catch((err) => {
          console.warn('[TaskWorkflowEngine] proposal overall_status sync warning:', err?.message)
        })
      }

      // ── Automated M2 -> M3 Claim Availability Trigger (GAP-M3-01 / GAP-M3-02) ──
      if (
        isLandSchedule &&
        instance.entity_id &&
        (canonicalFsmState === 'Published' || payload.targetPhase === 'Published' || overallStatusUpdate === 'APPROVED')
      ) {
        try {
          // 1. Activate plots in plot_schedule (excluding Annexure B per BR-9 Golden Invariant)
          await db.plot_schedule.updateMany({
            where: {
              proposal_id: instance.entity_id,
              del_ts: null,
              NOT: { annexure_state: 'B' },
            },
            data: {
              acq_status: 'PUBLISHED',
              updt_ts: nowEpoch(),
            },
          })

          // 2. Automate M2 -> M3 claim availability: Populate and Lock Share Register
          const { populateShareRegisterUseCase, lockShareRegisterUseCase } = await import(
            '@/infrastructure/di/modules/land.di'
          )
          const popRes = await populateShareRegisterUseCase.execute({
            proposal_id: instance.entity_id,
            actor: String(payload.actorUserId ?? 'system'),
          })
          if (popRes.isSuccess) {
            await lockShareRegisterUseCase.execute({
              proposal_id: instance.entity_id,
              actor: String(payload.actorUserId ?? 'system'),
            })
          }

          // 3. Emit Domain Event for downstream claim listeners
          await EventBus.publish({
            event_name: 'PROPOSAL_PUBLISHED_FOR_CLAIMS',
            module: 'claims',
            entity_id: instance.entity_id,
            data: {
              proposal_id: instance.entity_id,
              workflow_code: machineCode,
              published_at: new Date().toISOString(),
            },
          })
        } catch (m3Err: any) {
          console.warn('[TaskWorkflowEngine] Automated M2->M3 plot claim availability trigger warning:', m3Err?.message)
        }
      }

      // Capture and persist checklist compliance snapshot (K19)
      let checklistSnapshot: {
        stage_code: string
        target_stage: string
        applicable_mandatory_items: number
        satisfied_mandatory_items: number
        missing_items: string[]
        evaluated_at: string
      } = {
        stage_code: fromPhase,
        target_stage: payload.targetPhase,
        applicable_mandatory_items: 0,
        satisfied_mandatory_items: 0,
        missing_items: [],
        evaluated_at: new Date().toISOString(),
      }

      try {
        const statusService = await checklistFullySatisfiedGuard.getStatusService()
        if (statusService) {
          let moduleCode = instance.entity_type
          let checkableType = instance.entity_type
          try {
            moduleCode = normalizeModuleCode(instance.entity_type)
          } catch {}
          try {
            checkableType = normalizeCheckableEntityType(instance.entity_type)
          } catch {}

          const statusRes = await statusService.execute({
            moduleCode: instance.process_definition?.module_code || moduleCode,
            checkableType,
            checkableId: instance.entity_id,
          })

          if (statusRes.isSuccess && statusRes.value) {
            const statusVal = statusRes.value
            const currentStageCode = statusVal.currentStage?.code || fromPhase
            const relevantItems = (statusVal.items || []).filter(
              (i: any) =>
                (i.stageCode === currentStageCode || i.stageCode === fromPhase) && i.isMandatory
            )
            const satisfiedItems = relevantItems.filter((i: any) => i.isSatisfied)
            const missingItems = relevantItems
              .filter((i: any) => !i.isSatisfied)
              .map((i: any) => i.label || i.chkCode || i.ruleId)

            checklistSnapshot = {
              stage_code: fromPhase,
              target_stage: payload.targetPhase,
              applicable_mandatory_items: relevantItems.length,
              satisfied_mandatory_items: satisfiedItems.length,
              missing_items: missingItems,
              evaluated_at: new Date().toISOString(),
            }
          }
        }
      } catch (snapErr: any) {
        console.warn('[TaskWorkflowEngine] Checklist snapshot evaluation warning:', snapErr?.message)
      }

      // Persist or update workflow_routing_action with checklist_snapshot
      try {
        const existingAction = await db.workflow_routing_action.findFirst({
          where: {
            process_instance_id: payload.instanceId,
            from_state: fromPhase,
            to_state: payload.targetPhase,
          },
          orderBy: { created_at: 'desc' },
        })

        if (existingAction) {
          const existingSnapshot =
            typeof existingAction.route_snapshot === 'object' && existingAction.route_snapshot !== null
              ? (existingAction.route_snapshot as Record<string, unknown>)
              : {}

          await db.workflow_routing_action.update({
            where: { routing_action_id: existingAction.routing_action_id },
            data: {
              route_snapshot: {
                ...existingSnapshot,
                checklist_snapshot: checklistSnapshot,
              },
            },
          })
        } else {
          const actorUserIdBigInt = BigInt(
            typeof payload.actorUserId === 'number'
              ? payload.actorUserId
              : (parseInt(String(payload.actorUserId), 10) || 0)
          )

          await db.workflow_routing_action.create({
            data: {
              process_instance_id: payload.instanceId,
              entity_type: instance.entity_type,
              entity_id: instance.entity_id,
              action_type: 'PHASE_TRANSITION',
              from_group: fromPhase,
              from_state: fromPhase,
              to_group: payload.targetPhase,
              to_state: payload.targetPhase,
              mode: 'AUTO',
              justification: payload.justification || `Transition from ${fromPhase} to ${payload.targetPhase}`,
              actioned_by: actorUserIdBigInt,
              actioned_role: payload.actorRole || 'system',
              actioned_ts: BigInt(Date.now()),
              route_snapshot: {
                checklist_snapshot: checklistSnapshot,
              },
              status: 'EXECUTED',
            },
          })
        }
      } catch (wraErr: any) {
        console.warn('[TaskWorkflowEngine] workflow_routing_action snapshot update warning:', wraErr?.message)
      }

      // Dispatch custom audit activity (K19)
      try {
        await Audit.logCustomAction({
          activity: 'CHECKLIST_PHASE_TRANSITION_SNAPSHOT',
          userId: String(payload.actorUserId),
          metadata: {
            instanceId: payload.instanceId,
            entityType: instance.entity_type,
            entityId: instance.entity_id,
            fromPhase,
            toPhase: payload.targetPhase,
            checklist_snapshot: checklistSnapshot,
          },
        })
      } catch (auditErr: any) {
        console.warn('[TaskWorkflowEngine] Audit snapshot logging warning:', auditErr?.message)
      }

      // Invalidate downstream generated documents and checklist proofs on backward return transitions (D9, K16)
      try {
        const machineCode = await resolveWorkflowCodeForInstance(
          instance.entity_type,
          instance.entity_id,
          instance.process_definition?.module_code,
        )
        const { workflowReturnInvalidationService } = await import('./services/WorkflowReturnInvalidationService')
        await workflowReturnInvalidationService.handlePhaseTransition({
          processInstanceId: payload.instanceId,
          entityType: instance.entity_type,
          entityId: instance.entity_id,
          fromPhase,
          toPhase: payload.targetPhase,
          workflowCode: machineCode,
          actorUserId: payload.actorUserId,
        })
      } catch (invalidationErr: any) {
        console.warn('[TaskWorkflowEngine] Backward invalidation service warning:', invalidationErr?.message)
      }

      // 4. Record the phase-transition timeline event
      await timelineService.recordEvent({
        processInstanceId: payload.instanceId,
        eventType: 'PHASE_TRANSITION',
        eventCategory: 'WORKFLOW',
        actorUserId: payload.actorUserId,
        actorRole: payload.actorRole,
        fromPhase,
        toPhase: payload.targetPhase,
        targetUserId: payload.assignedUserIds?.[0],
        message: payload.justification,
        metadataJson: { from_phase: fromPhase, to_phase: payload.targetPhase },
      })

      // Publish to outbox for SSE real-time refresh
      const moduleCode = instance.process_definition?.module_code || MODULE_CODES.LAND_SCHEDULE
      await EventBus.publish({
        event_name: 'WORKFLOW_UPDATED',
        module: moduleCode,
        entity_id: instance.entity_id,
        user_id: String(payload.actorUserId),
        data: {
          action: 'phase_transitioned',
          from_phase: fromPhase,
          to_phase: payload.targetPhase,
          instance_id: payload.instanceId,
        },
      }).catch(() => {})

      // 5. Spawn the next phase's mandatory tasks
      const processCode = (instance.process_definition as ProcessDefinition | undefined)?.process_code ?? ''
      const spawnResult = await this.spawnPhaseTasks(
        processCode,
        payload.instanceId,
        payload.targetPhase,
        payload.assignedUserIds ?? [],
        resolvedFacts
      )

      if (!spawnResult.isSuccess) {
        return Fail(`Failed to spawn tasks for new phase: ${spawnResult.error}`)
      }

      return Ok({ newPhase: payload.targetPhase, tasksSpawned: spawnResult.value!.spawned })
    } catch (e: any) {
      console.error('[TaskWorkflowEngine] transitionPhase error:', e)
      return Fail(e.message ?? 'Failed to transition phase')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 4. spawnAdHocTask (parallel / delegation — no phase change)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Creates a single ad-hoc task without changing the current phase.
   * Used for: parallel verification, ad-hoc delegation, return-to-user flows.
   */
  async spawnAdHocTask(payload: AdHocTaskPayload): Promise<Result<{ taskId: string }>> {
    try {
      const now = new Date()
      const assignedUserIdNum = typeof payload.assignedUserId === 'number'
        ? (isNaN(payload.assignedUserId) ? null : payload.assignedUserId)
        : (payload.assignedUserId && !isNaN(Number(payload.assignedUserId)) ? Number(payload.assignedUserId) : null)
      const entryByStr = typeof payload.actorUserId === 'string' && payload.actorUserId ? payload.actorUserId : 'system'

      const task = await db.workflow_task.create({
        data: {
          process_instance_id: payload.processInstanceId,
          phase_code: payload.phaseCode,
          task_type: payload.taskType,
          task_label: payload.taskLabel,
          assigned_user_id: assignedUserIdNum,
          assigned_role: payload.assignedRole ?? null,
          is_blocking: payload.isBlocking ?? true,
          metadata_json: (payload.metadataJson ?? {}) as Prisma.InputJsonValue,
          status: 'PENDING',
          due_at: payload.dueAt ?? null,
          entry_ts: now,
          updt_ts: now,
          entry_by: entryByStr,
        },
      })

      await timelineService.recordEvent({
        processInstanceId: payload.processInstanceId,
        eventType: 'TASK_ASSIGNED',
        eventCategory: 'WORKFLOW',
        actorUserId: payload.actorUserId,
        actorRole: payload.actorRole,
        taskId: task.workflow_task_id,
        targetUserId: payload.assignedUserId,
        message: `Task assigned: ${payload.taskLabel}`,
        metadataJson: { task_type: payload.taskType, phase_code: payload.phaseCode },
      })

      // Publish to outbox for SSE real-time refresh
      const pi = await db.process_instance.findUnique({
        where: { id: payload.processInstanceId },
        select: {
          entity_id: true,
          process_definition: { select: { module_code: true } },
        },
      })
      const moduleCode = pi?.process_definition?.module_code || MODULE_CODES.LAND_SCHEDULE
      await EventBus.publish({
        event_name: 'WORKFLOW_UPDATED',
        module: moduleCode,
        entity_id: pi?.entity_id,
        user_id: String(payload.actorUserId ?? 'system'),
        data: {
          action: 'task_assigned',
          task_id: task.workflow_task_id,
          task_label: task.task_label,
          phase: task.phase_code,
          assigned_user_id: task.assigned_user_id,
          instance_id: payload.processInstanceId,
        },
      }).catch(() => {})

      return Ok({ taskId: task.workflow_task_id })
    } catch (e: any) {
      console.error('[TaskWorkflowEngine] spawnAdHocTask error:', e)
      return Fail(e.message ?? 'Failed to spawn ad-hoc task')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 5. getPendingTasksForUser
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Reads all PENDING tasks assigned to a specific user for a given process instance.
   * Powers the Action Center "To-Do List" UI.
   */
  async getPendingTasksForUser(
    processInstanceId: string,
    userId: number
  ): Promise<Result<any[]>> {
    try {
      const tasks = await db.workflow_task.findMany({
        where: {
          process_instance_id: processInstanceId,
          assigned_user_id: userId,
          status: 'PENDING',
        },
        orderBy: [{ is_blocking: 'desc' }, { entry_ts: 'asc' }],
      })
      return Ok(tasks)
    } catch (e: any) {
      console.error('[TaskWorkflowEngine] getPendingTasksForUser error:', e)
      return Fail(e.message ?? 'Failed to fetch pending tasks')
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 6. canTransition (UI gate — non-mutating)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Returns whether the Forward button should be enabled.
   * Checks for any remaining blocking PENDING tasks on the instance.
   */
  async canTransition(instanceId: string): Promise<Result<{ allowed: boolean; blockingCount: number }>> {
    try {
      // Look up current phase so we only count blocking tasks in the active phase
      const instance = await db.process_instance.findUnique({
        where: { id: instanceId },
        select: { current_phase: true, entity_type: true, entity_id: true }
      })
      if (!instance) return Ok({ allowed: false, blockingCount: 0 })

      if (instance.current_phase && instance.entity_type && instance.entity_id) {
        const edxCheck = await edxOutcomeGuard.checkPhaseEdxRequirement(
          instance.entity_type,
          instance.entity_id,
          instance.current_phase
        )
        if (!edxCheck.isSuccess || !edxCheck.value) {
          return Ok({ allowed: false, blockingCount: 0 })
        }
      }

      // Guard: if the instance has no current_phase yet, count ALL pending blocking
      // tasks (legacy behavior) instead of silently allowing a transition.
      const blockingCount = await db.workflow_task.count({
        where: {
          process_instance_id: instanceId,
          is_blocking: true,
          status: 'PENDING',
          ...(instance.current_phase ? { phase_code: instance.current_phase } : {}),
        },
      })
      return Ok({ allowed: blockingCount === 0, blockingCount })
    } catch (e: any) {
      return Fail(e.message ?? 'Failed to check transition gate')
    }
  }
}

export const taskWorkflowEngine = new TaskWorkflowEngine()
