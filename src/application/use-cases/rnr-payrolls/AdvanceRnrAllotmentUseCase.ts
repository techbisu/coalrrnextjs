/**
 * src/application/use-cases/rnr-payrolls/AdvanceRnrAllotmentUseCase.ts
 *
 * Clean Architecture Use Case: Advance Resettlement Colony Allotment Workflow Lifecycle (DEC-40).
 * Connects Module 9 (RNR_ALLOTMENT) to WorkflowSpineEngine.
 * Enforces strict 1-plot-per-displaced-PAF invariant (DEC-36/BR-46).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { RNR_ALLOTMENT_STATES } from '@/core/workflow/flows/rnr.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'

export interface AdvanceRnrAllotmentRequest {
  allotmentId: string
  action: string
  toState: string
  user: AuthUserSubject
  justification: string
  recommendation?: string
  meta?: {
    pafId?: string
    isDisplaced?: boolean
    alreadyAllotted?: boolean
    colonyCode?: string
    plotNo?: string
    [key: string]: any
  }
  processId?: string
}

export class AdvanceRnrAllotmentUseCase
  implements IUseCase<AdvanceRnrAllotmentRequest, WorkflowActionDTO> {
  private engine: WorkflowSpineEngine

  constructor(options?: {
    engine?: WorkflowSpineEngine
    prisma?: any
  }) {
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
    request: AdvanceRnrAllotmentRequest
  ): Promise<Result<WorkflowActionDTO>> {
    try {
      const { allotmentId, action, toState, user, justification, recommendation, meta } =
        request

      // 1. Minimum 20-character justification check (BR-29)
      const trimmedJustification = (justification ?? '').trim()
      if (trimmedJustification.length < 20) {
        return Fail(
          `JUSTIFICATION_TOO_SHORT: Justification must contain at least 20 non-whitespace characters (received ${trimmedJustification.length})`
        )
      }

      // 2. Gate Sanctioned: Strict 1-Plot-per-Displaced-PAF Invariant (DEC-36/BR-46)
      if (
        toState === RNR_ALLOTMENT_STATES.SANCTIONED ||
        toState === RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED
      ) {
        // A. Verify Displaced Status
        if (meta?.isDisplaced === false) {
          return Fail(
            'PAF_NOT_DISPLACED: PAF family is not displaced (loss of agricultural land only) and is statutorily barred from colony house plots (DEC-36/BR-46)'
          )
        }

        // B. Anti-Double-Allotment Invariant
        if (meta?.alreadyAllotted === true) {
          return Fail(
            `FAMILY_ALREADY_ALLOTTED: PAF family '${meta?.pafId || allotmentId}' has already been allotted a resettlement colony plot (DEC-36/BR-46)`
          )
        }
      }

      // 3. Locate or create Process in WorkflowSpineEngine
      let processId = request.processId
      if (!processId) {
        const procResult = await this.engine.getProcessByEntity(
          MODULE_CODES.RNR_ALLOTMENT,
          allotmentId,
          'RNR_ALLOTMENT'
        )

        if (procResult.isSuccess) {
          processId = procResult.value.id
        } else {
          const createResult = await this.engine.createProcess({
            entityType: MODULE_CODES.RNR_ALLOTMENT,
            entityId: allotmentId,
            flowCode: 'RNR_ALLOTMENT',
            initialState: RNR_ALLOTMENT_STATES.DRAFT,
          })
          if (createResult.isFailure) {
            return Fail(createResult.error)
          }
          processId = createResult.value.id
        }
      }

      // 4. Execute transition route via single-writer spine
      const actorId =
        user.id !== null && user.id !== undefined ? Number(user.id) : 1

      const routeResult = await this.engine.route({
        processId,
        action,
        toState,
        actorId: isNaN(actorId) ? 1 : actorId,
        actorRoles: user.roles ?? [],
        actorPermissions: user.permissions ?? [],
        justification: trimmedJustification,
        recommendation,
        meta,
      })

      return routeResult
    } catch (err: any) {
      return Fail(`ADVANCE_RNR_ALLOTMENT_FAILED: ${err.message}`)
    }
  }
}
