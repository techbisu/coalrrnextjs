// GET /api/claims — list Form-I claims
// POST /api/claims — submit a new Form-I claim (wizard final submit; spec §1.2.2 Journey B)
import { ok, badRequest, serverError, readJson } from '../_lib'
import type { NextRequest } from 'next/server'
import { getClaimsUseCase, submitClaimUseCase } from '@/infrastructure/di/Container'

import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'

export async function GET() {
  try {
    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    const user = 'user' in auth ? auth.user : null

    const result = await getClaimsUseCase.execute()
    
    if (!result.isSuccess) {
      return serverError('Failed to load claims', result.error)
    }

    let claims = result.value || []

    // Privacy Scoping: If logged-in user is a Citizen (tenant_id === 'public'), return claims matching User ID entry_by or Aadhaar Hash / Mobile / Name!
    if (user && (user.tenant_id === 'public' || hasRole(user, 'citizen')) && !(isPrivileged(user) || hasRole(user, 'admin'))) {
      const userEmail = (user.email || '').toLowerCase().trim()
      const userName = (user.name || '').toLowerCase().trim()
      const userId = (user.id || '').toLowerCase().trim()
      const userMobile = (user.mobile || '').replace(/\D/g, '')
      const userAadhaarHash = ((user as any).pan_hash || '').toLowerCase().trim()

      claims = claims.filter((c: any) => {
        const entryBy = (c.entry_by || '').toLowerCase().trim()
        const claimantName = (c.claimant_name || '').toLowerCase().trim()
        const cMobile = (c.primary_mobile_no || '').replace(/\D/g, '')
        const citizenHash = (c.citizen_id_hash || '').toLowerCase().trim()

        const matchesEntryBy = entryBy && (entryBy === userId || entryBy === userEmail || entryBy.includes(userEmail) || userId.includes(entryBy))
        const matchesAadhaarHash = userAadhaarHash && citizenHash && (userAadhaarHash === citizenHash || citizenHash.includes(userAadhaarHash))
        const matchesMobile = cMobile && userMobile && cMobile === userMobile
        const matchesName = claimantName && userName && (claimantName === userName || claimantName.includes(userName) || userName.includes(claimantName))

        return matchesEntryBy || matchesAadhaarHash || matchesMobile || matchesName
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
