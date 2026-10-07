import { db } from '@/lib/db'
import type { Prisma } from '@/lib/generated/prisma/client'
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
   * Creates or resolves an active process instance for a polymorphic entity.
   * On creation, immediately sets current_phase to the supplied initialPhase.
   */
  async getOrCreateInstance(
    entityType: string,
    entityId: string,
    processCode: string,
    initialPhase: string = 'INITIATION',
    createdBy: string = 'system',
    businessContext: Record<string, unknown> = {}
  ): Promise<Result<any>> {
    try {
      const existing = await db.process_instance.findFirst({
        where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
      })
      if (existing) return Ok(existing)

      const definition = await db.process_definition.findUnique({
        where: { process_code: processCode },
      })
      const processDefinitionId = definition?.id ?? '00000000-0000-0000-0000-000000000000'

      const instance = await db.process_instance.create({
        data: {
          process_definition_id: processDefinitionId,
          entity_type: entityType,
          entity_id: entityId,
          current_phase: initialPhase,
          status: 'ACTIVE',
          business_context: businessContext as Prisma.InputJsonValue,
          created_by: createdBy,
        },
      })

      return Ok(instance)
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
      const instance = await db.process_instance.findFirst({
        where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
        include: { process_definition: true },
      })

      if (!instance) return Ok(null)

      return Ok({
        processCode: (instance.process_definition as any)?.process_code ?? 'DEFAULT',
        moduleCode: (instance.process_definition as any)?.module_code ?? 'DEFAULT',
        entityType: instance.entity_type,
        entityId: instance.entity_id,
        instanceId: instance.id,
        currentPhase: instance.current_phase,
        businessContext: (instance.business_context as Record<string, unknown>) ?? {},
      })
    } catch (e: any) {
      console.error('[ProcessInstanceService] getInstanceContext error:', e)
      return Fail(e.message ?? 'Failed to read process instance context')
    }
  }

  /**
   * Marks a process instance as COMPLETED.
   */
  async completeInstance(instanceId: string): Promise<Result<void>> {
    try {
      await db.process_instance.update({
        where: { id: instanceId },
        data: { status: 'COMPLETED', completed_at: new Date(), updt_ts: new Date() },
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
    return db.process_instance.findFirst({
      where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
      select: { id: true, current_phase: true, status: true, entity_type: true, entity_id: true },
    })
  }

  /**
   * Resolves the current step group definition to discover required_for_transition.
   */
  async getCurrentStepGroup(currentPhase: string, processCodes: string[]): Promise<{ group_code: string; required_for_transition: string | null } | null> {
    return db.process_step_group.findFirst({
      where: {
        group_code: currentPhase,
        process_code: { in: processCodes },
        is_active: true,
      },
      orderBy: { display_order: 'asc' },
      select: { group_code: true, required_for_transition: true },
    })
  }

  /**
   * Resolves the preceding step group whose required_for_transition points to currentPhase.
   */
  async getPreviousStepGroup(currentPhase: string, processCodes: string[]): Promise<{ group_code: string; required_for_transition: string | null } | null> {
    return db.process_step_group.findFirst({
      where: {
        required_for_transition: currentPhase,
        process_code: { in: processCodes },
        is_active: true,
      },
      select: { group_code: true, required_for_transition: true },
    })
  }
}

export const processInstanceService = new ProcessInstanceService()
