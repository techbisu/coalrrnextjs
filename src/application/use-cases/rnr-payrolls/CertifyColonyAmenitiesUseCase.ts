/**
 * src/application/use-cases/rnr-payrolls/CertifyColonyAmenitiesUseCase.ts
 *
 * Clean Architecture Use Case: Certify civic amenities readiness on an ACTIVE
 * resettlement colony (sets rnr.colony.civic_amenities_certified = true),
 * unlocking Step 4 possession handover (`POSSESSION_GIVEN`).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import {
  hasAnyPermission,
  type AuthUserSubject,
} from '@/core/authorization/utils/auth-user-guards'
import { CertifyColonyAmenitiesSchema } from '@/shared/schemas/colony.schema'
import type {
  ColonyRecord,
  IColonyPlotRepository,
} from '@/modules/rnr-payrolls/interfaces/IColonyPlotRepository'

export const CERTIFY_COLONY_AMENITIES_PERMISSIONS = [
  'rnr.area_vet',
  'rnr.hq_vet',
  'rnr.assemble',
  'rnr.create',
  'workflow.approve',
] as const

export interface CertifyColonyAmenitiesRequest {
  colonyIdOrCode: string
  user: AuthUserSubject
  remarks?: string
  certificate_ref?: string
  proof_file_id?: string
}

export class CertifyColonyAmenitiesUseCase
  implements IUseCase<CertifyColonyAmenitiesRequest, ColonyRecord>
{
  constructor(
    private readonly colonyPlotRepo: Pick<
      IColonyPlotRepository,
      'findColonyByIdOrCode' | 'findColonyByCode' | 'certifyCivicAmenities'
    >
  ) {}

  async execute(
    request: CertifyColonyAmenitiesRequest
  ): Promise<Result<ColonyRecord>> {
    try {
      const { colonyIdOrCode, user, remarks, certificate_ref, proof_file_id } = request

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
          'ACTOR_REQUIRED: Valid numeric user ID is mandatory to certify colony civic amenities'
        )
      }

      // 1. Enforce operational role permission
      if (!hasAnyPermission(user, [...CERTIFY_COLONY_AMENITIES_PERMISSIONS])) {
        return Fail(
          'UNAUTHORIZED_PERMISSION: Actor lacks required operational permission to certify colony civic amenities'
        )
      }

      const parsed = CertifyColonyAmenitiesSchema.safeParse({
        remarks,
        certificate_ref,
        proof_file_id,
      })
      if (!parsed.success) {
        return Fail(
          `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
        )
      }

      const lookup = colonyIdOrCode.trim()
      if (!lookup) {
        return Fail('COLONY_CODE_REQUIRED: Colony ID or code is required')
      }

      const colony = this.colonyPlotRepo.findColonyByIdOrCode
        ? await this.colonyPlotRepo.findColonyByIdOrCode(lookup)
        : this.colonyPlotRepo.findColonyByCode
        ? await this.colonyPlotRepo.findColonyByCode(lookup)
        : null

      if (!colony) {
        return Fail(`COLONY_NOT_FOUND: Resettlement colony '${colonyIdOrCode}' not found`)
      }

      if (colony.status?.toUpperCase() !== 'ACTIVE') {
        return Fail(
          `COLONY_NOT_ACTIVE: Resettlement colony '${colony.colony_code}' must be ACTIVE before certifying civic amenities (current status: '${colony.status}')`
        )
      }

      if (!this.colonyPlotRepo.certifyCivicAmenities) {
        return Fail('REPOSITORY_UNSUPPORTED: certifyCivicAmenities is not implemented')
      }

      const updated = await this.colonyPlotRepo.certifyCivicAmenities({
        colonyIdOrCode: colony.colony_id || colony.colony_code,
        actor: String(user.id),
      })

      return Ok(updated)
    } catch (err: any) {
      return Fail(err?.message ?? String(err))
    }
  }
}
