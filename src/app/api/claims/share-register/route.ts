import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { randomUUID } from 'crypto'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { populateShareRegisterUseCase, lockShareRegisterUseCase, shareRegisterRepository } from '@/infrastructure/di/modules/land.di'

/**
 * GET /api/claims/share-register
 * Query share register entries by proposal_id or return latest active proposals
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const proposal_id = searchParams.get('proposal_id')
    const search = searchParams.get('search')?.toLowerCase().trim() || ''

    const data = await shareRegisterRepository.getShareRegisterView(proposal_id || undefined, search)
    return ok(data)
  } catch (err: any) {
    console.error('[API /api/claims/share-register GET] Error:', err)
    return serverError('Failed to fetch share register', err?.message || String(err))
  }
}

/**
 * POST /api/claims/share-register
 * Actions: 'populate', 'add_entry', 'lock', 'delete'
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['claim.create', 'claim.edit', 'dashboard.view', '*'])
    if (!auth.success) return auth.response
    const user = auth.user
    const body = await readJson<any>(req)
    const { action, proposal_id } = body || {}

    if (!action) {
      return badRequest('Action is required')
    }

    // ═══ 1. ACTION: POPULATE FROM SCHEDULE ═══
    if (action === 'populate') {
      if (!proposal_id) return badRequest('proposal_id is required for populate')

      const proposal = await db.acq_proposal.findUnique({
        where: { proposal_id },
        select: { proposal_id: true, acq_mode_id: true, overall_status: true },
      })
      if (!proposal) return badRequest('Proposal not found')

      // R-1: Proposal Notification Gate (Contract C1 M2 -> M3)
      // Share register can only be populated once proposal is statutorily notified / deed executed
      const STATUTORY_POPULATE_STATES_BY_MODE: Record<number, string[]> = {
        [ACQ_MODE_ID.CBA]: [
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PUBLISHED,
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.PUBLISHED,
          'APPROVED',
        ],
        [ACQ_MODE_ID.RFCTLARR]: [
          WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED,
          WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.PUBLISHED,
          'APPROVED',
        ],
        [ACQ_MODE_ID.DIRECT_PURCHASE]: [
          WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
          'APPROVED',
        ],
        [ACQ_MODE_ID.GOVT_TRANSFER]: [
          WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
          'APPROVED',
        ],
        [ACQ_MODE_ID.LEASE_GOVT]: [
          WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
          'APPROVED',
        ],
        [ACQ_MODE_ID.FOREST_DIVERSION]: [
          WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
          'APPROVED',
        ],
      }

      const modeId = Number(proposal.acq_mode_id)
      const allowedStates = STATUTORY_POPULATE_STATES_BY_MODE[modeId]
      if (allowedStates && (!proposal.overall_status || !allowedStates.includes(proposal.overall_status))) {
        return badRequest(
          `Proposal status '${proposal.overall_status || 'UNKNOWN'}' is not statutorily notified for acquisition mode ${modeId}. Allowed states: ${allowedStates.join(', ')}`,
          {
            code: 'claims.proposal_not_statutorily_notified',
            current_status: proposal.overall_status,
            allowed_states: allowedStates,
          }
        )
      }

      const popResult = await populateShareRegisterUseCase.execute({
        proposal_id,
        actor: String(user.id || 'system'),
      })

      if (popResult.isFailure) {
        return badRequest(popResult.error as string)
      }

      const modeArchetype =
        modeId === ACQ_MODE_ID.DIRECT_PURCHASE
          ? 'Claim-First (Register remains empty until citizen deed submission)'
          : [ACQ_MODE_ID.GOVT_TRANSFER, ACQ_MODE_ID.LEASE_GOVT, ACQ_MODE_ID.FOREST_DIVERSION].includes(modeId as any)
          ? 'Auto-Claim (Government / Department holdings populated in PENDING_LOCK)'
          : 'Register-First (Surveyor RoR Khatian slices populated in UNCLAIMED)'

      return ok({
        success: true,
        message: `Successfully processed share register population: ${modeArchetype}.`,
        createdCount: popResult.value.created_count,
        totalEntries: popResult.value.total_entries,
        proposal_id: popResult.value.proposal_id,
        archetype: modeArchetype,
      })
    }

    // ═══ 2. ACTION: ADD ENTRY ═══
    if (action === 'add_entry') {
      const {
        schedule_id,
        plot_no,
        owner_name,
        pan_no,
        owner_type = 'CITIZEN',
        khatian_no,
        khatian_type,
        dept_code,
        share_acres,
      } = body

      if (!proposal_id || !owner_name) {
        return badRequest('proposal_id and owner_name are required')
      }

      try {
        const newEntry = await shareRegisterRepository.addEntry({
          proposal_id,
          schedule_id,
          owner_name,
          pan_no,
          owner_type,
          khatian_no,
          khatian_type,
          dept_code,
          share_acres: share_acres ? Number(share_acres) : undefined,
          actor: String(user.id || 'system'),
        })

        return ok({
          success: true,
          message: 'Share register entry added successfully',
          entry: newEntry,
        })
      } catch (err: any) {
        return badRequest(err.message || 'Failed to add share register entry')
      }
    }

    // ═══ 2b. ACTION: ADD BATCH ENTRIES (1 Plot → Multiple Khatians) ═══
    if (action === 'add_batch') {
      const { schedule_id, entries } = body

      if (!proposal_id || !schedule_id) {
        return badRequest('proposal_id and schedule_id are required for batch entry')
      }
      if (!Array.isArray(entries) || entries.length === 0) {
        return badRequest('entries array is required and must not be empty')
      }

      try {
        const result = await shareRegisterRepository.addBatchEntries({
          proposal_id,
          schedule_id,
          actor: String(user.id || 'system'),
          entries,
        })

        return ok({
          success: true,
          message: `${result.created} share register entries added successfully`,
          created: result.created,
          share_reg_ids: result.share_reg_ids,
        })
      } catch (err: any) {
        return badRequest(err.message || 'Failed to add batch share register entries')
      }
    }

    // ═══ 2c. ACTION: GET PLOT ALLOCATED AREA ═══
    if (action === 'get_plot_area') {
      const { schedule_id } = body
      if (!schedule_id) return badRequest('schedule_id is required')

      try {
        const areaData = await shareRegisterRepository.getPlotAllocatedArea(schedule_id)
        return ok(areaData)
      } catch (err: any) {
        return badRequest(err.message || 'Failed to get plot area data')
      }
    }

    // ═══ 3. ACTION: LOCK SHARE REGISTER ═══
    if (action === 'lock') {
      if (!proposal_id) return badRequest('proposal_id is required for lock')

      const result = await lockShareRegisterUseCase.execute({
        proposal_id,
        actor: String(user.id || 'system'),
      })

      if (result.isFailure) {
        return badRequest(result.error as string)
      }

      return ok({
        success: true,
        message: 'Share Register successfully LOCKED. Citizen claim submission window is now officially opened.',
        locked_ts: Number(result.value.locked_ts),
        lockedCount: result.value.locked_count,
        proposal_id: result.value.proposal_id,
      })
    }

    // ═══ 4. ACTION: DELETE ENTRY ═══
    if (action === 'delete') {
      const { share_reg_id } = body
      if (!share_reg_id) return badRequest('share_reg_id is required')

      const result = await shareRegisterRepository.deleteEntry(share_reg_id)
      if (!result.success) {
        return badRequest(result.error || 'Failed to delete share register entry')
      }

      return ok({ success: true, message: 'Share register entry deleted' })
    }

    return badRequest(`Unknown action: ${action}`)
  } catch (err: any) {
    console.error('[API /api/claims/share-register POST] Error:', err)
    return serverError('Failed to process share register action', err?.message || String(err))
  }
}
