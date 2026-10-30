/**
 * src/application/use-cases/workflow/spine/GetProcessUseCase.ts
 *
 * Clean Architecture Use Case: Get or Initialize Workflow Spine Process (DEC-40).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { ProcessDTO } from '@/core/workflow/spine/types'

export interface GetProcessRequest {
  processId?: string
  entityType?: string
  entityId?: string
  flowCode?: string
  autoCreate?: boolean
  initialState?: string
}

export class GetProcessUseCase implements IUseCase<GetProcessRequest, ProcessDTO> {
  private engine: WorkflowSpineEngine

  constructor(engine?: WorkflowSpineEngine) {
    this.engine =
      engine ??
      new WorkflowSpineEngine({
        flows: FLOWS as any,
        guards: GUARDS,
      })
  }

  async execute(request: GetProcessRequest): Promise<Result<ProcessDTO>> {
    try {
      // 1. Fetch by process ID directly
      if (request.processId) {
        return await this.engine.getProcess(request.processId)
      }

      // 2. Fetch by entityType & entityId
      if (!request.entityType || !request.entityId) {
        return Fail('INVALID_REQUEST: Either processId or (entityType and entityId) must be provided')
      }

      const existingResult = await this.engine.getProcessByEntity(
        request.entityType,
        request.entityId,
        request.flowCode
      )

      if (existingResult.isSuccess) {
        return existingResult
      }

      // 3. Auto-initialize process if requested and flowCode is provided
      if (request.autoCreate !== false && request.flowCode) {
        return await this.engine.createProcess({
          entityType: request.entityType,
          entityId: request.entityId,
          flowCode: request.flowCode,
          initialState: request.initialState,
        })
      }

      return Fail(
        `PROCESS_NOT_FOUND: Process for entity ${request.entityType}:${request.entityId} does not exist`
      )
    } catch (err: any) {
      return Fail(`GET_PROCESS_FAILED: ${err.message}`)
    }
  }
}
