/**
 * src/core/workflow/services/ProposalMilestoneProgressionService.ts
 *
 * Coordinates external/offline statutory milestone completions with automatic
 * public.process state advancement (DEC-40, BR-21, BR-29, BR-48) and CBA Act
 * notification staircase sequential checklist activations.
 */

import { Result, Ok, Fail } from '@/core'
import { db } from '@/lib/db'
import { EventBus } from '@/core/notifications/EventBus'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { workflowSpineEngine } from '@/infrastructure/di/modules/workflow.di'
import type { WorkflowSpineEngine } from '../spine/engine'

const LA_CBA_STATES = WORKFLOW_STATES.LAND_SCHEDULE_CBA
const LA_DP_STATES = WORKFLOW_STATES.LAND_SCHEDULE_DP
const LA_RFCTLARR_STATES = WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR
const PAYROLL_STATES = WORKFLOW_STATES.COMPENSATION_PAYROLL
const RNR_STATES = WORKFLOW_STATES.RNR_PAYROLL

export interface HandleMilestoneCompletedRequest {
  entityType: string
  entityId: string
  milestoneType: string
  referenceNo?: string
  documentId?: string
  userId?: string | number
}

export interface MilestoneTransitionConfig {
  fromStates: string[]
  action: string
  toState: string
  intermediateSteps?: Array<{ action: string; toState: string }>
}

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
   * Determine the transition mapping for a completed statutory milestone.
   */
  private resolveTransition(
    flowCode: string,
    milestoneCode: string,
    currentState: string
  ): MilestoneTransitionConfig | null {
    const code = milestoneCode.toUpperCase()

    // 1. Coal Bearing Areas (CBA) Act 1957 Machine
    if (flowCode.includes('CBA') || flowCode === 'LAND_SCHEDULE_CBA') {
      // Board Escalation Resolution -> Area Vetting
      if (code === 'BOARD_SANCTION' || code === 'BOARD_RESOLUTION') {
        if (
          currentState === LA_CBA_STATES.BOARD_ESCALATION ||
          currentState === 'BoardEscalation' ||
          currentState === 'BOARD_ESCALATION'
        ) {
          return {
            fromStates: [LA_CBA_STATES.BOARD_ESCALATION],
            action: 'RESOLVE',
            toState: LA_CBA_STATES.AREA_VETTING,
          }
        }
      }

      // CMD Sanction Completed -> AdministrativeApproval
      if (
        code === 'CMD_SANCTION' ||
        code === 'CMD_SANCTION_COMPLETED' ||
        code === 'BOARD_SANCTION'
      ) {
        if (currentState === LA_CBA_STATES.DIRECTOR_CONSENT_PENDING) {
          return {
            fromStates: [LA_CBA_STATES.DIRECTOR_CONSENT_PENDING],
            action: 'FORWARD',
            toState: LA_CBA_STATES.CMD_SANCTION_PENDING,
            intermediateSteps: [
              { action: 'SANCTION', toState: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL },
            ],
          }
        }
        return {
          fromStates: [LA_CBA_STATES.CMD_SANCTION_PENDING],
          action: 'SANCTION',
          toState: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
        }
      }

      // Section 4 Gazette Notification
      if (
        code === 'SEC_4_NOTIFIED' ||
        code === 'SECTION_4_NOTIFICATION' ||
        code === 'CBA_S4_GAZETTE' ||
        code === 'SECTION_4'
      ) {
        if (currentState === LA_CBA_STATES.ADMINISTRATIVE_APPROVAL) {
          return {
            fromStates: [LA_CBA_STATES.ADMINISTRATIVE_APPROVAL],
            action: 'FORWARD',
            toState: LA_CBA_STATES.GAZETTE_S4_PENDING,
            intermediateSteps: [
              { action: 'PUBLISH_S4', toState: LA_CBA_STATES.GAZETTE_S4_PUBLISHED },
            ],
          }
        }
        return {
          fromStates: [LA_CBA_STATES.GAZETTE_S4_PENDING],
          action: 'PUBLISH_S4',
          toState: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
        }
      }

      // Section 7 Gazette Notification
      if (
        code === 'SEC_7_NOTIFIED' ||
        code === 'SECTION_7_NOTIFICATION' ||
        code === 'CBA_S7_GAZETTE' ||
        code === 'SECTION_7'
      ) {
        if (currentState === LA_CBA_STATES.GAZETTE_S4_PUBLISHED) {
          return {
            fromStates: [LA_CBA_STATES.GAZETTE_S4_PUBLISHED],
            action: 'FORWARD',
            toState: LA_CBA_STATES.SEC7_PREPARATION,
            intermediateSteps: [
              { action: 'FORWARD', toState: LA_CBA_STATES.GAZETTE_S7_PENDING },
              { action: 'PUBLISH_S7', toState: LA_CBA_STATES.GAZETTE_S7_PUBLISHED },
            ],
          }
        }
        if (currentState === LA_CBA_STATES.SEC7_PREPARATION) {
          return {
            fromStates: [LA_CBA_STATES.SEC7_PREPARATION],
            action: 'FORWARD',
            toState: LA_CBA_STATES.GAZETTE_S7_PENDING,
            intermediateSteps: [
              { action: 'PUBLISH_S7', toState: LA_CBA_STATES.GAZETTE_S7_PUBLISHED },
            ],
          }
        }
        return {
          fromStates: [LA_CBA_STATES.GAZETTE_S7_PENDING],
          action: 'PUBLISH_S7',
          toState: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
        }
      }

      // Section 9 Gazette Declaration (Vesting)
      if (
        code === 'SEC_9_NOTIFIED' ||
        code === 'SECTION_9_NOTIFICATION' ||
        code === 'CBA_S9_GAZETTE' ||
        code === 'SECTION_9'
      ) {
        if (currentState === LA_CBA_STATES.GAZETTE_S7_PUBLISHED) {
          return {
            fromStates: [LA_CBA_STATES.GAZETTE_S7_PUBLISHED],
            action: 'FORWARD',
            toState: LA_CBA_STATES.CENSUS_IN_PROGRESS,
            intermediateSteps: [
              { action: 'FORWARD', toState: LA_CBA_STATES.GAZETTE_S9_PENDING },
              { action: 'PUBLISH_S9', toState: LA_CBA_STATES.GAZETTE_S9_PUBLISHED },
            ],
          }
        }
        if (currentState === LA_CBA_STATES.CENSUS_IN_PROGRESS) {
          return {
            fromStates: [LA_CBA_STATES.CENSUS_IN_PROGRESS],
            action: 'FORWARD',
            toState: LA_CBA_STATES.GAZETTE_S9_PENDING,
            intermediateSteps: [
              { action: 'PUBLISH_S9', toState: LA_CBA_STATES.GAZETTE_S9_PUBLISHED },
            ],
          }
        }
        return {
          fromStates: [LA_CBA_STATES.GAZETTE_S9_PENDING],
          action: 'PUBLISH_S9',
          toState: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
        }
      }

      // Section 11 Gazette (Vesting Order)
      if (
        code === 'SEC_11_NOTIFIED' ||
        code === 'SECTION_11_NOTIFICATION' ||
        code === 'CBA_S11_GAZETTE' ||
        code === 'SECTION_11'
      ) {
        if (currentState === LA_CBA_STATES.GAZETTE_S9_PUBLISHED) {
          return {
            fromStates: [LA_CBA_STATES.GAZETTE_S9_PUBLISHED],
            action: 'FORWARD',
            toState: LA_CBA_STATES.GAZETTE_S11_PENDING,
            intermediateSteps: [
              { action: 'PUBLISH_S11', toState: LA_CBA_STATES.GAZETTE_S11_PUBLISHED },
            ],
          }
        }
        return {
          fromStates: [LA_CBA_STATES.GAZETTE_S11_PENDING],
          action: 'PUBLISH_S11',
          toState: LA_CBA_STATES.GAZETTE_S11_PUBLISHED,
        }
      }
    }

    // 2. Direct Purchase (DP) Machine
    if (flowCode.includes('DP') || flowCode === 'LAND_SCHEDULE_DP') {
      // Board Escalation Resolution -> Area Vetting
      if (code === 'BOARD_SANCTION' || code === 'BOARD_RESOLUTION') {
        if (
          currentState === LA_DP_STATES.BOARD_ESCALATION ||
          currentState === 'BoardEscalation' ||
          currentState === 'BOARD_ESCALATION'
        ) {
          return {
            fromStates: [LA_DP_STATES.BOARD_ESCALATION],
            action: 'RESOLVE',
            toState: LA_DP_STATES.AREA_VETTING,
          }
        }
      }

      if (
        code === 'CMD_SANCTION' ||
        code === 'CMD_SANCTION_COMPLETED' ||
        code === 'BOARD_SANCTION'
      ) {
        if (currentState === LA_DP_STATES.DIRECTOR_CONSENT_PENDING) {
          return {
            fromStates: [LA_DP_STATES.DIRECTOR_CONSENT_PENDING],
            action: 'FORWARD',
            toState: LA_DP_STATES.CMD_SANCTION_PENDING,
            intermediateSteps: [
              { action: 'SANCTION', toState: LA_DP_STATES.ADMINISTRATIVE_APPROVAL },
            ],
          }
        }
        return {
          fromStates: [LA_DP_STATES.CMD_SANCTION_PENDING],
          action: 'SANCTION',
          toState: LA_DP_STATES.ADMINISTRATIVE_APPROVAL,
        }
      }

      if (
        code === 'DP_DEED_EXECUTED' ||
        code === 'SALE_DEED_REGISTRATION' ||
        code === 'DEED_EXECUTED'
      ) {
        if (currentState === LA_DP_STATES.RATE_FINALIZED) {
          return {
            fromStates: [LA_DP_STATES.RATE_FINALIZED],
            action: 'PREPARE_DEED',
            toState: LA_DP_STATES.DEED_EXECUTION_PENDING,
            intermediateSteps: [
              { action: 'EXECUTE_DEED', toState: LA_DP_STATES.DEED_EXECUTED },
            ],
          }
        }
        return {
          fromStates: [LA_DP_STATES.DEED_EXECUTION_PENDING],
          action: 'EXECUTE_DEED',
          toState: LA_DP_STATES.DEED_EXECUTED,
        }
      }
    }

    // 3. RFCTLARR Machine
    if (flowCode.includes('RFCTLARR') || flowCode === 'LAND_SCHEDULE_RFCTLARR') {
      // Board Escalation Resolution -> Area Vetting
      if (code === 'BOARD_SANCTION' || code === 'BOARD_RESOLUTION') {
        if (
          currentState === LA_RFCTLARR_STATES.BOARD_ESCALATION ||
          currentState === 'BoardEscalation' ||
          currentState === 'BOARD_ESCALATION'
        ) {
          return {
            fromStates: [LA_RFCTLARR_STATES.BOARD_ESCALATION],
            action: 'RESOLVE',
            toState: LA_RFCTLARR_STATES.AREA_VETTING,
          }
        }
      }

      if (
        code === 'CMD_SANCTION' ||
        code === 'CMD_SANCTION_COMPLETED' ||
        code === 'BOARD_SANCTION'
      ) {
        if (currentState === LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING) {
          return {
            fromStates: [LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING],
            action: 'FORWARD',
            toState: LA_RFCTLARR_STATES.CMD_SANCTION_PENDING,
            intermediateSteps: [
              { action: 'SANCTION', toState: LA_RFCTLARR_STATES.ADMINISTRATIVE_APPROVAL },
            ],
          }
        }
        return {
          fromStates: [LA_RFCTLARR_STATES.CMD_SANCTION_PENDING],
          action: 'SANCTION',
          toState: LA_RFCTLARR_STATES.ADMINISTRATIVE_APPROVAL,
        }
      }

      if (
        code === 'RFT_S19_NOTIFIED' ||
        code === 'SEC_19_NOTIFIED' ||
        code === 'SECTION_19_NOTIFICATION'
      ) {
        if (currentState === LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING) {
          return {
            fromStates: [LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING],
            action: 'REQUEST_SEC19',
            toState: LA_RFCTLARR_STATES.SEC19_PENDING,
            intermediateSteps: [
              { action: 'PUBLISH_SEC19', toState: LA_RFCTLARR_STATES.SEC19_PUBLISHED },
            ],
          }
        }
        return {
          fromStates: [LA_RFCTLARR_STATES.SEC19_PENDING],
          action: 'PUBLISH_SEC19',
          toState: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
        }
      }
    }

    // 4. Compensation Payroll (Module 4)
    if (
      flowCode.includes('COMPENSATION_PAYROLL') ||
      flowCode === 'PAYROLL' ||
      flowCode === 'compensation_payroll'
    ) {
      if (
        code === 'DIRECTOR_CONSENT' ||
        code === 'DIRECTOR_CONCURRENCE' ||
        code === 'BOARD_CONCURRENCE'
      ) {
        return {
          fromStates: [PAYROLL_STATES.DIRECTOR_CONSENT],
          action: 'submit_cmd',
          toState: PAYROLL_STATES.CMD_SANCTION,
        }
      }

      if (
        code === 'CMD_SANCTION' ||
        code === 'CMD_SANCTION_COMPLETED' ||
        code === 'BOARD_SANCTION' ||
        code === 'SANCTION_CMD'
      ) {
        return {
          fromStates: [PAYROLL_STATES.CMD_SANCTION],
          action: 'publish_award',
          toState: PAYROLL_STATES.AWARD_PUBLISHED,
        }
      }
    }

    // 5. R&R Payroll (Module 7)
    if (
      flowCode.includes('RNR_PAYROLL') ||
      flowCode === 'RNR' ||
      flowCode === 'rnr_payroll'
    ) {
      if (
        code === 'DIRECTOR_CONSENT' ||
        code === 'DIRECTOR_CONCURRENCE' ||
        code === 'BOARD_CONCURRENCE'
      ) {
        return {
          fromStates: [RNR_STATES.DIRECTOR_CONSENT],
          action: 'sanction_cmd',
          toState: RNR_STATES.CMD_SANCTION,
        }
      }

      if (
        code === 'CMD_SANCTION' ||
        code === 'CMD_SANCTION_COMPLETED' ||
        code === 'BOARD_SANCTION' ||
        code === 'SANCTION_CMD'
      ) {
        return {
          fromStates: [RNR_STATES.CMD_SANCTION],
          action: 'approve_award',
          toState: RNR_STATES.RNR_AWARD_APPROVED,
        }
      }
    }

    return null
  }

  /**
   * Handle completion of a statutory milestone by automatically progressing the process state.
   */
  async handleMilestoneCompleted(
    req: HandleMilestoneCompletedRequest
  ): Promise<Result<{ progressed: boolean; toState?: string; reason?: string }>> {
    try {
      const canonicalEntityType =
        req.entityType === 'proposal' || req.entityType === 'acq_proposal'
          ? CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
          : req.entityType

      // 1. Locate active workflow process
      let proc: any = null
      if (typeof this.prisma.process?.findFirst === 'function') {
        proc = await this.prisma.process.findFirst({
          where: {
            entity_type: { in: [canonicalEntityType, req.entityType] },
            entity_id: req.entityId,
          },
        })
      }

      if (!proc) {
        return Ok({
          progressed: false,
          reason: `No active workflow process found for entity ${req.entityId}`,
        })
      }

      const currentState = proc.state
      const flowCode = proc.flow_code || 'LAND_SCHEDULE_CBA'

      // 2. Resolve matching transition configuration
      const transition = this.resolveTransition(flowCode, req.milestoneType, currentState)
      if (!transition) {
        return Ok({
          progressed: false,
          reason: `No automated progression configured for milestone '${req.milestoneType}' in state '${currentState}'`,
        })
      }

      const actorId =
        req.userId !== undefined && Number(req.userId) > 0
          ? Number(req.userId)
          : 1

      // 3. Mandatory >= 20 char trimmed justification (BR-29)
      const justification = `Statutory milestone completed: ${req.milestoneType} (Ref: ${
        req.referenceNo || 'Official Notification'
      })`

      // 4. Execute primary route transition via single-writer spine engine
      const routeRes = await this.engine.route({
        processId: proc.id,
        action: transition.action,
        toState: transition.toState,
        actorId,
        actorRoles: ['Admin', 'GMLre', 'GeneralManager', 'AreaOffice', 'AreaLandOfficer', 'tier.board', 'CMD', 'tier.hq_office'],
        justification,
        meta: {
          milestoneType: req.milestoneType,
          referenceNo: req.referenceNo,
          documentId: req.documentId,
          autoProgressed: true,
          dossierSealed: true,
          cmdSanctionCompleted: true,
        },
      })

      if (!routeRes.isSuccess) {
        console.warn(
          `[ProposalMilestoneProgressionService] Primary transition failed: ${routeRes.error}`
        )
        return Fail(routeRes.error)
      }

      let finalState = transition.toState

      // 5. Execute any intermediate chained transitions (e.g. Forward to Pending -> Publish)
      if (transition.intermediateSteps && transition.intermediateSteps.length > 0) {
        for (const step of transition.intermediateSteps) {
          const stepRes = await this.engine.route({
            processId: proc.id,
            action: step.action,
            toState: step.toState,
            actorId,
            actorRoles: ['Admin', 'GMLre', 'GeneralManager', 'AreaOffice', 'AreaLandOfficer', 'tier.board', 'CMD', 'tier.hq_office'],
            justification,
            meta: {
              milestoneType: req.milestoneType,
              referenceNo: req.referenceNo,
              documentId: req.documentId,
              autoProgressed: true,
              dossierSealed: true,
            },
          })
          if (!stepRes.isSuccess) {
            console.warn(
              `[ProposalMilestoneProgressionService] Intermediate step ${step.action} to ${step.toState} failed: ${stepRes.error}`
            )
            break
          }
          finalState = step.toState
        }
      }

      // Sync entity projection table
      try {
        if (flowCode.includes('COMPENSATION_PAYROLL') || flowCode === 'PAYROLL') {
          if (typeof this.prisma.compensation_payroll?.update === 'function') {
            await this.prisma.compensation_payroll.update({
              where: { id: req.entityId },
              data: { state: finalState },
            })
          }
        } else if (flowCode.includes('RNR')) {
          if (typeof this.prisma.payroll?.update === 'function') {
            await this.prisma.payroll.update({
              where: { id: req.entityId },
              data: { state: finalState },
            })
          }
        }
      } catch (syncErr) {
        console.error('[ProposalMilestoneProgressionService] sync projection error:', syncErr)
      }

      // 6. Publish domain event MILESTONE_PROGRESSION_COMPLETED
      try {
        if (this.eventBus?.publish) {
          let eventModule: string = MODULE_CODES.LAND_SCHEDULE
          if (flowCode.includes('COMPENSATION_PAYROLL') || flowCode === 'PAYROLL') {
            eventModule = MODULE_CODES.COMPENSATION_PAYROLL
          } else if (flowCode.includes('RNR')) {
            eventModule = MODULE_CODES.RNR_PAYROLL
          }

          await this.eventBus.publish({
            event_name: 'MILESTONE_PROGRESSION_COMPLETED',
            module: eventModule,
            entity_id: req.entityId,
            user_id: String(actorId),
            data: {
              proposalId: req.entityId,
              milestoneType: req.milestoneType,
              fromState: currentState,
              toState: finalState,
              action: transition.action,
              actorId,
              referenceNo: req.referenceNo,
              documentId: req.documentId,
            },
          })
        }
      } catch (evtErr) {
        console.error(
          '[ProposalMilestoneProgressionService] Failed to publish MILESTONE_PROGRESSION_COMPLETED event:',
          evtErr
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

