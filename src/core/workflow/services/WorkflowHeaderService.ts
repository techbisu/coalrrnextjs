import 'server-only'
import { db } from '@/lib/db'
import { resolveCurrentState } from './resolveCurrentState'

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
  processId?: string
  claim?: {
    isClaimed: boolean
    claimedBy: number | null
    claimantName?: string
  }
  previousAction?: {
    id: string
    action: string
    fromState: string
    toState: string
    actorId: number
    actorName?: string
    actorRole?: string
    createdAt: string
    createdAtTs: number
    canRecallOrReforward: boolean
  } | null
}

export class WorkflowHeaderService {
  async getHeaderSummary(entityType: string, entityId: string): Promise<WorkflowHeaderSummary> {
    // 1. Resolve Canonical State
    let stateCode = 'Drafting'
    try {
      stateCode = await resolveCurrentState(entityId, entityType)
    } catch {
      stateCode = 'Drafting'
    }

    // 2. State metadata from FLOWS (DEC-40)
    const { FLOWS } = await import('@/core/workflow/spine/registry')
    const flow = Object.values(FLOWS).find((f) => f.states[stateCode]) || FLOWS.LAND_SCHEDULE_CBA
    const stateDef = flow?.states[stateCode]

    const stateLabel = stateDef?.label || stateCode
    const phaseCategory = (stateDef as any)?.phase_category?.toLowerCase() || 'drafting'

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

    // 3. Active Process
    const proc = await db.process.findFirst({
      where: {
        entity_type: entityType,
        entity_id: entityId,
      },
      select: {
        id: true,
        state: true,
        state_entered_at: true,
        claimed_by: true,
      },
    })

    if (!proc) {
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
        claim: { isClaimed: false, claimedBy: null },
        previousAction: null,
        reviewOut: null,
        sla: { isOverdue: false },
      }
    }

    const assignedRole = stateDef?.assignedRole || 'Surveyor'
    const desks = [assignedRole]

    let claimantName: string | undefined = undefined
    let users: Array<{ id: number; name: string; role?: string }> = []
    if (proc.claimed_by) {
      const u = await db.user.findUnique({
        where: { user_id: proc.claimed_by },
        select: { user_id: true, name: true },
      })
      if (u) {
        claimantName = u.name
        users.push({ id: u.user_id, name: u.name, role: assignedRole })
      }
    }

    const claim = {
      isClaimed: Boolean(proc.claimed_by),
      claimedBy: proc.claimed_by ? Number(proc.claimed_by) : null,
      claimantName,
    }

    const sinceTs = new Date(proc.state_entered_at).getTime()
    const since = new Date(sinceTs).toISOString()

    // 4. Query latest workflow_action to evaluate previous actor & recall eligibility
    const latestAction = await db.workflow_action.findFirst({
      where: { process_id: proc.id },
      orderBy: { created_at: 'desc' },
      include: {
        actor: { select: { user_id: true, name: true } },
      },
    })

    let previousAction: WorkflowHeaderSummary['previousAction'] = null
    if (latestAction) {
      const isUnclaimed = proc.claimed_by === null
      const meta = latestAction.meta ? (typeof latestAction.meta === 'string' ? JSON.parse(latestAction.meta) : latestAction.meta) : null
      const actorRole = meta?.targetRole || meta?.actorRole || 'Officer'
      previousAction = {
        id: latestAction.id,
        action: latestAction.action,
        fromState: latestAction.from_state,
        toState: latestAction.to_state,
        actorId: Number(latestAction.actor_id),
        actorName: latestAction.actor?.name,
        actorRole,
        createdAt: latestAction.created_at.toISOString(),
        createdAtTs: new Date(latestAction.created_at).getTime(),
        canRecallOrReforward: isUnclaimed && proc.state === latestAction.to_state,
      }
    }

    // 5. Review-out status from public.workflow_action
    const latestReview = await db.workflow_action.findFirst({
      where: {
        process_id: proc.id,
        action: 'REQUEST_REVIEW',
      },
      orderBy: { created_at: 'desc' },
      include: {
        actor: { select: { user_id: true, name: true } },
      },
    })

    let reviewOut: WorkflowHeaderSummary['reviewOut'] = null
    if (latestReview) {
      const laterResponse = await db.workflow_action.findFirst({
        where: {
          process_id: proc.id,
          created_at: { gt: latestReview.created_at },
        },
      })

      if (!laterResponse) {
        reviewOut = {
          isOpen: true,
          reviewerName: latestReview.actor?.name || 'Reviewer',
          reviewerRole: assignedRole,
          requestedAt: latestReview.created_at.toISOString(),
          requestedAtTs: new Date(latestReview.created_at).getTime(),
          comment: latestReview.justification,
          recommendation: latestReview.recommendation || undefined,
          routingActionId: latestReview.id,
        }
      }
    }

    return {
      processId: proc.id,
      currentState: {
        stateCode,
        label: stateLabel,
        phaseCategory,
        color: stateColor,
      },
      holder: {
        desks,
        users,
        vacantCount: users.length === 0 ? 1 : 0,
        since,
        sinceTs,
      },
      claim,
      previousAction,
      reviewOut,
      sla: { isOverdue: false },
    }
  }
}

export const workflowHeaderService = new WorkflowHeaderService()
