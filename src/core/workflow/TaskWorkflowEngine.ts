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
import { Result, Ok, Fail } from '@/core'
import { timelineService } from './services/TimelineService'
import { edxOutcomeGuard } from './guards/EdxOutcomeGuard'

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
      // 1. Find the phase group template
      const group = await db.process_step_group.findFirst({
        where: {
          process_code: processCode,
          group_code: phaseCode,
          is_active: true,
        },
        include: {
          process_step_definition: {
            orderBy: { step_order: 'asc' },
          },
        },
      })

      if (!group) {
        // No template defined — not an error, just nothing to spawn
        return Ok({ spawned: 0 })
      }

      // 2. Filter by show_if rules against live facts
      const eligibleSteps = group.process_step_definition.filter((step) => {
        if (!step.show_if) return true
        const rule = step.show_if as Record<string, unknown>
        return Object.entries(rule).every(([key, val]) => resolvedFacts[key] === val)
      })

      if (eligibleSteps.length === 0) {
        return Ok({ spawned: 0 })
      }

      // 3. Resolve per-role user assignments
      // If assignedUserIds provided, look up each user's role and match against step required_role.
      // This ensures the selected user only gets tasks matching their role; others get null (role-based fallback).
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
          // Build role → userId mapping (first user per role wins)
          for (const mr of modelRoles) {
            const mrTyped = mr as ModelHasRoleWithRole
            const roleName = mrTyped.role?.name
            const parsed = parseInt(mr.model_id, 10)
            const userId = isNaN(parsed) ? null : parsed
            if (roleName && !roleUserMap.has(roleName) && userId !== null) {
              roleUserMap.set(roleName, userId)
            }
          }
          // Map RBAC role names to canonical required_role keys used in step definitions
          // DB roles: "Land Clerk", "Surveyor", "Colliery Manager", "Project Agent",
          //           "Area Land Cell Member", "Area General Manager", "Area Officer", "Unit Officer"
          // Step required_role: land_clerk, surveyor, colliery_manager, project_agent,
          //                     area_land_officer, area_gm, area_land_cell_member
          for (const [roleName, userId] of [...roleUserMap.entries()]) {
            const lower = roleName.toLowerCase()
            if ((lower.includes('land clerk') || lower.includes('revenue inspector')) && !roleUserMap.has('land_clerk')) roleUserMap.set('land_clerk', userId)
            if ((lower.includes('surveyor') || lower.includes('unit officer')) && !roleUserMap.has('surveyor')) roleUserMap.set('surveyor', userId)
            if ((lower.includes('colliery manager') || lower.includes('project manager')) && !roleUserMap.has('colliery_manager')) roleUserMap.set('colliery_manager', userId)
            if ((lower.includes('project agent') || lower.includes('colliery agent')) && !roleUserMap.has('project_agent')) roleUserMap.set('project_agent', userId)
            if ((lower.includes('area land officer') || lower.includes('area officer') || lower.includes('aldo')) && !roleUserMap.has('area_land_officer')) roleUserMap.set('area_land_officer', userId)
            if ((lower.includes('area general manager') || lower.includes('area gm') || lower.includes('agm')) && !roleUserMap.has('area_gm')) roleUserMap.set('area_gm', userId)
            if ((lower.includes('area land cell') || lower.includes('cell member')) && !roleUserMap.has('area_land_cell_member')) roleUserMap.set('area_land_cell_member', userId)
          }
        }
      }

      // 4. Batch-resolve role → userId for unmatched roles (prevents N+1 queries)
      const norm = (s: string) => s.toLowerCase().replace(/[-_\s]/g, '')
      const unmatchedRoles = [...new Set(
        eligibleSteps
          .filter(s => {
            if (!s.required_role) return false
            // Check if roleUserMap already has a match (exact normalized equality —
            // substring matching would mis-assign e.g. 'land_officer' to 'area_land_officer')
            const nr = norm(s.required_role)
            for (const [role] of roleUserMap) {
              if (norm(role) === nr) return false
            }
            return true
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
          const requiredRole = (step.required_role || '').toLowerCase()
          // Try to find a user with matching role; fallback to first provided user; then null
          let assignedUserId: number | null = null
          if (roleUserMap.size > 0) {
            // Direct match (normalized)
            for (const [role, userId] of roleUserMap) {
              if (norm(role) === norm(requiredRole)) {
                assignedUserId = userId
                break
              }
            }
            // Fuzzy match if no direct match (normalized includes)
            if (!assignedUserId) {
              for (const [role, userId] of roleUserMap) {
                const nr = norm(role)
                const nrr = norm(requiredRole)
                if (nr.includes(nrr) || nrr.includes(nr)) {
                  assignedUserId = userId
                  break
                }
              }
            }
          }
          // Fallback: batch-resolved DB lookup (normalized keys on both sides)
          if (!assignedUserId && requiredRole) {
            assignedUserId = roleFallbackMap.get(norm(requiredRole)) ?? null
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

      return Ok({ spawned: eligibleSteps.length })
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
   */
  async completeTask(payload: CompleteTaskPayload): Promise<Result<void>> {
    try {
      const now = new Date()

      const completedByNum = typeof payload.completedBy === 'number'
        ? (isNaN(payload.completedBy) ? null : payload.completedBy)
        : (payload.completedBy && !isNaN(Number(payload.completedBy)) ? Number(payload.completedBy) : null)
      const updtByStr = typeof payload.completedBy === 'string' && payload.completedBy ? payload.completedBy : undefined

      // 1. Update the task
      const task = await db.workflow_task.update({
        where: { workflow_task_id: payload.taskId },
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

      // 2. Write a timeline_event row
      await timelineService.recordEvent({
        processInstanceId: task.process_instance_id,
        eventType: 'TASK_COMPLETED',
        eventCategory: task.task_type,
        taskId: task.workflow_task_id,
        actorUserId: payload.completedBy,
        actorRole: task.assigned_role ?? undefined,
        message: payload.justification,
        metadataJson: { task_label: task.task_label, phase_code: task.phase_code },
      })

      // Publish to outbox for SSE real-time refresh
      // Resolve entity_id from process_instance for SSE matching
      const pi = await db.process_instance.findUnique({ where: { id: task.process_instance_id }, select: { entity_id: true } });
      await EventBus.publish({
        event_name: 'WORKFLOW_UPDATED',
        module: 'LAND_SCHEDULE',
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

  // ══════════════════════════════════════════════════════════════════════════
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
          return Fail(
            `Cannot advance to "${payload.targetPhase}": ${blockingCount} blocking task(s) are still PENDING.`
          )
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

      const fromPhase = instance.current_phase

      // 3. Advance the phase
      await db.process_instance.update({
        where: { id: payload.instanceId },
        data: {
          current_phase: payload.targetPhase,
          updt_ts: new Date(),
        },
      })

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
