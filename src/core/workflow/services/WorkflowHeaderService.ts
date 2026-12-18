import 'server-only'
import { db } from '@/lib/db'
import { resolveCurrentState } from './resolveCurrentState'
import type { EffectiveScope } from '@/core/authorization/services/UserScopeService'
import type { FreezeStatusDTO } from '@/core/workflow/repositories/IWorkflowFreezeRepository'

export interface HeaderActorContext {
  roles?: string[]
  permissions?: string[]
  scope?: EffectiveScope | null
}

export interface WorkflowHeaderSummary {
  processId?: string
  flowCode?: string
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
  claim?: {
    isClaimed: boolean
    claimedBy: number | null
    claimantName?: string
    canClaim?: boolean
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
  freezeStatus?: FreezeStatusDTO | null
}

export class WorkflowHeaderService {
  async getHeaderSummary(
    entityType: string,
    entityId: string,
    actor?: HeaderActorContext
  ): Promise<WorkflowHeaderSummary> {
    const { CHECKABLE_ENTITY_TYPES, MODULE_CODES, WORKFLOW_STATES, normalizeCheckableEntityType, normalizeModuleCode } = await import(
      '@/core/config/module-codes.config'
    )
    const canonicalEntityType = normalizeCheckableEntityType(entityType)

    // 1. Query Active Process first (DEC-40) to bind canonical process and eliminate state-name collisions
    let proc = await db.process.findFirst({
      where: {
        entity_type: { in: [entityType, canonicalEntityType, normalizeModuleCode(entityType)] },
        entity_id: entityId,
      },
      select: {
        id: true,
        entity_id: true,
        flow_code: true,
        state: true,
        state_entered_at: true,
        claimed_by: true,
      },
      orderBy: {
        created_at: 'desc',
      },
    })

    // 2. Resolve Canonical State with entity-specific fallback & self-healing
    let stateCode = proc?.state || ''
    let flowCode = proc?.flow_code

    if (!proc && canonicalEntityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION) {
      try {
        const app = await db.application.findFirst({
          where: { OR: [{ application_id: entityId }, { application_code: entityId }] },
          select: { application_id: true, state: true },
        })
        if (app) {
          stateCode = app.state || 'FORM_V_SUBMITTED'
          flowCode = 'EMPLOYMENT_APP'
          if (db.process?.create) {
            proc = await db.process.create({
              data: {
                entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
                entity_id: app.application_id,
                flow_code: 'EMPLOYMENT_APP',
                state: stateCode,
              },
            }).catch(() => null)
          }
        }
      } catch (appErr) {
        console.warn('[WorkflowHeaderService] Error resolving employment application fallback:', appErr)
      }
    }

    if (!proc && canonicalEntityType === CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD) {
      flowCode = MODULE_CODES.POSSESSION
      try {
        const possRec = await (db as any).record?.findFirst?.({
          where: {
            OR: [{ possession_id: entityId }, { proposal_id: entityId }],
          },
          orderBy: { entry_ts: 'desc' },
          select: { status: true },
        })
        stateCode = possRec?.status || WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH
      } catch {
        stateCode = WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH
      }
    }

    if (!stateCode) {
      try {
        stateCode = await resolveCurrentState(entityId, entityType)
      } catch {
        stateCode = 'DRAFTING'
      }
    }

    // 3. Resolve State metadata from FLOWS (DEC-40) using proc.flow_code first
    const { FLOWS, MODULE_PLUGINS } = await import('@/core/workflow/spine/registry')

    if (!flowCode && canonicalEntityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION) {
      flowCode = 'EMPLOYMENT_APP'
    } else if (!flowCode && canonicalEntityType === CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD) {
      flowCode = MODULE_CODES.POSSESSION
    } else if (!flowCode && entityType === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL) {
      try {
        const cp = await db.compensation_payroll.findUnique({
          where: { id: entityId },
          select: { acq_mode_id: true, acq_proposal: { select: { acq_mode_id: true } } },
        })
        const modeId = Number(cp?.acq_mode_id || cp?.acq_proposal?.acq_mode_id || 0)
        flowCode = modeId === 6 ? 'COMPENSATION_PAYROLL_DP' : 'COMPENSATION_PAYROLL'
      } catch {
        flowCode = 'COMPENSATION_PAYROLL'
      }
    }

    let flow = flowCode ? (FLOWS as any)[flowCode] : undefined
    if (!flow) {
      flow = Object.values(FLOWS).find((f) => f.states[stateCode]) || FLOWS.LAND_SCHEDULE_CBA
      flowCode = flow.flowCode
    }

    const plugin = MODULE_PLUGINS.find((p) => p.flowCode === (flow?.flowCode || flowCode))
    const stateDef = flow?.states[stateCode]
    const stateLabel = stateDef?.label || stateCode

    let canClaim: boolean | undefined = undefined
    if (actor) {
      const { canActorClaimProcess } = await import('@/core/workflow/spine/claim-eligibility')
      const eligibility = await canActorClaimProcess({
        flow,
        state: stateCode,
        entityId: proc?.entity_id || entityId,
        actorRoles: actor.roles ?? [],
        actorPermissions: actor.permissions ?? [],
        actorScope: actor.scope,
        plugin,
        tx: db,
      })
      canClaim = eligibility.allowed
    }

    let freezeStatus: FreezeStatusDTO | null = null
    try {
      const { workflowFreezeService } = await import('@/core/workflow/services/WorkflowFreezeService')
      const resolvedEntityId = proc?.entity_id || entityId
      const freezeWindow =
        typeof plugin?.resolveFreezeWindow === 'function'
          ? await plugin.resolveFreezeWindow(resolvedEntityId)
          : null
      freezeStatus = await workflowFreezeService.getFreezeStatus(
        canonicalEntityType,
        resolvedEntityId,
        {
          windowDays: freezeWindow?.windowDays,
          expiresAtTsOverride: freezeWindow?.expiresAtTs,
        }
      )
    } catch (freezeErr) {
      console.warn('[WorkflowHeaderService] Error resolving freeze status:', freezeErr)
      freezeStatus = null
    }

    // Determine canonical phase category
    let phaseCategory = ((stateDef as any)?.phase_category || '').toLowerCase()
    if (!phaseCategory) {
      const codeLower = stateCode.toLowerCase()
      if (codeLower.includes('draft') || codeLower.includes('init')) phaseCategory = 'drafting'
      else if (codeLower.includes('vett') || codeLower.includes('apc') || codeLower.includes('review') || codeLower.includes('verif')) phaseCategory = 'vetting'
      else if (codeLower.includes('sanct') || codeLower.includes('appr') || codeLower.includes('consent')) phaseCategory = 'approved'
      else if (codeLower.includes('payment') || codeLower.includes('disburs') || codeLower.includes('publish') || codeLower.includes('complet')) phaseCategory = 'disbursement'
      else if (codeLower.includes('reject')) phaseCategory = 'rejected'
      else if (codeLower.includes('limit') || codeLower.includes('breach') || codeLower.includes('escalat')) phaseCategory = 'escalation'
      else phaseCategory = 'execution'
    }

    // Badge color mapping
    let stateColor = 'bg-muted text-foreground border-border'
    if (phaseCategory.includes('draft') || phaseCategory.includes('init')) {
      stateColor = 'bg-muted-100 text-muted-800 border-muted-300 dark:bg-muted-800 dark:text-muted-200 dark:border-muted-700'
    } else if (phaseCategory.includes('vett') || phaseCategory.includes('review') || phaseCategory.includes('verif') || phaseCategory.includes('apc')) {
      stateColor = 'bg-warning-100 text-warning-800 border-warning-300 dark:bg-warning-900/40 dark:text-warning-300 dark:border-warning-700'
    } else if (phaseCategory.includes('appr') || phaseCategory.includes('sanct') || phaseCategory.includes('payment') || phaseCategory.includes('disburs') || phaseCategory.includes('complet')) {
      stateColor = 'bg-success-100 text-success-800 border-success-300 dark:bg-success-900/40 dark:text-success-300 dark:border-success-700'
    } else if (phaseCategory.includes('reject') || phaseCategory.includes('limit') || phaseCategory.includes('breach') || phaseCategory.includes('escalat')) {
      stateColor = 'bg-destructive-100 text-destructive-800 border-destructive-300 dark:bg-destructive-900/40 dark:text-destructive-300 dark:border-destructive-700'
    } else if (phaseCategory.includes('publish')) {
      stateColor = 'bg-brand-100 text-brand-800 border-brand-300 dark:bg-brand-900/40 dark:text-brand-300 dark:border-brand-700'
    }

    if (!proc) {
      return {
        processId: undefined,
        flowCode,
        currentState: {
          stateCode,
          label: stateLabel,
          phaseCategory,
          color: stateColor,
        },
        holder: {
          desks: [stateDef?.assignedRole || 'Drafting Desk'],
          users: [],
          vacantCount: 0,
          since: new Date().toISOString(),
          sinceTs: Date.now(),
        },
        claim: {
          isClaimed: false,
          claimedBy: null,
          ...(canClaim !== undefined ? { canClaim } : {}),
        },
        previousAction: null,
        reviewOut: null,
        sla: { isOverdue: false },
        freezeStatus,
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
      ...(canClaim !== undefined ? { canClaim } : {}),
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
      flowCode: proc.flow_code || flowCode,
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
      freezeStatus,
    }
  }
}

export const workflowHeaderService = new WorkflowHeaderService()
