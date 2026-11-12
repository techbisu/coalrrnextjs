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
import { getCurrentUser } from '@/lib/auth'
import { submitClaimSchema } from '@/shared/schemas/claim.schema'

export async function GET(req: NextRequest) {
  try {
    const { getCurrentCitizen } = await import('@/lib/citizen-auth')
    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = await getCurrentUser().catch(() => null)
    const referer = req.headers.get('referer') || ''
    const isCitizenPortal = referer.includes('/citizen')

    // Authorize API access
    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    if (!auth.success) return auth.response

    const result = await getClaimsUseCase.execute()
    if (!result.isSuccess) {
      return serverError('Failed to load claims', result.error)
    }

    let claims = result.value || []

    // Ensure citizen_id, owner_id, entry_by, meta are always present
    if (claims.length > 0) {
      try {
        const claimIds = claims.map((c: any) => c.id)
        const rawDbClaims = await db.form_i_claim.findMany({
          where: { id: { in: claimIds } },
          select: { id: true, citizen_id: true, owner_id: true, entry_by: true, meta: true, citizen_id_hash: true, bank_name: true, bank_branch: true, bank_account_number: true, bank_ifsc: true, photo_doc_id: true },
        })
        const photoFiles = await db.file_attachment.findMany({
          where: {
            entity_id: { in: claimIds },
            module: 'LAND_LOSER_PHOTO',
          },
          select: { entity_id: true, file_id: true },
        })
        const photoMap = new Map(photoFiles.map((pf) => [pf.entity_id, pf.file_id]))
        const rawMap = new Map(rawDbClaims.map((r: any) => [r.id, r]))
        claims = claims.map((c: any) => {
          const raw = rawMap.get(c.id)
          return {
            ...c,
            citizen_id: raw?.citizen_id || c.citizen_id || null,
            owner_id: raw?.owner_id || c.owner_id || null,
            entry_by: raw?.entry_by || c.entry_by || null,
            meta: raw?.meta || c.meta || null,
            citizen_id_hash: raw?.citizen_id_hash || c.citizen_id_hash || null,
            photo_doc_id: c.photo_doc_id || raw?.photo_doc_id || photoMap.get(c.id) || null,
            bank_name: raw?.bank_name || c.bank_name || null,
            bank_branch: raw?.bank_branch || c.bank_branch || null,
            bank_account_number: raw?.bank_account_number || c.bank_account_number || null,
            bank_ifsc: raw?.bank_ifsc || c.bank_ifsc || null,
          }
        })
      } catch {}
    }

    // Determine if request is in Citizen context vs Enterprise Admin context
    const isCitizenContext = isCitizenPortal || Boolean(citizen && (!empUser || !isPrivileged(empUser)))
    const activeCitizen = citizen || (auth.user && (auth.user.tenant_id === 'public' || hasRole(auth.user, 'citizen')) ? auth.user : null)

    if (isCitizenContext && activeCitizen) {
      const citizenPanHash = (((activeCitizen as any).pan_hash || (activeCitizen as any).aadhaar_hash || '') as string).toLowerCase().trim()
      let citizenPlainPan = (((activeCitizen as any).pan_number || '') as string).trim().toUpperCase()
      const citizenId = (activeCitizen.id || '').toLowerCase().trim()
      let citizenOwnerId = ((activeCitizen as any).owner_id || '').toLowerCase().trim()

      try {
        const acc = await db.account.findUnique({
          where: { id: activeCitizen.id },
          select: { id: true, owner_id: true, pan_hash: true, pan_number_enc: true },
        })
        if (acc) {
          if (acc.owner_id) citizenOwnerId = acc.owner_id.toLowerCase().trim()
          if (acc.pan_number_enc && !citizenPlainPan) {
            citizenPlainPan = (IdentityCryptoService.decrypt(acc.pan_number_enc) || '').trim().toUpperCase()
          }
        }
      } catch {}

      const allowedHashes = new Set<string>()
      if (citizenPanHash) allowedHashes.add(citizenPanHash)
      if (citizenPlainPan) {
        allowedHashes.add(citizenPlainPan.toLowerCase())
        const canonicalHash = IdentityCryptoService.hashPAN(citizenPlainPan)
        if (canonicalHash) allowedHashes.add(canonicalHash.toLowerCase())

      }

      // Filter STRICTLY by citizen identity: only claims belonging to this citizen account
      claims = claims.filter((c: any) => {
        const cHash = (c.citizen_id_hash || '').toLowerCase().trim()
        const cEntryBy = (c.entry_by || '').toLowerCase().trim()
        const cCitizenId = (c.citizen_id || '').toLowerCase().trim()
        const cOwnerId = (c.owner_id || '').toLowerCase().trim()

        // 1. Primary: matches PAN hash directly
        if (cHash && allowedHashes.has(cHash)) return true

        // 2. Matches via meta JSON containing the PAN or PAN hash
        if (c.meta && typeof c.meta === 'string') {
          const metaLower = c.meta.toLowerCase()
          for (const h of allowedHashes) {
            if (metaLower.includes(h)) return true
          }
        }

        // 3. Matches citizen account ID or entry_by
        if (citizenId && (cCitizenId === citizenId || cEntryBy === citizenId)) return true

        // 4. Matches owner_id
        if (citizenOwnerId && cOwnerId && cOwnerId === citizenOwnerId) return true

        return false
      })
    } else {
      // Enterprise context: check if non-privileged non-admin user needs scoping
      const user = auth.user
      if (user && !isPrivileged(user) && !hasRole(user, 'admin') && (user.tenant_id === 'public' || hasRole(user, 'citizen'))) {
        const userId = (user.id || '').toLowerCase().trim()
        const userPanHash = ((user as any).pan_hash || '').toLowerCase().trim()
        claims = claims.filter((c: any) => {
          const cHash = (c.citizen_id_hash || '').toLowerCase().trim()
          const cCitizenId = (c.citizen_id || '').toLowerCase().trim()
          const cEntryBy = (c.entry_by || '').toLowerCase().trim()
          if (userPanHash && cHash === userPanHash) return true
          if (userId && (cCitizenId === userId || cEntryBy === userId)) return true
          return false
        })
      }
      // Admins and privileged staff see all claims
    }

    return ok(claims)
  } catch (e) {
    return serverError('Failed to load claims', e instanceof Error ? e.message : String(e))
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser()
    const { getCurrentCitizen } = await import('@/lib/citizen-auth')
    const citizen = user ? null : await getCurrentCitizen().catch(() => null)
    const body = await readJson<any>(req)

    const actorId = String(citizen?.id || user?.id || 'citizen')

    const parsed = submitClaimSchema.safeParse({
      ...body,
      entry_by: actorId,
      user_id: user?.id || citizen?.id,
      user_name: user?.name || citizen?.name || citizen?.full_name,
      user_email: user?.email,
      user_mobile: user?.mobile || citizen?.mobile,
      citizen_id: citizen?.id || body.citizen_id,
      owner_id: citizen?.owner_id || body.owner_id,
      claimant_name: body.claimant_name || citizen?.full_name || undefined,
      panNumber: body.panNumber || body.pan_number || citizen?.pan_number || undefined,
      pan_hash: citizen?.pan_hash || undefined,
    })

    if (!parsed.success) {
      return badRequest(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const result = await submitClaimUseCase.execute(parsed.data)

    if (!result.isSuccess) {
      return badRequest(String(result.error))
    }

    return ok(result.value, { status: 201 })
  } catch (e) {
    return serverError('Failed to submit claim', e instanceof Error ? e.message : String(e))
  }
}
