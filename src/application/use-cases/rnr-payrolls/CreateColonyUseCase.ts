/**
 * src/application/use-cases/rnr-payrolls/CreateColonyUseCase.ts
 *
 * Clean Architecture Use Case: Register a Resettlement Colony in PENDING_APPROVAL
 * and initialize its RNR_COLONY workflow process in WorkflowSpineEngine.
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { CHECKABLE_ENTITY_TYPES, WORKFLOW_CODES } from '@/core/config/module-codes.config'
import { RNR_COLONY_STATES } from '@/core/workflow/flows/rnr.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import { CreateColonySchema, type CreateColonyInput } from '@/shared/schemas/colony.schema'
import type { PrismaColonyPlotRepository } from '@/infrastructure/persistence/repositories/PrismaColonyPlotRepository'

export interface CreateColonyRequest extends CreateColonyInput {
  entry_by?: string
}

export interface CreateColonyUseCaseOptions {
  engine?: WorkflowSpineEngine
  prisma?: any
}

export class CreateColonyUseCase implements IUseCase<CreateColonyRequest, any> {
  private readonly engine: WorkflowSpineEngine

  constructor(
    private readonly colonyPlotRepo: Pick<PrismaColonyPlotRepository, 'createColony'>,
    options?: CreateColonyUseCaseOptions
  ) {
    this.engine =
      options?.engine ??
      new WorkflowSpineEngine({
        prisma: options?.prisma,
        flows: FLOWS as any,
        guards: GUARDS,
        plugins: [...MODULE_PLUGINS],
      })
  }

  async execute(request: CreateColonyRequest): Promise<Result<any>> {
    try {
      const parsed = CreateColonySchema.safeParse(request)
      if (!parsed.success) {
        return Fail(
          `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
        )
      }

      const created = await this.colonyPlotRepo.createColony({
        ...parsed.data,
        entry_by: request.entry_by || 'system',
      })

      const procResult = await this.engine.createProcess({
        entityType: CHECKABLE_ENTITY_TYPES.RNR_COLONY,
        entityId: String(created.colony_id),
        flowCode: WORKFLOW_CODES.RNR_COLONY,
        initialState: RNR_COLONY_STATES.PENDING_APPROVAL,
      })

      if (procResult.isFailure) {
        return Fail(procResult.error)
      }

      return Ok({
        ...created,
        civic_amenities_certified: Boolean(created.civic_amenities_certified ?? false),
        process_id: procResult.value.id,
      })
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return Fail('COLONY_DUPLICATE: A resettlement colony with this colony code already exists')
      }
      return Fail(`CREATE_COLONY_FAILED: ${err?.message ?? String(err)}`)
    }
  }
}
