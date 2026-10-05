// GET /api/claims — list Form-I claims
// POST /api/claims — submit a new Form-I claim (wizard final submit; spec §1.2.2 Journey B)
// Refreshed DI binding
import { ok, badRequest, serverError, readJson } from '../_lib'
import type { NextRequest } from 'next/server'
import { getClaimsUseCase, submitClaimUseCase } from '@/infrastructure/di/Container'

import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import crypto from 'crypto'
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

<<<<<<< HEAD
    // Ensure citizen_id, owner_id, entry_by, meta are always present
    if (claims.length > 0 && (!claims[0].citizen_id && !claims[0].meta)) {
      try {
        const claimIds = claims.map((c: any) => c.id)
        const rawDbClaims = await db.form_i_claim.findMany({
          where: { id: { in: claimIds } },
          select: { id: true, citizen_id: true, owner_id: true, entry_by: true, meta: true, bank_name: true, bank_branch: true, bank_account_number: true, bank_ifsc: true },
        })
        const rawMap = new Map(rawDbClaims.map((r: any) => [r.id, r]))
        claims = claims.map((c: any) => {
          const raw = rawMap.get(c.id)
          return {
            ...c,
            citizen_id: raw?.citizen_id || c.citizen_id || null,
            owner_id: raw?.owner_id || c.owner_id || null,
            entry_by: raw?.entry_by || c.entry_by || null,
            meta: raw?.meta || c.meta || null,
            bank_name: raw?.bank_name || c.bank_name || null,
            bank_branch: raw?.bank_branch || c.bank_branch || null,
            bank_account_number: raw?.bank_account_number || c.bank_account_number || null,
            bank_ifsc: raw?.bank_ifsc || c.bank_ifsc || null,
          }
        })
      } catch {}
    }

    // Privacy Scoping: If logged-in user is a Citizen (tenant_id === 'public' or citizen role)
    // Show only claims matching their PAN hash (both std and legacy), citizen_id, or owner_id.
    if (user && (user.tenant_id === 'public' || user.roles?.some((r: string) => r.toLowerCase().includes('citizen'))) && !user.roles?.some((r: string) => r.toLowerCase().includes('admin'))) {
=======
    // Privacy Scoping: If logged-in user is a Citizen (tenant_id === 'public'), return claims matching User ID entry_by or Aadhaar Hash / Mobile / Name!
    if (user && (user.tenant_id === 'public' || hasRole(user, 'citizen')) && !(isPrivileged(user) || hasRole(user, 'admin'))) {
      const userEmail = (user.email || '').toLowerCase().trim()
      const userName = (user.name || '').toLowerCase().trim()
>>>>>>> origin/biswajit
      const userId = (user.id || '').toLowerCase().trim()
      const userPanHash = (user.pan_hash || '').toLowerCase().trim()
      let userLegacyHash = ''
      let userPlainPan = (user.pan_number || '').trim().toUpperCase()
      let ownerId = (user.owner_id || '').toLowerCase().trim()

      try {
        const acc = await db.account.findUnique({
          where: { id: user.id },
          select: { id: true, owner_id: true, pan_hash: true, pan_number_enc: true },
        })
        if (acc) {
          if (acc.owner_id) ownerId = acc.owner_id.toLowerCase().trim()
          if (acc.pan_number_enc && !userPlainPan) {
            userPlainPan = IdentityCryptoService.decrypt(acc.pan_number_enc) || ''
          }
        }
      } catch {
        // fallback
      }

      if (userPlainPan) {
        userLegacyHash = crypto.createHash('sha256').update(`PAN:${userPlainPan}`).digest('hex').slice(0, 16).toLowerCase()
      }

      const allowedHashes = new Set<string>()
      if (userPanHash) allowedHashes.add(userPanHash)
      if (userLegacyHash) allowedHashes.add(userLegacyHash)
      if (userPlainPan) allowedHashes.add(userPlainPan.toLowerCase())

      claims = claims.filter((c: any) => {
        const cHash = (c.citizen_id_hash || '').toLowerCase().trim()
        const cEntryBy = (c.entry_by || '').toLowerCase().trim()
        const cCitizenId = (c.citizen_id || '').toLowerCase().trim()
        const cOwnerId = (c.owner_id || '').toLowerCase().trim()

        // 1. Primary: Matches PAN hash directly (legacy or std)
        if (cHash && allowedHashes.has(cHash)) return true

        // 2. Matches via meta JSON containing the PAN hash
        if (c.meta && typeof c.meta === 'string') {
          for (const h of allowedHashes) {
            if (c.meta.toLowerCase().includes(h)) return true
          }
        }

        // 3. Matches citizen account ID or entry_by
        if (userId && (cCitizenId === userId || cEntryBy === userId)) return true

        // 4. Matches owner_id
        if (ownerId && cOwnerId === ownerId) return true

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
    const { getCurrentCitizen } = await import('@/lib/citizen-auth')
    const citizen = user ? null : await getCurrentCitizen().catch(() => null)
    const body = await readJson<any>(req)

    const payload = {
      ...body,
      entry_by: citizen?.id || user?.id || user?.email || user?.mobile || user?.name || 'citizen',
      user_id: user?.id || citizen?.id,
      user_name: user?.name || citizen?.name || citizen?.full_name,
      user_email: user?.email,
      user_mobile: user?.mobile || citizen?.mobile,
      citizen_id: citizen?.id || body.citizen_id,
      owner_id: citizen?.owner_id || body.owner_id,
      claimant_name: body.claimant_name || citizen?.full_name || undefined,
      panNumber: body.panNumber || body.pan_number || citizen?.pan_number || undefined,
      pan_hash: citizen?.pan_hash || undefined,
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
