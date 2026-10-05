// GET /api/claims/[id] — view claim details (spec §1.2.2)
// PATCH /api/claims/[id] — update a draft claim's wizard step state (spec §1.2.2)
// PUT /api/claims/[id] — full update for inline claim editing
import { ok, badRequest, notFound, forbidden, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { updateDraftClaimUseCase, claimRepository } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { hasRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params
    if (!id) return badRequest('Claim ID is required')

    const citizen = await getCurrentCitizen()
    let authUser: any = null

    if (!citizen) {
      const auth = await authorizeApi('claim.view')
      if (!auth.success) return auth.response
      authUser = auth.user
    }

    const claim = await claimRepository.findById(id)
    if (!claim) return notFound('Claim not found')

    if (citizen) {
      const matchesCitizen =
        (claim.citizen_id_hash && claim.citizen_id_hash === citizen.pan_hash) ||
        (claim.entry_by && claim.entry_by === citizen.id)
      if (!matchesCitizen) {
        return forbidden('Access denied to this claim')
      }
    } else if (authUser && hasRole(authUser, 'citizen') && !isPrivileged(authUser)) {
      const matchesUser =
        (claim.entry_by && (claim.entry_by === authUser.id || claim.entry_by === authUser.email)) ||
        (claim.citizen_id_hash && authUser.pan_hash && claim.citizen_id_hash === authUser.pan_hash)
      if (!matchesUser) {
        return forbidden('Access denied to this claim')
      }
    }

    return ok(claim)
  } catch (e) {
    return serverError('Failed to fetch claim', e instanceof Error ? e.message : String(e))
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('claim.edit')
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    const body = await readJson<any>(req)

    const result = await updateDraftClaimUseCase.execute({ id, body: body || {} })

    if (!result.isSuccess) {
      const errMsg = String(result.error)
      if (errMsg === 'Claim not found') return notFound(errMsg)
      return badRequest(errMsg)
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to save claim step', e instanceof Error ? e.message : String(e))
  }
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('claim.edit')
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    const body = await readJson<any>(req)

    const result = await updateDraftClaimUseCase.execute({ id, body: body || {} })

    if (!result.isSuccess) {
      const errMsg = String(result.error)
      if (errMsg === 'Claim not found') return notFound(errMsg)
      return badRequest(errMsg)
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to update claim', e instanceof Error ? e.message : String(e))
  }
}

