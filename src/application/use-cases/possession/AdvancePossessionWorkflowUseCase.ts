/**
 * src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts
 *
 * Clean Architecture Use Case: Advance Physical Possession Workflow Lifecycle (DEC-40).
 * Connects Module 5 (POSSESSION) to WorkflowSpineEngine.
 * Enforces geodesic boundary closure tolerance (<= 0.50m DEC-35/BR-45), GPS accuracy (<= 3.0m),
 * dual Form-IV signatures, and zero active encroachments (BR-47).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { POSSESSION_STATES } from '@/core/workflow/flows/possession.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'
import type { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository'
import type { IEncroachmentRepository } from '@/modules/possession/interfaces/IEncroachmentRepository'
import { BoundaryDemarcationService } from '@/domain/services/possession/BoundaryDemarcationService'
import type { PillarCoordinate } from '@/shared/schemas/possession.schema'

export interface AdvancePossessionWorkflowRequest {
  possessionId: string
  action: string
  toState: string
  user: AuthUserSubject
  justification: string
  recommendation?: string
  meta?: Record<string, any>
  processId?: string
}

const ACTIVE_ENCROACHMENT_STATUSES = [
  'DETECTED',
  'PP_ACT_NOTICE_1_SERVED',
  'EVICTION_ORDERED',
  'POLICE_REQUISITIONED',
]

export class AdvancePossessionWorkflowUseCase
  implements IUseCase<AdvancePossessionWorkflowRequest, WorkflowActionDTO> {
  private engine: WorkflowSpineEngine
  private possessionRepo?: IPossessionRepository
  private encroachmentRepo?: IEncroachmentRepository

  constructor(options?: {
    engine?: WorkflowSpineEngine
    possessionRepo?: IPossessionRepository
    encroachmentRepo?: IEncroachmentRepository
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
    this.possessionRepo = options?.possessionRepo
    this.encroachmentRepo = options?.encroachmentRepo
  }

  async execute(
    request: AdvancePossessionWorkflowRequest
  ): Promise<Result<WorkflowActionDTO>> {
    try {
      const { possessionId, action, toState, user, justification, recommendation, meta } =
        request

      // 1. Minimum 20-character justification check (BR-29)
      const trimmedJustification = (justification ?? '').trim()
      if (trimmedJustification.length < 20) {
        return Fail(
          `JUSTIFICATION_TOO_SHORT: Justification must contain at least 20 non-whitespace characters (received ${trimmedJustification.length})`
        )
      }

      // Fetch possession record if repo exists
      let record: PossessionRecordEntity | null = null
      if (this.possessionRepo) {
        record = await this.possessionRepo.findById(possessionId)
        if (!record && !meta?.skipRecordLookup) {
          return Fail(`POSSESSION_RECORD_NOT_FOUND: Possession record "${possessionId}" not found`)
        }
      }

      // 2. Gate GeodesicValidated: Perimeter closure <= 0.50m (DEC-35/BR-45) and GPS accuracy <= 3.0m
      if (toState === POSSESSION_STATES.GEODESIC_VALIDATED) {
        const pillars: PillarCoordinate[] =
          meta?.pillars ?? (record?.pillars as PillarCoordinate[]) ?? []

        if (!pillars || pillars.length < 3) {
          return Fail(
            'NO_PILLARS_RECORDED: Demarcation requires at least 3 GPS boundary pillars to enclose a polygon boundary'
          )
        }

        const verification = BoundaryDemarcationService.verifyPillarSequence(pillars)
        if (!verification.isValid) {
          return Fail(
            `GEODESIC_VALIDATION_FAILED: ${verification.errors.join(', ')} (closure error: ${verification.closureErrorMeters}m)`
          )
        }

        if (verification.closureErrorMeters > BoundaryDemarcationService.MAX_CLOSURE_ERROR_METERS) {
          return Fail(
            `CLOSURE_ERROR_EXCEEDED: Perimeter closure error ${verification.closureErrorMeters}m exceeds statutory 0.50m limit (DEC-35/BR-45)`
          )
        }
      }

      // 3. Gate SignedLocked: Dual statutory signatures and zero active encroachments (BR-47)
      if (toState === POSSESSION_STATES.SIGNED_LOCKED) {
        // A. Dual Statutory Signatures (Form-IV joint certificate: Mine Manager + Competent Authority / Collector)
        const collectorSigned =
          meta?.collector_signed ?? record?.collector_signed ?? false
        const managerSigned =
          meta?.manager_signed ?? record?.manager_signed ?? false

        if (!collectorSigned || !managerSigned) {
          return Fail(
            'DUAL_SIGNATURES_REQUIRED: Both Mine Manager and Competent Authority / District Collector signatures are required for Form-IV joint certificate'
          )
        }

        // B. Zero Active Encroachments Check (BR-47)
        if (meta?.hasActiveEncroachments === true) {
          return Fail(
            'ENCROACHMENT_ACTIVE_BLOCKER: Active encroachments detected on land parcel. Eviction must be resolved before physical possession lock (BR-47)'
          )
        }

        if (this.encroachmentRepo && (record?.proposal_id || meta?.proposalId)) {
          const proposalId = record?.proposal_id ?? meta?.proposalId
          const encroachments = await this.encroachmentRepo.findByProposalId(proposalId)
          const activeList = encroachments.filter((e) =>
            ACTIVE_ENCROACHMENT_STATUSES.includes(e.eviction_status)
          )
          if (activeList.length > 0) {
            return Fail(
              `ENCROACHMENT_ACTIVE_BLOCKER: ${activeList.length} active encroachment(s) detected on land parcel. Eviction must be resolved before physical possession lock (BR-47)`
            )
          }
        }
      }

      // 4. Locate or create Process in WorkflowSpineEngine
      let processId = request.processId
      if (!processId) {
        const procResult = await this.engine.getProcessByEntity(
          MODULE_CODES.POSSESSION,
          possessionId,
          'POSSESSION'
        )

        if (procResult.isSuccess) {
          processId = procResult.value.id
        } else {
          const createResult = await this.engine.createProcess({
            entityType: MODULE_CODES.POSSESSION,
            entityId: possessionId,
            flowCode: 'POSSESSION',
            initialState: POSSESSION_STATES.PENDING_SURVEY,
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

      const enrichedMeta = {
        ...meta,
        dualSignaturesVerified: toState === POSSESSION_STATES.SIGNED_LOCKED,
        skipDocumentCheck: toState === POSSESSION_STATES.SIGNED_LOCKED,
      }

      const routeResult = await this.engine.route({
        processId,
        action,
        toState,
        actorId: isNaN(actorId) ? 1 : actorId,
        actorRoles: user.roles ?? [],
        actorPermissions: user.permissions ?? [],
        justification: trimmedJustification,
        recommendation,
        meta: enrichedMeta,
      })

      return routeResult
    } catch (err: any) {
      return Fail(`ADVANCE_POSSESSION_FAILED: ${err.message}`)
    }
  }
}
