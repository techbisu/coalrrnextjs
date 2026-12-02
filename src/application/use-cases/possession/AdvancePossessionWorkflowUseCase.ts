/**
 * src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts
 *
 * Clean Architecture Use Case: Advance Physical Possession Workflow Lifecycle (DEC-40).
 * Connects Module 5 (POSSESSION) to WorkflowSpineEngine.
 * Enforces geodesic boundary closure tolerance (<= 0.50m DEC-35/BR-45), GPS accuracy (<= 3.0m),
 * dual Form-IV signatures, and zero active encroachments (BR-47).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { MODULE_CODES, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { POSSESSION_STATES } from '@/core/workflow/flows/possession.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'
import type { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository'
import type { IEncroachmentRepository } from '@/modules/possession/interfaces/IEncroachmentRepository'
import { BoundaryDemarcationService } from '@/domain/services/possession/BoundaryDemarcationService'
import { isActiveEncroachmentStatus } from '@/shared/schemas/encroachment.schema'
import { normalizePossessionGeodesicPoints } from '@/modules/possession/workflow/possession.guards'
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

const CANONICAL_POSSESSION_STATES = new Set<string>(Object.values(POSSESSION_STATES))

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

      // 0. Reject legacy / non-canonical states (SOP §9 7-state machine only)
      if (!CANONICAL_POSSESSION_STATES.has(toState)) {
        return Fail(
          `INVALID_POSSESSION_STATE: "${toState}" is not a canonical 7-state POSSESSION status (${Array.from(CANONICAL_POSSESSION_STATES).join(', ')})`
        )
      }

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
        if (record?.status === POSSESSION_STATES.SIGNED_LOCKED) {
          return Fail(
            `POSSESSION_RECORD_IMMUTABLE: Record "${possessionId}" is already SIGNED_LOCKED and immutable (SOP §9.2)`
          )
        }
      }

      const recordPillars =
        Array.isArray(record?.pillars) && record.pillars.length > 0
          ? record.pillars
          : Array.isArray(record?.gps_trace) && record.gps_trace.length > 0
            ? record.gps_trace
            : null
      const resolvedPillars: PillarCoordinate[] =
        normalizePossessionGeodesicPoints(
          meta?.pillars !== undefined ? meta.pillars : recordPillars
        ) ?? []

      // 2. Gate GEOTAG_VERIFIED: Perimeter closure <= 0.50m (DEC-35/BR-45) and GPS accuracy <= 3.0m
      if (toState === POSSESSION_STATES.GEOTAG_VERIFIED) {
        if (
          record?.closure_error_meters != null &&
          Number(record.closure_error_meters) > BoundaryDemarcationService.MAX_CLOSURE_ERROR_METERS
        ) {
          return Fail(
            `CLOSURE_ERROR_EXCEEDED: Perimeter closure error ${record.closure_error_meters}m exceeds statutory 0.50m limit (DEC-35/BR-45)`
          )
        }

        if (meta?.pillars === undefined && record?.geofence_valid === false && !meta?.forceOverride) {
          return Fail(
            'GEOFENCE_INVALID: Possession record geofence_valid is false; re-capture boundary before geotag verification'
          )
        }

        if (this.possessionRepo || meta?.pillars !== undefined) {
          if (!resolvedPillars || resolvedPillars.length < 3) {
            return Fail(
              'NO_PILLARS_RECORDED: Demarcation requires at least 3 GPS boundary pillars to enclose a polygon boundary'
            )
          }

          const verification = BoundaryDemarcationService.verifyPillarSequence(resolvedPillars)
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
      }

      // 3. Gate SIGNED_LOCKED: Dual statutory signatures and zero active encroachments (BR-47)
      if (toState === POSSESSION_STATES.SIGNED_LOCKED) {
        // Resolve acquisition mode for mode-aware statutory gates
        const acqModeId = meta?.acq_mode_id != null ? Number(meta.acq_mode_id) : undefined;

        // A. Dual Statutory Signatures (Form-IV joint certificate: Mine Manager + Competent Authority / Collector)
        const collectorSigned =
          meta?.collector_signed ?? record?.collector_signed ?? false;
        const managerSigned =
          meta?.manager_signed ?? record?.manager_signed ?? false;

        if (!collectorSigned || !managerSigned) {
          return Fail(
            'DUAL_SIGNATURES_REQUIRED: Both Mine Manager and Competent Authority / District Collector signatures are required for Form-IV joint certificate'
          );
        }

        // B. Mode-aware statutory gates before SIGNED_LOCKED
        if (acqModeId === ACQ_MODE_ID.CBA) {
          const s11Notified =
            meta?.s11_notified === true || meta?.gazette_s11_ref != null;
          if (!s11Notified) {
            return Fail(
              'ERR_CBA_SECTION_11_NOT_NOTIFIED: CBA Section 11 gazette notification is mandatory before physical possession lock (M5 §11 gate)'
            );
          }
        }

        if (acqModeId === ACQ_MODE_ID.RFCTLARR) {
          const paymentRecorded =
            meta?.payment_recorded === true || meta?.paymentRecorded === true;
          if (!paymentRecorded) {
            return Fail(
              'ERR_RFCTLARR_PAYMENT_PREREQUISITE: RFCTLARR §38(1) requires compensation & R&R disbursement to be paid or deposited before physical possession (M8 Pillar 3 inversion)'
            );
          }
        }

        if (acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE) {
          const deedRegNo =
            meta?.deed_reg_no || record?.deed_reference || meta?.deedReference;
          if (!deedRegNo) {
            return Fail(
              'ERR_DP_DEED_REGISTRATION_REQUIRED: Direct Purchase requires registered sale deed reference (deed_reg_no) before possession lock'
            );
          }
          const sellerSigned =
            meta?.seller_signed === true || record?.seller_acknowledged === true;
          if (!sellerSigned) {
            return Fail(
              'ERR_DP_SELLER_SIGNED_REQUIRED: Direct Purchase requires seller acknowledgment/signature before possession lock'
            );
          }
        }

        // C. Zero Active Encroachments Check (BR-47)
        if (meta?.hasActiveEncroachments === true) {
          return Fail(
            'ENCROACHMENT_ACTIVE_BLOCKER: Active encroachments detected on land parcel. Eviction must be resolved before physical possession lock (BR-47)'
          );
        }

        if (this.encroachmentRepo && (record?.proposal_id || meta?.proposalId)) {
          const proposalId = record?.proposal_id ?? meta?.proposalId
          const encroachments = await this.encroachmentRepo.findByProposalId(proposalId)
          const activeList = encroachments.filter((e) =>
            isActiveEncroachmentStatus(e.eviction_status)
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
            initialState: POSSESSION_STATES.AWAITING_DISPATCH,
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

      const enrichedMeta: Record<string, any> = {
        ...meta,
      }
      if (resolvedPillars.length > 0 && enrichedMeta.pillars === undefined) {
        enrichedMeta.pillars = resolvedPillars
      }
      if (record?.proposal_id && !enrichedMeta.proposalId) {
        enrichedMeta.proposalId = record.proposal_id
      }
      if (record?.schedule_ids && !enrichedMeta.scheduleIds) {
        enrichedMeta.scheduleIds = record.schedule_ids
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
