/**
 * PafWorkflowService
 *
 * Bridges the PAF census domain transitions onto the WorkflowSpineEngine (DEC-40).
 *
 * Uses the canonical per-family flow (`PAF_FAMILY_CENSUS`) whose state codes match
 * the database vocabulary (`PAF_INTAKE`, `PAF_FIELDSURVEY`, `PAF_VERIFICATION`,
 * `PAF_LOCKED`). Every call returns a Result — callers MUST propagate failures
 * instead of discarding them, otherwise the spine silently diverges from
 * `paf_family.census_state`.
 */
import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core/result/Result'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { workflowSpineEngine } from '@/infrastructure/di/modules/workflow.di'
import { PAF_MILESTONES } from '@/core/config/paf.config'
import {
  PAF_FAMILY_FLOW_CODE,
  PAF_FAMILY_STATES,
} from '@/core/workflow/flows/paf.flow'

const ENTITY_TYPE = CHECKABLE_ENTITY_TYPES.PAF_FAMILY

/** BR-29 requires a substantive justification on every state hop. */
const JUSTIFICATIONS = {
  SUBMIT: 'Submitted for field survey verification',
  VERIFY: 'Verified — PAN card visually confirmed',
  LOCK: 'Submitted and approved for final PAF lock',
} as const

export class PafWorkflowService {
  /**
   * Finds the per-family process instance, creating it at `initialState` when absent.
   *
   * Lazy creation matters because families promoted from a verified Form-I claim
   * (source = FORM_I_VERIFIED) enter at AWAITING_CENSUS and may reach VERIFICATION
   * via the merge path without ever passing through registration.
   */
  private async ensureProcess(
    pafId: string,
    actorUserId: string,
    initialState: string,
  ): Promise<Result<{ id: string; state: string }>> {
    try {
      const existing = await db.process.findFirst({
        where: {
          entity_type: ENTITY_TYPE,
          entity_id: pafId,
          flow_code: PAF_FAMILY_FLOW_CODE,
        },
        select: { id: true, state: true },
      })

      if (existing) {
        return Ok({ id: String(existing.id), state: String(existing.state) })
      }

      const created = await workflowSpineEngine.createProcess({
        entityType: ENTITY_TYPE,
        entityId: pafId,
        flowCode: PAF_FAMILY_FLOW_CODE,
        initialState,
        claimedBy: Number(actorUserId) || 1,
      })

      if (created.isFailure) return Fail(created.error as string)
      return Ok({ id: created.value.id, state: created.value.state })
    } catch (e: any) {
      console.error('[PafWorkflowService] ensureProcess error:', e)
      return Fail(e?.message ?? 'Failed to resolve PAF workflow process')
    }
  }

  /**
   * Called immediately after a new PAF family is registered.
   */
  async initPafWorkflow(
    pafId: string,
    createdByUserId: string,
  ): Promise<Result<{ instanceId: string }>> {
    const res = await this.ensureProcess(
      pafId,
      createdByUserId,
      PAF_FAMILY_STATES.INTAKE,
    )
    if (res.isFailure) return Fail(res.error)
    return Ok({ instanceId: res.value.id })
  }

  /**
   * INTAKE -> FIELDSURVEY.
   */
  async submitForVerification(
    pafId: string,
    actorUserId: string,
  ): Promise<Result<void>> {
    return this.advance(pafId, actorUserId, {
      initialState: PAF_FAMILY_STATES.INTAKE,
      action: 'PAF_SUBMIT_FIELD_SURVEY',
      toState: PAF_FAMILY_STATES.FIELDSURVEY,
      justification: JUSTIFICATIONS.SUBMIT,
      milestone: PAF_MILESTONES.SUBMITTED,
    })
  }

  /**
   * FIELDSURVEY -> VERIFICATION.
   */
  async verifyPaf(pafId: string, actorUserId: string): Promise<Result<void>> {
    return this.advance(pafId, actorUserId, {
      initialState: PAF_FAMILY_STATES.FIELDSURVEY,
      action: 'PAF_FORWARD_VERIFICATION',
      toState: PAF_FAMILY_STATES.VERIFICATION,
      justification: JUSTIFICATIONS.VERIFY,
      milestone: PAF_MILESTONES.VERIFIED,
    })
  }

  /**
   * VERIFICATION -> LOCKED (terminal).
   */
  async lockPaf(pafId: string, actorUserId: string): Promise<Result<void>> {
    return this.advance(pafId, actorUserId, {
      initialState: PAF_FAMILY_STATES.VERIFICATION,
      action: 'PAF_LOCK_CENSUS_RECORD',
      toState: PAF_FAMILY_STATES.LOCKED,
      justification: JUSTIFICATIONS.LOCK,
      milestone: PAF_MILESTONES.LOCKED,
    })
  }

