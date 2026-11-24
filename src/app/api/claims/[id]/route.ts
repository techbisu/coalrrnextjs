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

    if (citizen || (authUser && hasRole(authUser, 'citizen') && !isPrivileged(authUser))) {
      const rawBankAcct = (claim as any).bank_account_number || (claim as any).account_number || ''
      const rawPan = (claim as any).pan_number || (claim as any).panNumber || ''
      const panLast4 = (claim as any).pan_last4 || (rawPan ? rawPan.slice(-4) : (citizen?.pan_last4 || (authUser as any)?.pan_last4 || ''))
      const acctLast4 = rawBankAcct ? rawBankAcct.slice(-4) : ''

      const sanitized = {
        ...claim,
        pan_number_masked: panLast4 ? `•••• ${panLast4}` : ((claim as any).pan_number_masked || ''),
        account_number_mask: acctLast4 ? `•••• ${acctLast4}` : null,
        bank_account_number_mask: acctLast4 ? `•••• ${acctLast4}` : null,
      }
      delete (sanitized as any).pan_number
      delete (sanitized as any).panNumber
      delete (sanitized as any).bank_account_number
      delete (sanitized as any).account_number
      if (sanitized.meta && typeof sanitized.meta === 'string') {
        try {
          const metaObj = JSON.parse(sanitized.meta)
          if (metaObj.pan) {
            delete metaObj.pan
            sanitized.meta = JSON.stringify(metaObj)
          }
        } catch {}
      }
      return ok(sanitized)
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

