import { IChecklistContextResolver } from '@/core/checklist/interfaces/IChecklistContextResolver'
import { db } from '@/lib/db'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { ConditionContextBuilder } from '@/core/flags/services/ConditionContextBuilder'

export class EmploymentChecklistResolver implements IChecklistContextResolver {
  constructor(private contextBuilder?: ConditionContextBuilder) {}

  async resolve(entityId: string): Promise<Record<string, any>> {
    let factContext: Record<string, any> = {}

    if (this.contextBuilder) {
      try {
        const conditionContext = await this.contextBuilder.buildContext(
          CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entityId
        )
        factContext = conditionContext.toDictionary()
      } catch (err: any) {
        console.warn(`[EmploymentChecklistResolver] Failed to resolve ConditionContext for ${entityId}:`, err.message)
      }
    }

    if (Object.keys(factContext).length === 0) {
      const app = await db.application.findUnique({
        where: { application_id: entityId },
      })

      if (!app) {
        // Fallback to checking process table for mock/temporary instances
        const proc = await db.process.findFirst({
          where: { entity_id: entityId },
          select: { state: true, flow_code: true },
        }).catch(() => null)

        return {
          application_id: entityId,
          state: proc?.state || 'Draft',
          current_stage_cd: proc?.state || 'Draft',
          status: proc?.state || 'Draft',
          current_state: proc?.state || 'Draft',
        }
      }

      return {
        application_id: app.application_id,
        application_code: app.application_code,
        proj_cd: app.proj_cd,
        pool_id: app.pool_id,
        nominee_pan_hash: app.nominee_pan_hash,
        nominee_name: app.nominee_name,
        state: app.state,
        current_stage_cd: app.state,
        status: app.state,
        current_state: app.state,
      }
    }

    return factContext
  }
}

