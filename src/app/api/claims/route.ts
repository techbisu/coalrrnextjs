// GET /api/claims — list Form-I claims
// POST /api/claims — submit a new Form-I claim (wizard final submit; spec §1.2.2 Journey B)
import { ok, badRequest, serverError, readJson } from '../_lib'
import type { NextRequest } from 'next/server'
import { getClaimsUseCase, submitClaimUseCase } from '@/infrastructure/di/Container'
import { db } from '@/lib/db'

import { authorizeApi } from '@/core/authorization/middleware/authorize'

export async function GET() {
  try {
    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    if ('error' in auth) return auth.error
    const user = auth.user

    const result = await getClaimsUseCase.execute()
    
    if (!result.isSuccess) {
      return serverError('Failed to load claims', result.error)
    }

    let claims = result.value || []

    // Privacy Scoping: If logged-in user is a Citizen (tenant_id === 'public' or role includes citizen),
    // show ONLY their own claims matching citizen_id / owner_id / pan_hash / entry_by.
    // For ECL Official Login (tenant_id !== 'public' or admin/officer roles), return ALL claims.
    const isCitizen = Boolean(
      user &&
      (user.tenant_id === 'public' || user.roles?.some((r: string) => r.toLowerCase().includes('citizen'))) &&
      !user.roles?.some((r: string) => r.toLowerCase().includes('admin'))
    )

    if (isCitizen) {
      const citizenId = (user.id || '').trim()
      let citizenOwnerId: string | null = null
      let citizenPanHash: string | null = null

      if (citizenId) {
        const citizenAcc = await db.citizen_account.findUnique({
          where: { id: citizenId },
          select: { id: true, owner_id: true, pan_hash: true },
        })
        if (citizenAcc) {
          citizenOwnerId = citizenAcc.owner_id
          citizenPanHash = citizenAcc.pan_hash
        }
      }

      claims = claims.filter((c: any) => {
        // 1. Primary: matches citizen_id directly
        if (citizenId && c.citizen_id && c.citizen_id === citizenId) return true
        // 2. Matches entry_by if it was saved with citizen account id
        if (citizenId && c.entry_by && c.entry_by === citizenId) return true
        // 3. Matches linked owner_id
        if (citizenOwnerId && c.owner_id && c.owner_id === citizenOwnerId) return true
        // 4. Matches pan_hash / citizen_id_hash
        if (citizenPanHash && c.citizen_id_hash && c.citizen_id_hash === citizenPanHash) return true

        return false
      })
    }

    return ok(claims)
  } catch (e) {
    return serverError('Failed to load claims', e instanceof Error ? e.message : String(e))
  }
}

import { getCurrentUser } from '@/lib/auth'

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser()
    const body = await readJson<any>(req)

    const payload = {
      ...body,
      entry_by: user?.id || user?.email || user?.mobile || user?.name || 'citizen',
      user_id: user?.id,
      user_name: user?.name,
      user_email: user?.email,
      user_mobile: user?.mobile,
    }

    const result = await submitClaimUseCase.execute(payload)

    if (!result.isSuccess) {
      return badRequest(String(result.error))
    }

    return ok(result.value, { status: 201 })
  } catch (e) {
    return serverError('Failed to submit claim', e instanceof Error ? e.message : String(e))
  }
}
