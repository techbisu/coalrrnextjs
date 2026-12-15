/**
 * src/application/use-cases/workflow/spine/ClaimProcessUseCase.ts
 *
 * Clean Architecture Use Case: Pin-to-Desk Claim and Release (BR-30, DEC-40).
 */

import { IUseCase, Result, Fail } from '@/core'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { ClaimActorContext, ProcessDTO } from '@/core/workflow/spine/types'
import type { EffectiveScope } from '@/core/authorization/services/UserScopeService'

export interface ClaimProcessRequest {
  processId: string
  userId: number
  action: 'CLAIM' | 'RELEASE'
  actorRoles?: string[]
  actorPermissions?: string[]
  actorScope?: EffectiveScope | null
}

export class ClaimProcessUseCase
  implements IUseCase<ClaimProcessRequest, ProcessDTO>
{
  private engine: WorkflowSpineEngine

  constructor(engine?: WorkflowSpineEngine) {
    this.engine =
      engine ??
      new WorkflowSpineEngine({
        flows: FLOWS as any,
        guards: GUARDS,
      })
  }

  async execute(request: ClaimProcessRequest): Promise<Result<ProcessDTO>> {
    if (!request.processId) {
      return Fail('INVALID_REQUEST: processId is required')
    }
    if (!request.userId) {
      return Fail('INVALID_REQUEST: userId is required')
    }

    const hasActorContext =
      request.actorRoles !== undefined ||
      request.actorPermissions !== undefined ||
      request.actorScope !== undefined

    const actorContext: ClaimActorContext | undefined = hasActorContext
      ? {
          actorRoles: request.actorRoles,
          actorPermissions: request.actorPermissions,
          actorScope: request.actorScope,
        }
      : undefined

    const action = request.action?.toUpperCase()
    if (action === 'CLAIM') {
      return await this.engine.claim(request.processId, request.userId, actorContext)
    }

    if (action === 'RELEASE') {
      return await this.engine.releaseClaim(request.processId, request.userId, actorContext)
    }

    return Fail(`INVALID_ACTION: Action must be "CLAIM" or "RELEASE" (received "${request.action}")`)
  }
}
