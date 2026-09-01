/**
 * PafWorkflowService
 *
 * Connects PAF domain events to the TaskWorkflowEngine.
 * Responsibilities:
 *  - Initialise process instance on PAF registration (INTAKE / PAF_REGISTRATION phase)
 *  - Handle transition to FIELDSURVEY
 *  - Handle transition to VERIFICATION
 *  - Handle transition to LOCKED
 */
import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core/result/Result'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { taskWorkflowEngine } from '@/core/workflow/TaskWorkflowEngine'
import { processInstanceService } from '@/core/workflow/services/ProcessInstanceService'
import { FactResolver } from '@/core/flags/services/FactResolver'
import { PafFamilyFactAdapter } from '@/core/flags/adapters/PafFamilyFactAdapter'
import { PrismaEntityFlagRepository } from '@/core/flags/infrastructure/persistence/PrismaEntityFlagRepository'
import { PAF_MILESTONES } from '@/core/config/paf.config'

function buildFactResolver(): FactResolver {
  const repo = new PrismaEntityFlagRepository()
  const resolver = new FactResolver(repo)
  resolver.registerAdapter(new PafFamilyFactAdapter())
  return resolver
}

export class PafWorkflowService {
  /**
   * Called immediately after a new PAF family is registered.
   * Creates the process_instance and spawns INTAKE (PAF_REGISTRATION) tasks.
   */
  async initPafWorkflow(pafId: string, createdByUserId: string): Promise<Result<{ instanceId: string }>> {
    try {
      const initialPhase = 'PAF_REGISTRATION'
      
      const instanceResult = await processInstanceService.getOrCreateInstance(
        CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
        pafId,
        MODULE_CODES.PAF_CENSUS,
        initialPhase,
        createdByUserId
      )
      if (!instanceResult.isSuccess) return Fail(instanceResult.error as string)
      const instance = instanceResult.value as any

      const resolver = buildFactResolver()
      const factsResult = await resolver.resolveFacts(CHECKABLE_ENTITY_TYPES.PAF_FAMILY, pafId)
      
      const spawnResult = await taskWorkflowEngine.spawnPhaseTasks(
        MODULE_CODES.PAF_CENSUS,
        instance.id,
        initialPhase,
        [parseInt(createdByUserId, 10)], // numeric ID required by workflow engine
        factsResult.facts
      )

      if (!spawnResult.isSuccess) {
        return Fail(`Failed to spawn PAF workflow tasks: ${spawnResult.error}`)
      }

      return Ok({ instanceId: instance.id })
    } catch (e: any) {
      console.error('[PafWorkflowService] initPafWorkflow error:', e)
      return Fail(e.message ?? 'Failed to initialise PAF workflow')
    }
  }

  /**
   * Called when INTAKE is complete and submitted for verification.
   * Transitions to PAF_FIELDSURVEY phase (actually, looking at step groups, the next phase might be PAF_VERIFICATION or PAF_FIELDSURVEY.
   * Based on step-groups: PAF_REGISTRATION requires transition to PAF_FIELDSURVEY, but the next group is PAF_AREA_VERIFICATION required for PAF_VERIFICATION).
   */
  async submitForVerification(pafId: string, actorUserId: string): Promise<Result<void>> {
    try {
      const instance = await db.process_instance.findFirst({
        where: { entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY, entity_id: pafId, status: 'ACTIVE' }
      })
      if (!instance) return Fail('No active workflow instance found')

      // Record milestone
      await db.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
          entity_id: pafId,
          milestone_type: PAF_MILESTONES.SUBMITTED,
          outcome: 'ACHIEVED',
          entry_by: actorUserId,
        }
      })

      // We forward to PAF_VERIFICATION (which spawns PAF_AREA_VERIFICATION tasks)
      // The phase mapping is:
      // INTAKE (registration tasks) -> submit -> FIELDSURVEY state -> verify -> VERIFICATION state -> lock -> LOCKED state
      // Actually step-groups: PAF_AREA_VERIFICATION group requires transition to PAF_VERIFICATION.
      
      const transitionResult = await taskWorkflowEngine.transitionPhase({
        instanceId: instance.id,
        targetPhase: 'PAF_VERIFICATION',
        actorUserId: parseInt(actorUserId, 10),
        actorRole: 'surveyor',
        justification: 'Submitted for verification',
      })

      if (!transitionResult.isSuccess) return Fail(transitionResult.error as string)
      return Ok(undefined)
    } catch (e: any) {
      console.error('[PafWorkflowService] submitForVerification error:', e)
      return Fail(e.message)
    }
  }

  async verifyPaf(pafId: string, actorUserId: string): Promise<Result<void>> {
    try {
      const instance = await db.process_instance.findFirst({
        where: { entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY, entity_id: pafId, status: 'ACTIVE' }
      })
      if (!instance) return Fail('No active workflow instance found')

      await db.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
          entity_id: pafId,
          milestone_type: PAF_MILESTONES.VERIFIED,
          outcome: 'ACHIEVED',
          entry_by: actorUserId,
        }
      })

      const transitionResult = await taskWorkflowEngine.transitionPhase({
        instanceId: instance.id,
        targetPhase: 'PAF_LOCKED',
        actorUserId: parseInt(actorUserId, 10),
        actorRole: 'area_land_officer',
        justification: 'Verified',
      })

      if (!transitionResult.isSuccess) return Fail(transitionResult.error as string)
      return Ok(undefined)
    } catch (e: any) {
      console.error('[PafWorkflowService] verifyPaf error:', e)
      return Fail(e.message)
    }
  }

  async lockPaf(pafId: string, actorUserId: string): Promise<Result<void>> {
    try {
      const instance = await db.process_instance.findFirst({
        where: { entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY, entity_id: pafId, status: 'ACTIVE' }
      })
      if (!instance) return Fail('No active workflow instance found')

      await db.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
          entity_id: pafId,
          milestone_type: PAF_MILESTONES.LOCKED,
          outcome: 'ACHIEVED',
          entry_by: actorUserId,
        }
      })
      
      // Lock concludes the workflow
      await db.process_instance.update({
        where: { id: instance.id },
        data: { status: 'COMPLETED', completed_at: new Date() }
      })
      return Ok(undefined)
    } catch (e: any) {
      console.error('[PafWorkflowService] lockPaf error:', e)
      return Fail(e.message)
    }
  }
}

export const pafWorkflowService = new PafWorkflowService()
