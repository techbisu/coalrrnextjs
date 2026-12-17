/**
 * src/core/workflow/services/ProposalMilestoneProgressionService.ts
 *
 * Data-driven coordinator for statutory milestone completions and automatic
 * public.process state advancement (DEC-40, BR-21, BR-29, BR-48).
 * Reads transition edges and notification flags directly from FLOWS[proc.flow_code].
 */

import { Result, Ok, Fail } from '@/core'
import { db } from '@/lib/db'
import { EventBus } from '@/core/notifications/EventBus'
import { getRequestContext, runWithRequestContext } from '@/core/context/RequestContext'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES, normalizeModuleCode } from '@/core/config/module-codes.config'
import { workflowSpineEngine } from '@/infrastructure/di/modules/workflow.di'
import { FLOWS } from '@/core/workflow/spine/registry'
import type { WorkflowSpineEngine } from '../spine/engine'
import type { FlowDefinition, TransitionEdge } from '../spine/types'
import { freezeAcquisitionBaselineUseCase } from '@/modules/land-acquisition/application/use-cases/FreezeAcquisitionBaselineUseCase'
import { openClaimsWindowUseCase } from '@/modules/land-acquisition/application/use-cases/OpenClaimsWindowUseCase'

export interface HandleMilestoneCompletedRequest {
  entityType: string
  entityId: string
  milestoneType: string
  proj_cd?: string
  acq_mode_id?: string
  gazette_ref?: string
  referenceNo?: string
  documentId?: string
  userId?: string | number
  tx?: any
}

const MILESTONE_ALIAS_CANONICAL: Record<string, string> = {
  SECTION4NOTIFICATION: 'SECTION4NOTIFICATION',
  SECTION4NOTIFIED: 'SECTION4NOTIFICATION',
  SEC4NOTIFIED: 'SECTION4NOTIFICATION',
  SECTION7NOTIFICATION: 'SECTION7NOTIFICATION',
  SECTION7NOTIFIED: 'SECTION7NOTIFICATION',
  SEC7NOTIFIED: 'SECTION7NOTIFICATION',
  SECTION9NOTIFICATION: 'SECTION9NOTIFICATION',
  SECTION9NOTIFIED: 'SECTION9NOTIFICATION',
  SEC9NOTIFIED: 'SECTION9NOTIFICATION',
  SECTION11NOTIFICATION: 'SECTION11NOTIFICATION',
  SECTION11NOTIFIED: 'SECTION11NOTIFICATION',
  SEC11NOTIFIED: 'SECTION11NOTIFICATION',
  RFTS19NOTIFIED: 'RFTS19NOTIFIED',
  SEC19NOTIFIED: 'RFTS19NOTIFIED',
  SECTION19NOTIFICATION: 'RFTS19NOTIFIED',
  DPDEEDEXECUTED: 'DPDEEDEXECUTED',
  DEEDEXECUTED: 'DPDEEDEXECUTED',
  BOARDSANCTION: 'BOARDSANCTION',
  BOARDRESOLUTION: 'BOARDSANCTION',
  RNRCMDSANCTION: 'CMDSANCTION',
  RNRDIRECTORCONSENT: 'DIRECTORCONSENT',
}

function normalizeMilestoneMatchKey(raw: string): string {
  const compact = raw.trim().toUpperCase().replace(/_/g, '')
  return MILESTONE_ALIAS_CANONICAL[compact] ?? compact
}

const FREEZE_TRIGGER_BY_CANONICAL: Record<
  string,
  'S9_NOTIFIED' | 'S19_NOTIFIED' | 'DEED_EXECUTED'
> = {
  SECTION9NOTIFICATION: 'S9_NOTIFIED',
  RFTS19NOTIFIED: 'S19_NOTIFIED',
  DPDEEDEXECUTED: 'DEED_EXECUTED',
}

const VESTING_TRIGGER_KEYS = new Set<string>([
  'SECTION11NOTIFICATION',
  'RFTS19NOTIFIED',
  'DPDEEDEXECUTED',
])

export class ProposalMilestoneProgressionService {
  private engine: WorkflowSpineEngine
  private prisma: any
  private eventBus: any

