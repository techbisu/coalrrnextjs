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
import { EventBus } from '@/core/notifications/EventBus'
import { Result, Ok, Fail } from '@/core'
import { timelineService } from './services/TimelineService'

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
  assignedUserId: number
  assignedRole?: string
  isBlocking?: boolean
  metadataJson?: Record<string, unknown>
  dueAt?: Date
  actorUserId?: number
  actorRole?: string
}

// ─── Payload for transitioning to the next macro-phase ───────────────────────
export interface TransitionPhasePayload {
  instanceId: string
  targetPhase: string
  /** User IDs to bulk-assign spawned tasks (optional: engine resolves role-based if absent) */
  assignedUserIds?: number[]
  actorUserId: number
  actorRole: string
  justification?: string
}

// ─── Payload for completing a task ───────────────────────────────────────────
export interface CompleteTaskPayload {
  taskId: string
  completedBy: number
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
    assignedUserIds: number[],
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
        const uniqueUserIds = [...new Set(assignedUserIds.filter(id => id > 0))]
        if (uniqueUserIds.length > 0) {
          // Roles are in model_has_role → role tables, not on the user model
          const modelRoles = await db.model_has_role.findMany({
            where: { model_id: { in: uniqueUserIds.map(String) }, model_type: 'user' },
            include: { role: true },
          })
          // Build role → userId mapping (first user per role wins)
          for (const mr of modelRoles) {
            const roleName = (mr as any).role?.name
            const userId = parseInt(mr.model_id, 10)
            if (roleName && !roleUserMap.has(roleName)) {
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

      // 4. Bulk insert workflow_task rows
      const now = new Date()
      await db.workflow_task.createMany({
        data: await Promise.all(eligibleSteps.map(async (step, idx) => {
          const requiredRole = (step.required_role || '').toLowerCase()
          // Normalize role strings: lowercase + strip spaces/hyphens/underscores
          const norm = (s: string) => s.toLowerCase().replace(/[-_\s]/g, '')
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
          // Fallback: look up DB for any user with the required_role from model_has_role
          if (!assignedUserId && step.required_role) {
            const lookup = await db.model_has_role.findFirst({
              where: { model_type: 'user', role: { name: { equals: step.required_role, mode: 'insensitive' } } },
              include: { role: true },
            });
            if (lookup) assignedUserId = parseInt(lookup.model_id, 10);
          }
          // Final fallback: first user in the list (legacy behavior)
          if (!assignedUserId && assignedUserIds.length > 0) {
            assignedUserId = assignedUserIds[0]
          }

          return {
            process_instance_id: instanceId,
            phase_code: phaseCode,
            task_type: (step as any).task_type ?? 'REVIEW',
            task_label: step.step_label,
            assigned_role: step.required_role,
            assigned_user_id: assignedUserId,
            is_blocking: step.is_mandatory,
            metadata_json: (step as any).metadata_json ?? {},
            status: 'PENDING',
            entry_ts: now,
            updt_ts: now,
          }
        })),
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

      // 1. Update the task
      const task = await db.workflow_task.update({
        where: { id: payload.taskId },
        data: {
          status: 'COMPLETED',
          completed_by: payload.completedBy,
          completed_at: now,
          justification: payload.justification ?? null,
          metadata_json: payload.metadataJson
            ? { ...(payload.metadataJson) }
            : undefined,
          updt_ts: now,
        },
      })

      // 2. Write a timeline_event row
      await timelineService.recordEvent({
        processInstanceId: task.process_instance_id,
        eventType: 'TASK_COMPLETED',
        eventCategory: task.task_type as any,
        taskId: task.id,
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
        data: { action: 'task_completed', task_id: task.id, task_label: task.task_label, phase: task.phase_code }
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
        const userBlockingCount = await db.workflow_task.count({
          where: {
            process_instance_id: payload.instanceId,
            is_blocking: true,
            status: 'PENDING',
            phase_code: instance.current_phase,
            assigned_user_id: payload.actorUserId,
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
      const processCode = (instance.process_definition as any)?.process_code ?? ''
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
      const task = await db.workflow_task.create({
        data: {
          process_instance_id: payload.processInstanceId,
          phase_code: payload.phaseCode,
          task_type: payload.taskType,
          task_label: payload.taskLabel,
          assigned_user_id: payload.assignedUserId,
          assigned_role: payload.assignedRole ?? null,
          is_blocking: payload.isBlocking ?? true,
          metadata_json: payload.metadataJson ?? {},
          status: 'PENDING',
          due_at: payload.dueAt ?? null,
          entry_ts: now,
          updt_ts: now,
        },
      })

      await timelineService.recordEvent({
        processInstanceId: payload.processInstanceId,
        eventType: 'TASK_ASSIGNED',
        eventCategory: 'WORKFLOW',
        actorUserId: payload.actorUserId,
        actorRole: payload.actorRole,
        taskId: task.id,
        targetUserId: payload.assignedUserId,
        message: `Task assigned: ${payload.taskLabel}`,
        metadataJson: { task_type: payload.taskType, phase_code: payload.phaseCode },
      })

      return Ok({ taskId: task.id })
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
      const blockingCount = await db.workflow_task.count({
        where: {
          process_instance_id: instanceId,
          is_blocking: true,
          status: 'PENDING',
        },
      })
      return Ok({ allowed: blockingCount === 0, blockingCount })
    } catch (e: any) {
      return Fail(e.message ?? 'Failed to check transition gate')
    }
  }
}

export const taskWorkflowEngine = new TaskWorkflowEngine()
