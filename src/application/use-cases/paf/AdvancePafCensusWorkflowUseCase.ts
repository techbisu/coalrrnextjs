/**
 * src/application/use-cases/paf/AdvancePafCensusWorkflowUseCase.ts
 *
 * Clean Architecture Use Case: Advance PAF Census Baseline Workflow Lifecycle (DEC-40).
 * Connects Module 7 (PAF_CENSUS) to WorkflowSpineEngine.
 * Enforces displaced vs affected homestead loss classification (DEC-36/BR-46)
 * and mandatory objection disposal before final approval.
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { PAF_CENSUS_STATES } from '@/core/workflow/flows/paf.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'

export interface AdvancePafCensusWorkflowRequest {
  pafId: string
  action: string
  toState: string
  user: AuthUserSubject
  justification: string
  recommendation?: string
  meta?: {
    hasHomesteadLoss?: boolean
    isDisplaced?: boolean
    classification?: 'DISPLACED' | 'AFFECTED'
    unresolvedObjectionsCount?: number
    hasPendingObjections?: boolean
    pan_verified?: boolean
    [key: string]: any
  }
  processId?: string
}

export class AdvancePafCensusWorkflowUseCase
  implements IUseCase<AdvancePafCensusWorkflowRequest, WorkflowActionDTO>
{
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
    request: AdvancePafCensusWorkflowRequest
  ): Promise<Result<WorkflowActionDTO>> {
    try {
      const { pafId, action, toState, user, justification, recommendation, meta } =
        request

      // 1. Minimum 20-character justification check (BR-29)
      const trimmedJustification = (justification ?? '').trim()
      if (trimmedJustification.length < 20) {
        return Fail(
          `JUSTIFICATION_TOO_SHORT: Justification must contain at least 20 non-whitespace characters (received ${trimmedJustification.length})`
        )
      }

      // 2. Gate HomesteadClassified: Displaced vs Affected Classification (DEC-36/BR-46)
      if (toState === PAF_CENSUS_STATES.HOMESTEAD_CLASSIFIED) {
        // Displaced requires residential structure loss; land-loss only is classified as Affected
        if (meta?.classification === 'DISPLACED' && meta?.hasHomesteadLoss === false) {
          return Fail(
            'INVALID_CLASSIFICATION: Displaced status strictly requires loss of dwelling / homestead structure. Families losing only agricultural land must be classified as Affected (DEC-36/BR-46)'
          )
        }
      }

      // 3. Gate FinalCensusApproved: Mandatory Objection Disposal
      if (toState === PAF_CENSUS_STATES.FINAL_CENSUS_APPROVED) {
        const pendingCount = meta?.unresolvedObjectionsCount ?? 0
        if (pendingCount > 0 || meta?.hasPendingObjections === true) {
          return Fail(
            `UNRESOLVED_OBJECTIONS: All citizen claims and objections (${pendingCount} pending) must be formally disposed before final census approval`
          )
        }
      }

      // 4. Locate or create Process in WorkflowSpineEngine
      let processId = request.processId
      if (!processId) {
        const procResult = await this.engine.getProcessByEntity(
          MODULE_CODES.PAF_CENSUS,
          pafId,
          'PAF_CENSUS'
        )

        if (procResult.isSuccess) {
          processId = procResult.value.id
        } else {
          const createResult = await this.engine.createProcess({
            entityType: MODULE_CODES.PAF_CENSUS,
            entityId: pafId,
            flowCode: 'PAF_CENSUS',
            initialState: PAF_CENSUS_STATES.DRAFT,
          })
          if (createResult.isFailure) {
            return Fail(createResult.error)
          }
          processId = createResult.value.id
        }
      }

      // 5. Execute transition route via single-writer spine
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
      return Fail(`ADVANCE_PAF_CENSUS_FAILED: ${err.message}`)
    }
  }
}