  constructor(options?: {
    engine?: WorkflowSpineEngine
    prisma?: any
    eventBus?: any
  }) {
    this.engine = options?.engine ?? workflowSpineEngine
    this.prisma = options?.prisma ?? db
    this.eventBus = options?.eventBus ?? EventBus
  }

  /**
   * Resolve the outgoing auto-progressable transition edge from the flow registry
   * where edge.from matches the current process state and edge.requiredMilestone matches milestoneType
   * (including canonical <-> legacy milestone equivalence while preserving M4/M7 generic edges).
   */
  private resolveTransition(
    flow: FlowDefinition,
    milestoneCode: string,
    currentState: string
  ): TransitionEdge | null {
    const canonicalCode = normalizeMilestoneMatchKey(milestoneCode)
    const upperFrom = currentState.trim().toUpperCase().replace(/_/g, '')
    return (
      flow.transitions.find(
        (edge) =>
          edge.from.trim().toUpperCase().replace(/_/g, '') === upperFrom &&
          edge.requiredMilestone != null &&
          normalizeMilestoneMatchKey(edge.requiredMilestone) === canonicalCode &&
          edge.autoProgressable === true
      ) ?? null
    )
  }

  /**
   * Handle completion of a statutory milestone by automatically progressing the process state.
   */
  async handleMilestoneCompleted(
    req: HandleMilestoneCompletedRequest
  ): Promise<Result<{ progressed: boolean; toState?: string; reason?: string }>> {
    try {
      const client = req.tx ?? this.prisma
      const canonicalEntityType =
        req.entityType === 'proposal' || req.entityType === 'acq_proposal'
          ? CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
          : req.entityType

      // 1. Locate active workflow process
      let proc: any = null
      if (typeof client?.process?.findFirst === 'function') {
        proc = await client.process.findFirst({
          where: {
            entity_type: { in: [canonicalEntityType, req.entityType] },
            entity_id: req.entityId,
          },
          orderBy: { created_at: 'desc' },
        })
      }

      if (!proc) {
        return Ok({
          progressed: false,
          reason: `No active workflow process found for entity ${req.entityId}`,
        })
      }

      // 2. Fail-closed if flow_code is missing on the process record (D8)
      if (!proc.flow_code || typeof proc.flow_code !== 'string') {
        return Fail('FLOW_CODE_MISSING')
      }

      const flow = FLOWS[proc.flow_code]
      if (!flow) {
        return Fail(`FLOW_NOT_FOUND: No flow registered for flow_code '${proc.flow_code}'`)
      }

      const currentState = proc.state

      // 3. Resolve matching transition edge from FLOWS[proc.flow_code] (D7)
      const edge = this.resolveTransition(flow, req.milestoneType, currentState)
      if (!edge) {
        return Ok({
          progressed: false,
          reason: `No automated progression configured for milestone '${req.milestoneType}' in state '${currentState}'`,
        })
      }

      if (req.userId === undefined || req.userId === null || isNaN(Number(req.userId))) {
        return Fail('ACTOR_REQUIRED: Valid numeric user ID is mandatory to advance milestone progression')
      }
      const actorId = Number(req.userId)

      // 4. Mandatory >= 20 char trimmed justification (BR-29)
      const justification = `Statutory milestone completed: ${req.milestoneType} (Ref: ${
        req.referenceNo || 'Official Notification'
      })`

      // 5. Execute route transition via single-writer spine engine without fabricating superuser roles (A10)
      const routePayload = {
        processId: proc.id,
        action: edge.action,
        toState: edge.to,
        actorId,
        actorRoles: [],
        actorPermissions: [],
        justification,
        meta: {
          milestoneType: req.milestoneType,
          referenceNo: req.referenceNo,
          documentId: req.documentId,
          autoProgressed: true,
        },
      }
      const invokeEngineRoute = () =>
        req.tx !== undefined
          ? this.engine.route(routePayload, req.tx)
          : this.engine.route(routePayload)

      const activeContext = getRequestContext()
      const routeRes =
        activeContext?.accessMode === 'user'
          ? await runWithRequestContext(
              { ...activeContext, accessMode: 'worker' },
              invokeEngineRoute
            )
          : await invokeEngineRoute()

      if (!routeRes.isSuccess) {
        console.warn(
          `[ProposalMilestoneProgressionService] Transition failed: ${routeRes.error}`
        )
        return Fail(routeRes.error)
      }

      const finalState = edge.to

      // 6. Sync entity projection table for payroll modules (M4 / M7)
      try {
        if (proc.flow_code.includes('COMPENSATION_PAYROLL') || proc.flow_code === 'PAYROLL') {
          if (typeof client?.compensation_payroll?.update === 'function') {
            await client.compensation_payroll.update({
              where: { id: req.entityId },
              data: { state: finalState },
            })
          }
        } else if (proc.flow_code === MODULE_CODES.RNR_PAYROLL) {
          if (typeof client?.payroll?.update === 'function') {
            await client.payroll.update({
              where: { id: req.entityId },
              data: { state: finalState },
            })
          }
        }
      } catch (syncErr) {
        console.error('[ProposalMilestoneProgressionService] sync projection error:', syncErr)
      }

      // 7. Publish domain events (data-driven isAcquisitionNotified check — D15)
      try {
        if (this.eventBus?.publish) {
          const eventModule = normalizeModuleCode(canonicalEntityType) ?? flow.moduleCode
          const publishEvent = (evt: any) =>
            req.tx !== undefined
              ? this.eventBus.publish(evt, req.tx)
              : this.eventBus.publish(evt)

          await publishEvent({
            event_name: 'MILESTONE_PROGRESSION_COMPLETED',
            module: eventModule,
            entity_id: req.entityId,
            user_id: String(actorId),
            data: {
              proposalId: req.entityId,
              milestoneType: req.milestoneType,
              fromState: currentState,
              toState: finalState,
              action: edge.action,
              actorId,
              referenceNo: req.referenceNo,
              documentId: req.documentId,
            },
          })

          if (flow.states[edge.to]?.isAcquisitionNotified === true) {
            await publishEvent({
              event_name: 'ACQUISITION_NOTIFIED',
              module: eventModule,
              entity_id: req.entityId,
              user_id: String(actorId),
              data: {
                proposal_id: req.entityId,
                proj_cd: req.proj_cd,
                acq_mode_id: req.acq_mode_id,
                gazette_ref: req.gazette_ref,
                trigger_event: req.milestoneType,
                actor: String(actorId),
              },
            })
          }
        }
      } catch (evtErr) {
        console.error(
          '[ProposalMilestoneProgressionService] Failed to publish domain event:',
          evtErr
        )
      }

      // 8. Fire milestone-driven side-effects (decoupled from terminal state)
      //    Freeze fires at declaration milestone; claims window fires at vesting milestone.
      try {
        const canonicalKey = normalizeMilestoneMatchKey(req.milestoneType)
        const freezeTriggerEvent = FREEZE_TRIGGER_BY_CANONICAL[canonicalKey]

        // Declaration milestones → satellite baseline freeze (chk_sf_event codes: S9_NOTIFIED / S19_NOTIFIED / DEED_EXECUTED)
        if (freezeTriggerEvent) {
          await freezeAcquisitionBaselineUseCase.execute({
            proposalId: req.entityId,
            actorUserId: actorId,
            triggerEvent: freezeTriggerEvent,
            tx: req.tx,
            skipTransaction: true,
          })
        }

        // Vesting milestones → open claims window
        if (VESTING_TRIGGER_KEYS.has(canonicalKey)) {
          await openClaimsWindowUseCase.execute({
            proposalId: req.entityId,
            actorUserId: actorId,
            gazetteRef: req.gazette_ref,
            notificationRefNo: req.referenceNo,
            notificationDate: undefined,
            notificationDocumentId: req.documentId,
            notificationAuthority: undefined,
            force: false,
            tx: req.tx,
            skipTransaction: true,
          })
        }
      } catch (sideEffectErr) {
        // Side-effects must not block milestone progression
        console.error(
          '[ProposalMilestoneProgressionService] Side-effect error:',
          sideEffectErr
        )
      }

      return Ok({
        progressed: true,
        toState: finalState,
      })
    } catch (e: any) {
      console.error('[ProposalMilestoneProgressionService] error:', e)
      return Fail(e.message)
    }
  }
}

export const proposalMilestoneProgressionService =
  new ProposalMilestoneProgressionService()