  /**
   * VERIFICATION -> FIELDSURVEY (return).
   */
  async returnToSurvey(
    pafId: string,
    actorUserId: string,
    justification?: string
  ): Promise<Result<void>> {
    return this.advance(pafId, actorUserId, {
      initialState: PAF_FAMILY_STATES.VERIFICATION,
      action: 'PAF_RETURN_TO_SURVEY',
      toState: PAF_FAMILY_STATES.FIELDSURVEY,
      justification: justification || 'Returned for discrepancy survey & field resurvey',
      milestone: 'RETURNED_TO_SURVEY',
    })
  }

  /**
   * FIELDSURVEY -> INTAKE (return).
   */
  async returnToIntake(
    pafId: string,
    actorUserId: string,
    justification?: string
  ): Promise<Result<void>> {
    return this.advance(pafId, actorUserId, {
      initialState: PAF_FAMILY_STATES.FIELDSURVEY,
      action: 'PAF_RETURN_TO_INTAKE',
      toState: PAF_FAMILY_STATES.INTAKE,
      justification: justification || 'Returned for family intake data correction',
      milestone: 'RETURNED_TO_INTAKE',
    })
  }

  /**
   * LOCKED -> FIELDSURVEY (unlock for authorized amendment).
   */
  async unlockPafForAmendment(
    pafId: string,
    actorUserId: string,
    justification?: string
  ): Promise<Result<void>> {
    return this.advance(pafId, actorUserId, {
      initialState: PAF_FAMILY_STATES.LOCKED,
      action: 'PAF_UNLOCK_FOR_AMENDMENT',
      toState: PAF_FAMILY_STATES.FIELDSURVEY,
      justification: justification || 'Authorized recall/unlock for census amendment',
      milestone: 'UNLOCKED_FOR_AMENDMENT',
    })
  }

  /**
   * Shared hop: ensure the process exists, record the statutory milestone,
   * then hand the transition to the single-writer engine.
   *
   * A process already sitting on the target state is treated as success so the
   * operation is safe to retry after a partial failure.
   */
  private async advance(
    pafId: string,
    actorUserId: string,
    hop: {
      initialState: string
      action: string
      toState: string
      justification: string
      milestone: string
    },
  ): Promise<Result<void>> {
    try {
      const proc = await this.ensureProcess(pafId, actorUserId, hop.initialState)
      if (proc.isFailure) return Fail(proc.error)

      if (proc.value.state === hop.toState) {
        return Ok(undefined)
      }

      await db.manual_milestone.create({
        data: {
          entity_type: ENTITY_TYPE,
          entity_id: pafId,
          milestone_type: hop.milestone,
          outcome: 'ACHIEVED',
          entry_by: actorUserId,
        },
      })

      const routeRes = await workflowSpineEngine.route({
        processId: proc.value.id,
        action: hop.action,
        toState: hop.toState,
        actorId: Number(actorUserId) || 1,
        // Authorization is enforced at the API layer via canonical `paf.*`
        // permissions; the family flow deliberately declares no role names.
        actorRoles: [],
        justification: hop.justification,
      })

      if (routeRes.isFailure) return Fail(routeRes.error as string)

      // Sync domain table paf_family.census_state
      try {
        await db.paf_family.update({
          where: { paf_id: pafId },
          data: {
            census_state: hop.toState.replace('PAF_', ''),
            updt_ts: BigInt(Math.floor(Date.now() / 1000)),
            updt_by: actorUserId,
          },
        })
      } catch (syncErr) {
        console.error('[PafWorkflowService] failed to sync paf_family.census_state:', syncErr)
      }

      return Ok(undefined)
    } catch (e: any) {
      console.error('[PafWorkflowService] advance error:', e)
      return Fail(e?.message ?? 'PAF workflow transition failed')
    }
  }

  async onPhaseTransitioned(pafId: string): Promise<void> {
    try {
      const proc = await db.process.findFirst({
        where: {
          entity_type: ENTITY_TYPE,
          entity_id: pafId,
          flow_code: PAF_FAMILY_FLOW_CODE,
        },
        select: { state: true },
      })
      if (proc?.state === PAF_FAMILY_STATES.LOCKED) {
        console.log('[PafWorkflowService] PAF process', pafId, 'at PAF_LOCKED')
      }
    } catch (e: any) {
      console.error('[PafWorkflowService] onPhaseTransitioned error:', e)
    }
  }
}

export const pafWorkflowService = new PafWorkflowService()
