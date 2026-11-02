import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core'

export interface ProcessContext {
  readonly processCode: string
  readonly moduleCode: string
  readonly entityType: string
  readonly entityId: string
  readonly instanceId: string
  readonly currentPhase: string
  readonly businessContext: Readonly<Record<string, unknown>>
}

export class ProcessInstanceService {
  /**
   * Creates or resolves an active process for a polymorphic entity via public.process (DEC-40).
   */
  async getOrCreateInstance(
    entityType: string,
    entityId: string,
    processCode: string,
    initialPhase: string = 'INITIATION',
    createdBy: string = 'system',
    _businessContext: Record<string, unknown> = {}
  ): Promise<Result<any>> {
    try {
      const existing = await db.process.findFirst({
        where: { entity_type: entityType, entity_id: entityId },
      })
      if (existing) {
        return Ok({
          id: existing.id,
          current_phase: existing.state,
          status: 'ACTIVE',
          entity_type: existing.entity_type,
          entity_id: existing.entity_id,
        })
      }

      const proc = await db.process.create({
        data: {
          flow_code: processCode,
          entity_type: entityType,
          entity_id: entityId,
          state: initialPhase,
          claimed_by: Number(createdBy) || null,
        },
      })

      return Ok({
        id: proc.id,
        current_phase: proc.state,
        status: 'ACTIVE',
        entity_type: proc.entity_type,
        entity_id: proc.entity_id,
      })
    } catch (e: any) {
      console.error('[ProcessInstanceService] getOrCreateInstance error:', e)
      return Fail(e.message ?? 'Failed to get or create process instance')
    }
  }

  /**
   * Reads the current process context for an entity.
   */
  async getInstanceContext(
    entityType: string,
    entityId: string
  ): Promise<Result<ProcessContext | null>> {
    try {
      const proc = await db.process.findFirst({
        where: { entity_type: entityType, entity_id: entityId },
      })

      if (!proc) return Ok(null)

      return Ok({
        processCode: proc.flow_code,
        moduleCode: proc.flow_code,
        entityType: proc.entity_type,
        entityId: proc.entity_id,
        instanceId: proc.id,
        currentPhase: proc.state,
        businessContext: {},
      })
    } catch (e: any) {
      console.error('[ProcessInstanceService] getInstanceContext error:', e)
      return Fail(e.message ?? 'Failed to read process instance context')
    }
  }

  /**
   * Marks a process as terminal.
   */
  async completeInstance(instanceId: string): Promise<Result<void>> {
    try {
      await db.process.update({
        where: { id: instanceId },
        data: { state: 'COMPLETED' },
      })
      return Ok(undefined)
    } catch (e: any) {
      console.error('[ProcessInstanceService] completeInstance error:', e)
      return Fail(e.message ?? 'Failed to complete process instance')
    }
  }

  /**
   * Retrieves the active process instance for a polymorphic entity.
   */
  async getActiveInstance(entityType: string, entityId: string): Promise<{ id: string; current_phase: string; status: string; entity_type: string; entity_id: string } | null> {
    const proc = await db.process.findFirst({
      where: { entity_type: entityType, entity_id: entityId },
      select: { id: true, state: true, entity_type: true, entity_id: true },
    })
    if (!proc) return null
    return {
      id: proc.id,
      current_phase: proc.state,
      status: 'ACTIVE',
      entity_type: proc.entity_type,
      entity_id: proc.entity_id,
    }
  }

  /**
   * Resolves the current step group definition to discover required_for_transition.
   */
  async getCurrentStepGroup(currentPhase: string, _processCodes: string[]): Promise<{ group_code: string; required_for_transition: string | null } | null> {
    return { group_code: currentPhase, required_for_transition: null }
  }

  /**
   * Resolves preceding step group.
   */
  async getPreviousStepGroup(_currentPhase: string, _processCodes: string[]): Promise<{ group_code: string; required_for_transition: string | null } | null> {
    return null
  }
}

export const processInstanceService = new ProcessInstanceService()
