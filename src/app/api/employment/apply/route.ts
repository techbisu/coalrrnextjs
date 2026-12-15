import { ok, badRequest, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { applyEmploymentUseCase } from '@/infrastructure/di/Container'

import { db } from '@/lib/db'
import { employmentConfig } from '@/core/config/employment.config'
import { hasFormAAttachmentForPool } from '@/modules/employment/workflow/employment.guards'

export async function POST(req: NextRequest) {
  const auth = await authorizeApi('employment.apply')
  if (!auth.success) return auth.response

  try {
    const body = await readJson<{ pool_id?: string }>(req)
    if (!body?.pool_id) return badRequest('pool_id is required')

    // 1. Fetch nominee pool to verify existence, statutory threshold, and strict project code
    const pool = await db.employment_nominee_pool.findUnique({
      where: { pool_id: body.pool_id },
      include: {
        nominee_pool_contribution: true,
      },
    })

    if (!pool) return badRequest('Nominee pool not found')

    // 2. Statutory threshold guard: require unlocked apply button and THRESHOLD_MET status
    const pooledAcreage = Number(pool.pooled_acreage || 0)
    const isThresholdMet =
      pool.status === employmentConfig.poolStatuses.THRESHOLD_MET &&
      pool.apply_button_unlocked === true

    if (!isThresholdMet && pooledAcreage < employmentConfig.minPoolAcreage) {
      return badRequest(
        `Nominee pool has not reached the 2.0000-acre threshold (current: ${pooledAcreage.toFixed(4)} ac, status: ${pool.status}). ` +
        `Employment application cannot be submitted until the threshold is met.`
      )
    }

    // 3. Strict fail-loud project resolution: pool must have a valid proj_cd in master.project
    const projCd = pool.proj_cd || ''
    if (!projCd) {
      return badRequest(
        `PROJECT_RESOLUTION_FAILED: Cannot establish project for nominee pool '${body.pool_id}'. ` +
        `Pool has no associated project code (proj_cd).`
      )
    }

    const project = await db.project.findUnique({
      where: { projCd },
    })
    if (!project) {
      return badRequest(`PROJECT_RESOLUTION_FAILED: Project '${projCd}' does not exist in master.project`)
    }

    // 4. Form-A signed copy must be uploaded before submitting Form-V (BR-FormA / BR-56)
    const hasFormA = await hasFormAAttachmentForPool(db, pool.pool_id)
    if (!hasFormA) {
      return badRequest(
        'Form-A signed copy must be uploaded to the nominee pool before submitting Form-V (BR-FormA)'
      )
    }

    // 5. Delegate to Clean Architecture Use Case
    const result = await applyEmploymentUseCase.execute({
      pool_id: body.pool_id,
      actor_id: auth.user.id.toString(),
    })

    if (result.isFailure) {
      return badRequest(result.error)
    }

    return ok(result.value, { status: 201 })
  } catch (e) {
    return serverError('Failed to create draft application', e instanceof Error ? e.message : String(e))
  }
}
