import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import {
  populateShareRegisterUseCase,
  lockShareRegisterUseCase,
  shareRegisterRepository,
} from '@/infrastructure/di/Container'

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

      const result = await populateShareRegisterUseCase.execute({
        proposal_id,
        actor: String(user.id || 'system'),
      })

      if (result.isFailure) {
        return badRequest(result.error as string)
      }

      return ok({
        success: true,
        message: `Successfully populated ${result.value.created_count} share register entries from proposal schedules.`,
        createdCount: result.value.created_count,
        totalEntries: result.value.total_entries,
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
        dept_code,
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
          dept_code,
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
