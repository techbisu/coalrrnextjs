/**
 * src/application/use-cases/rnr-payrolls/AdvanceRnrColonyWorkflowUseCase.ts
 *
 * Clean Architecture Use Case: Advance Resettlement Colony Approval Lifecycle (DEC-40).
 * Connects RNR_COLONY (PENDING_APPROVAL -> UNIT_SUBMITTED -> AREA_VETTING -> HQ_VETTING -> ACTIVE)
 * to WorkflowSpineEngine with strict actor & BR-29 justification validation.
 */

import { IUseCase, Result, Fail } from '@/core'
import { CHECKABLE_ENTITY_TYPES, WORKFLOW_CODES } from '@/core/config/module-codes.config'
import { RNR_COLONY_STATES } from '@/core/workflow/flows/rnr.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import { hasAnyRole, type AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'
import type { IColonyPlotRepository } from '@/modules/rnr-payrolls/interfaces/IColonyPlotRepository'

export interface AdvanceRnrColonyWorkflowRequest {
  colonyIdOrCode: string
  action: string
  toState: string
  user: AuthUserSubject
  justification: string
  recommendation?: string
  meta?: Record<string, unknown>
  processId?: string
}

export class AdvanceRnrColonyWorkflowUseCase
  implements IUseCase<AdvanceRnrColonyWorkflowRequest, WorkflowActionDTO>
{
  private engine: WorkflowSpineEngine
  private colonyPlotRepo?: Pick<IColonyPlotRepository, 'findColonyByIdOrCode'>

  constructor(options?: {
    engine?: WorkflowSpineEngine
    prisma?: any
    colonyPlotRepo?: Pick<IColonyPlotRepository, 'findColonyByIdOrCode'>
  }) {
    this.colonyPlotRepo = options?.colonyPlotRepo
    this.engine =
      options?.engine ??
      new WorkflowSpineEngine({
        prisma: options?.prisma,
        flows: FLOWS as any,
        guards: GUARDS,
        plugins: [...MODULE_PLUGINS],
      })
  }

  async execute(
    request: AdvanceRnrColonyWorkflowRequest
  ): Promise<Result<WorkflowActionDTO>> {
    try {
      const {
        colonyIdOrCode,
        action,
        toState,
        user,
        justification,
        recommendation,
        meta,
      } = request

      // 0. Enforce ACTOR_REQUIRED: valid numeric user ID mandatory
      if (
        !user ||
        user.id === null ||
        user.id === undefined ||
        String(user.id).trim() === '' ||
        !Number.isFinite(Number(user.id)) ||
        Number(user.id) <= 0
      ) {
        return Fail(
          'ACTOR_REQUIRED: Valid numeric user ID is mandatory to advance colony workflow'
        )
      }
      const actorId = Number(user.id)

      // 0b. Enforce offline boundary for CMD / Corporate Board / Functional Directors
      if (hasAnyRole(user, ['director', 'cmd', 'board'])) {
        return Fail(
          'OFFLINE_AUTHORITY_FORBIDDEN: Apex executive authorities (Director, CMD, Board) act offline and must have sanctions recorded as milestones by HQ L&RE officers'
        )
      }

      // 1. Minimum 20-character justification check (BR-29)
      const trimmedJustification = (justification ?? '').trim()
      if (trimmedJustification.length < 20) {
        return Fail(
          `JUSTIFICATION_TOO_SHORT: Justification must contain at least 20 non-whitespace characters (received ${trimmedJustification.length})`
        )
      }

      // 2. Resolve canonical colony_id when repository is available
      let entityId = colonyIdOrCode.trim()
      let initialState: string = RNR_COLONY_STATES.PENDING_APPROVAL

      if (this.colonyPlotRepo?.findColonyByIdOrCode) {
        const colony = await this.colonyPlotRepo.findColonyByIdOrCode(entityId)
        if (!colony) {
          return Fail(`COLONY_NOT_FOUND: Resettlement colony '${colonyIdOrCode}' not found`)
        }
        entityId = colony.colony_id
        initialState = colony.status?.toUpperCase() || RNR_COLONY_STATES.PENDING_APPROVAL
      }

      // 3. Locate or create Process in WorkflowSpineEngine
      let processId = request.processId
      if (!processId) {
        const procResult = await this.engine.getProcessByEntity(
          CHECKABLE_ENTITY_TYPES.RNR_COLONY,
          entityId,
          WORKFLOW_CODES.RNR_COLONY
        )

        if (procResult.isSuccess) {
          processId = procResult.value.id
        } else {
          const createResult = await this.engine.createProcess({
            entityType: CHECKABLE_ENTITY_TYPES.RNR_COLONY,
            entityId,
            flowCode: WORKFLOW_CODES.RNR_COLONY,
            initialState,
          })
          if (createResult.isFailure) {
            return Fail(createResult.error)
          }
          processId = createResult.value.id
        }
      }

      // 4. Execute transition route via single-writer spine
      return await this.engine.route({
        processId,
        action,
        toState,
        actorId,
        actorRoles: user.roles ?? [],
        actorPermissions: user.permissions ?? [],
        justification: trimmedJustification,
        recommendation,
        meta,
      })
    } catch (err: any) {
      return Fail(`ADVANCE_RNR_COLONY_FAILED: ${err?.message ?? String(err)}`)
    }
  }
}
