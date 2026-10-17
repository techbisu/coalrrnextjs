import 'server-only'
import { db } from '@/lib/db'
import { resolveCurrentState } from './resolveCurrentState'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export interface WorkflowHeaderSummary {
  currentState: {
    stateCode: string
    label: string
    phaseCategory: string
    color: string
  }
  holder: {
    desks: string[]
    users: Array<{ id: number; name: string; role?: string }>
    vacantCount: number
    since: string
    sinceTs: number
  }
  reviewOut: {
    isOpen: boolean
    reviewerName?: string
    reviewerRole?: string
    requestedAt?: string
    requestedAtTs?: number
    comment?: string
    recommendation?: string
    routingActionId?: string
  } | null
  sla: {
    isOverdue: boolean
    overdueDays?: number
    overdueHours?: number
    dueAt?: string | null
  }
}

export class WorkflowHeaderService {
  async getHeaderSummary(entityType: string, entityId: string): Promise<WorkflowHeaderSummary> {
    // 1. Resolve Canonical State
    let stateCode = 'Drafting'
    try {
      stateCode = await resolveCurrentState(entityId)
    } catch {
      // Fallback if not mapped
      stateCode = 'Drafting'
    }

    // 2. State metadata from database
    const stateRow = await db.workflow_states.findFirst({
      where: { state_code: stateCode },
      select: { state_code: true, label: true, phase_category: true },
    })

    const phaseCategory = stateRow?.phase_category?.toLowerCase() || 'drafting'
    const stateLabel = stateRow?.label || stateCode

    let stateColor = 'bg-muted text-foreground border-border'
    if (phaseCategory.includes('draft') || phaseCategory.includes('init')) {
      stateColor = 'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
    } else if (phaseCategory.includes('vett') || phaseCategory.includes('review') || phaseCategory.includes('verif')) {
      stateColor = 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700'
    } else if (phaseCategory.includes('appr') || phaseCategory.includes('sanct')) {
      stateColor = 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-700'
    } else if (phaseCategory.includes('limit') || phaseCategory.includes('breach') || phaseCategory.includes('escalat')) {
      stateColor = 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-900/40 dark:text-rose-300 dark:border-rose-700'
    } else if (phaseCategory.includes('publish') || phaseCategory.includes('complet')) {
      stateColor = 'bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-900/40 dark:text-teal-300 dark:border-teal-700'
    }

    // 3. Active Process Instance
    const instance = await db.process_instance.findFirst({
      where: {
        entity_type: entityType,
        entity_id: entityId,
        status: 'ACTIVE',
      },
      orderBy: { started_at: 'desc' },
      select: {
        id: true,
        current_phase: true,
        started_at: true,
      },
    })

    if (!instance) {
      return {
        currentState: {
          stateCode,
          label: stateLabel,
          phaseCategory,
          color: stateColor,
        },
        holder: {
          desks: ['Drafting Desk'],
          users: [],
          vacantCount: 0,
          since: new Date().toISOString(),
          sinceTs: Date.now(),
        },
        reviewOut: null,
        sla: { isOverdue: false },
      }
    }

    // 4. Pending Tasks in Current Phase
    const pendingTasks = await db.workflow_task.findMany({
      where: {
        process_instance_id: instance.id,
        phase_code: instance.current_phase,
        status: 'PENDING',
      },
      select: {
        workflow_task_id: true,
        task_type: true,
        assigned_role: true,
        assigned_user_id: true,
        due_at: true,
        entry_ts: true,
        task_label: true,
      },
    })

    // If no active tasks exist, check step definition roles for this group
    let desks: string[] = []
    const roleSet = new Set<string>()
    for (const t of pendingTasks) {
      if (t.assigned_role) roleSet.add(t.assigned_role)
    }

    if (roleSet.size === 0) {
      const defs = await db.process_step_definition.findMany({
        where: {
          process_step_group: {
            group_code: instance.current_phase,
            process_code: 'LAND_SCHEDULE',
          },
        },
        select: { required_role: true },
      })
      for (const d of defs) {
        if (d.required_role) roleSet.add(d.required_role)
      }
    }

    desks = Array.from(roleSet)

    // Load users holding tasks
    const userIds = [...new Set(pendingTasks.map((t) => t.assigned_user_id).filter(Boolean).map(Number))]
    const users = userIds.length > 0
      ? await db.user.findMany({
          where: { user_id: { in: userIds } },
          select: { user_id: true, name: true },
        })
      : []

    // Calculate vacant count
    let vacantCount = 0
    if (desks.length > 0) {
      for (const desk of desks) {
        const assignedToDesk = pendingTasks.filter((t) => t.assigned_role === desk && t.assigned_user_id != null)
        if (assignedToDesk.length === 0) {
          vacantCount++
        }
      }
    } else if (users.length === 0) {
      vacantCount = 1
    }

    // Since timestamp
    const earliestTaskTs = pendingTasks.length > 0
      ? Math.min(...pendingTasks.map((t) => new Date(t.entry_ts).getTime()))
      : null
    const sinceTs = earliestTaskTs ?? new Date(instance.started_at).getTime()
    const since = new Date(sinceTs).toISOString()

    // 5. Review-Out Badge
    // Check if there is an active review action that has not been responded to
    const latestReviewRequest = await (db as any).workflow_routing_action.findFirst({
      where: {
        process_instance_id: instance.id,
        action_type: 'REVIEW_REQUEST',
        status: 'EXECUTED',
      },
      orderBy: { created_at: 'desc' },
    })

    let reviewOut: WorkflowHeaderSummary['reviewOut'] = null
    if (latestReviewRequest) {
      // Check if subsequent REVIEW_RESPONSE occurred
      const responseAction = await (db as any).workflow_routing_action.findFirst({
        where: {
          process_instance_id: instance.id,
          action_type: 'REVIEW_RESPONSE',
          created_at: { gt: latestReviewRequest.created_at },
        },
      })

      if (!responseAction) {
        // Active review request!
        let reviewerName = 'Designated Reviewer'
        let reviewerRole = latestReviewRequest.actioned_role
        const snapshot = latestReviewRequest.route_snapshot as any
        if (snapshot?.reviewerUserId) {
          const revUser = await db.user.findUnique({
            where: { user_id: Number(snapshot.reviewerUserId) },
            select: { name: true },
          })
          if (revUser) reviewerName = revUser.name
        } else if (snapshot?.desks?.[0]?.assignees?.[0]?.name) {
          reviewerName = snapshot.desks[0].assignees[0].name
        }

        reviewOut = {
          isOpen: true,
          reviewerName,
          reviewerRole,
          requestedAt: latestReviewRequest.created_at.toISOString(),
          requestedAtTs: new Date(latestReviewRequest.created_at).getTime(),
          comment: latestReviewRequest.justification,
          recommendation: latestReviewRequest.recommendation || undefined,
          routingActionId: latestReviewRequest.routing_action_id,
        }
      }
    }

    // 6. SLA Check
    const now = Date.now()
    let isOverdue = false
    let overdueDays: number | undefined
    let overdueHours: number | undefined
    let earliestDueAt: string | null = null

    for (const t of pendingTasks) {
      if (t.due_at) {
        const dueTs = new Date(t.due_at).getTime()
        if (dueTs < now) {
          isOverdue = true
          const diffMs = now - dueTs
          const hours = Math.floor(diffMs / (1000 * 60 * 60))
          const days = Math.floor(diffMs / (1000 * 60 * 60 * 24))
          if (overdueHours === undefined || hours > overdueHours) {
            overdueHours = hours
            overdueDays = days
            earliestDueAt = new Date(t.due_at).toISOString()
          }
        }
      }
    }

    return {
      currentState: {
        stateCode,
        label: stateLabel,
        phaseCategory,
        color: stateColor,
      },
      holder: {
        desks: desks.length > 0 ? desks : ['Unit Office'],
        users: users.map((u) => ({ id: u.user_id, name: u.name })),
        vacantCount,
        since,
        sinceTs,
      },
      reviewOut,
      sla: {
        isOverdue,
        overdueDays,
        overdueHours,
        dueAt: earliestDueAt,
      },
    }
  }
}

export const workflowHeaderService = new WorkflowHeaderService()
