/**
 * src/application/use-cases/land-acquisition/claims/AdvanceClaimWorkflowUseCase.ts
 *
 * Clean Architecture Use Case: Advance Form-I Claim Workflow Lifecycle (DEC-40).
 * Connects Module 3 (FORM_I_CLAIM) to WorkflowSpineEngine.
 * Enforces first-write-wins title scrutiny (BR-31) and heir scrutiny guard.
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { CLAIMS_STATES } from '@/core/workflow/flows/claims.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'

export interface AdvanceClaimWorkflowRequest {
  claimId: string
  action: string
  toState: string
  user: AuthUserSubject
  justification: string
  recommendation?: string
  meta?: {
    ownership_source?: 'INHERITED' | 'PURCHASED' | 'ANCESTRAL' | string
    heir_verified?: boolean
    claimant_pan_hash?: string
    recorded_owner_pan_hash?: string
    owner_id?: string
    pan_last4?: string
    [key: string]: any
  }
  processId?: string
}

export class AdvanceClaimWorkflowUseCase
  implements IUseCase<AdvanceClaimWorkflowRequest, WorkflowActionDTO> {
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
    request: AdvanceClaimWorkflowRequest
  ): Promise<Result<WorkflowActionDTO>> {
    try {
      const { claimId, action, toState, user, justification, recommendation, meta } =
        request

      // 1. Minimum 20-character justification check (BR-29)
      const trimmedJustification = (justification ?? '').trim()
      if (trimmedJustification.length < 20) {
        return Fail(
          `JUSTIFICATION_TOO_SHORT: Justification must contain at least 20 non-whitespace characters (received ${trimmedJustification.length})`
        )
      }

      // 2. Heir Scrutiny: Enforce legal heir succession authorization for inherited claims
      if (
        toState === CLAIMS_STATES.TITLE_SCRUTINY_PENDING ||
        toState === CLAIMS_STATES.APPROVED_FOR_COMPENSATION
      ) {
        if (meta?.ownership_source === 'INHERITED' && meta?.heir_verified === false) {
          return Fail(
            'HEIR_VERIFICATION_REQUIRED: Inherited claim strictly requires registered legal heir succession certificate or BL&LRO genealogical authorization'
          )
        }
      }

      // 3. First-Write-Wins Title Scrutiny PAN Conflict Check (BR-31)
      if (toState === CLAIMS_STATES.APPROVED_FOR_COMPENSATION) {
        const claimantPanHash = meta?.claimant_pan_hash?.trim()
        const recordedOwnerPanHash = meta?.recorded_owner_pan_hash?.trim()

        if (
          recordedOwnerPanHash &&
          claimantPanHash &&
          recordedOwnerPanHash !== claimantPanHash
        ) {
          return Fail(
            `IDENTITY_CONFLICT: Recorded owner is already bound to verified PAN ending in ${recordedOwnerPanHash.slice(-4)}. Cannot overwrite with claimant PAN ending in ${claimantPanHash.slice(-4)} (BR-31)`
          )
        }
      }

      // 4. Locate or create Process in WorkflowSpineEngine
      let processId = request.processId
      if (!processId) {
        const procResult = await this.engine.getProcessByEntity(
          MODULE_CODES.FORM_I_CLAIM,
          claimId,
          'FORM_I_CLAIM'
        )

        if (procResult.isSuccess) {
          processId = procResult.value.id
        } else {
          const createResult = await this.engine.createProcess({
            entityType: MODULE_CODES.FORM_I_CLAIM,
            entityId: claimId,
            flowCode: 'FORM_I_CLAIM',
            initialState: CLAIMS_STATES.DRAFT,
          })
          if (createResult.isFailure) {
            return Fail(createResult.error)
          }
          processId = createResult.value.id
        }
      }

      // 5. Execute transition route via single-writer spine
      if (!user || user.id === null || user.id === undefined || isNaN(Number(user.id))) {
        return Fail('ACTOR_REQUIRED: Valid numeric user ID is mandatory to advance claim workflow')
      }
      const actorId = Number(user.id)

      const routeResult = await this.engine.route({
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

      return routeResult
    } catch (err: any) {
      return Fail(`ADVANCE_CLAIM_FAILED: ${err.message}`)
    }
  }
}
