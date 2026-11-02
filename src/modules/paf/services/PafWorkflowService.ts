/**
 * PafWorkflowService
 *
 * Connects PAF domain events to the WorkflowSpineEngine (DEC-40).
 * Responsibilities:
 *  - Initialise process instance on PAF registration (PAF_REGISTRATION)
 *  - Handle transition to PAF_FIELDSURVEY
 *  - Handle transition to PAF_VERIFICATION
 *  - Handle transition to PAF_LOCKED
 */
import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core/result/Result'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { workflowSpineEngine } from '@/infrastructure/di/modules/workflow.di'
import { PAF_MILESTONES } from '@/core/config/paf.config'

export class PafWorkflowService {
  /**
   * Called immediately after a new PAF family is registered.
   * Creates the process row in public.process.
   */
  async initPafWorkflow(pafId: string, createdByUserId: string): Promise<Result<{ instanceId: string }>> {
    try {
      const initialPhase = 'PAF_REGISTRATION'
      
      const procRes = await workflowSpineEngine.createProcess({
        entityType: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
        entityId: pafId,
        flowCode: 'PAF_CENSUS',
        initialState: initialPhase,
        claimedBy: Number(createdByUserId) || 1,
      })

      if (!procRes.isSuccess) {
        return Fail(procRes.error as string)
      }

      return Ok({ instanceId: procRes.value.id })
    } catch (e: any) {
      console.error('[PafWorkflowService] initPafWorkflow error:', e)
      return Fail(e.message ?? 'Failed to initialise PAF workflow')
    }
  }

  /**
   * Called when INTAKE is complete and submitted for verification.
   * Transitions to PAF_FIELDSURVEY phase.
   */
  async submitForVerification(pafId: string, actorUserId: string): Promise<Result<void>> {
    try {
      const proc = await db.process.findFirst({
        where: { entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY, entity_id: pafId }
      })
      if (!proc) return Fail('No active workflow process found')

      await db.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
          entity_id: pafId,
          milestone_type: PAF_MILESTONES.SUBMITTED,
          outcome: 'ACHIEVED',
          entry_by: actorUserId,
        }
      })

      const routeRes = await workflowSpineEngine.route({
        processId: proc.id,
        action: 'FORWARD',
        toState: 'PAF_FIELDSURVEY',
        actorId: Number(actorUserId) || 1,
        actorRoles: ['surveyor'],
        justification: 'Submitted for field survey verification',
      })

      if (!routeRes.isSuccess) return Fail(routeRes.error as string)
      return Ok(undefined)
    } catch (e: any) {
      console.error('[PafWorkflowService] submitForVerification error:', e)
      return Fail(e.message)
    }
  }

  async verifyPaf(pafId: string, actorUserId: string): Promise<Result<void>> {
    try {
      const proc = await db.process.findFirst({
        where: { entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY, entity_id: pafId }
      })
      if (!proc) return Fail('No active workflow process found')

      await db.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
          entity_id: pafId,
          milestone_type: PAF_MILESTONES.VERIFIED,
          outcome: 'ACHIEVED',
          entry_by: actorUserId,
        }
      })

      const routeRes = await workflowSpineEngine.route({
        processId: proc.id,
        action: 'FORWARD',
        toState: 'PAF_VERIFICATION',
        actorId: Number(actorUserId) || 1,
        actorRoles: ['area_land_officer'],
        justification: 'Verified — PAN card visually confirmed',
      })

      if (!routeRes.isSuccess) return Fail(routeRes.error as string)
      return Ok(undefined)
    } catch (e: any) {
      console.error('[PafWorkflowService] verifyPaf error:', e)
      return Fail(e.message)
    }
  }

  async lockPaf(pafId: string, actorUserId: string): Promise<Result<void>> {
    try {
      const proc = await db.process.findFirst({
        where: { entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY, entity_id: pafId }
      })
      if (!proc) return Fail('No active workflow process found')

      await db.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
          entity_id: pafId,
          milestone_type: PAF_MILESTONES.LOCKED,
          outcome: 'ACHIEVED',
          entry_by: actorUserId,
        }
      })
      
      const routeRes = await workflowSpineEngine.route({
        processId: proc.id,
        action: 'FORWARD',
        toState: 'PAF_LOCKED',
        actorId: Number(actorUserId) || 1,
        actorRoles: ['area_gm'],
        justification: 'Submitted and approved for final PAF lock',
      })

      if (!routeRes.isSuccess) return Fail(routeRes.error as string)
      return Ok(undefined)
    } catch (e: any) {
      console.error('[PafWorkflowService] lockPaf error:', e)
      return Fail(e.message)
    }
  }

  async onPhaseTransitioned(pafId: string): Promise<void> {
    try {
      const proc = await db.process.findFirst({
        where: { entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY, entity_id: pafId }
      })
      if (!proc) return

      if (proc.state === 'PAF_LOCKED') {
        console.log('[PafWorkflowService] PAF process', pafId, 'at PAF_LOCKED')
      }
    } catch (e: any) {
      console.error('[PafWorkflowService] onPhaseTransitioned error:', e)
    }
  }
}

export const pafWorkflowService = new PafWorkflowService()
