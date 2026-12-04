// GET /api/claims — list Form-I claims (dual-realm: citizen-scoped DB query vs staff registry)
// POST /api/claims — submit a new Form-I claim (wizard final submit; spec §1.2.2 Journey B)
import { ok, badRequest, serverError, readJson, unauthorized, forbidden } from '../_lib'
import type { NextRequest } from 'next/server'
import { getClaimsUseCase, submitClaimUseCase, claimRepository, Container } from '@/infrastructure/di/Container'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { authorizeApi, isCitizenAuthUser } from '@/core/authorization/middleware/authorize'
import { isPrivileged, hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { getCurrentUser } from '@/lib/auth'
import { submitClaimSchema } from '@/shared/schemas/claim.schema'
import { sanitizeClaimForCitizen } from '@/shared/utils/claim.utils'

export async function GET(_req: NextRequest) {
  try {
    const auth = await authorizeApi(
      ['claim.view', 'citizen.claims.view', 'dashboard.view', 'project.view', '*'],
      { allowCitizen: true }
    )
    if (!auth.success) return auth.response

    if (isCitizenAuthUser(auth.user)) {
      const citizenPanHash = String(auth.user.pan_hash || auth.user.aadhaar_hash || '')
        .toLowerCase()
        .trim()
      let citizenPlainPan = String(auth.user.pan_number || '')
        .trim()
        .toUpperCase()
      const citizenId = String(auth.user.id || '').trim()
      let citizenOwnerId = String(auth.user.owner_id || '').trim()

      if (citizenId && !citizenPlainPan && typeof claimRepository.findCitizenAccountById === 'function') {
        const acc = await claimRepository.findCitizenAccountById(citizenId)
        if (acc) {
          if (acc.owner_id && !citizenOwnerId) citizenOwnerId = acc.owner_id.trim()
          if (acc.pan_number_enc) {
            citizenPlainPan = (IdentityCryptoService.decrypt(acc.pan_number_enc) || '')
              .trim()
              .toUpperCase()
          }
        }
      }

      const allowedHashes = new Set<string>()
      if (citizenPanHash) allowedHashes.add(citizenPanHash)
      if (citizenPlainPan) {
        allowedHashes.add(citizenPlainPan.toLowerCase())
        const canonicalHash = IdentityCryptoService.hashPAN(citizenPlainPan)
        if (canonicalHash) allowedHashes.add(canonicalHash.toLowerCase())
      }

      const citizenClaims = await claimRepository.findByCitizen({
        pan_hash: citizenPanHash || null,
        pan_hashes: Array.from(allowedHashes),
        citizen_id: citizenId || null,
        owner_id: citizenOwnerId || null,
      })

      const fallbackPanLast4 =
        auth.user.pan_last4 || (citizenPlainPan ? citizenPlainPan.slice(-4) : null)

      const sanitized = (citizenClaims || []).map((c: any) =>
        sanitizeClaimForCitizen(c, fallbackPanLast4)
      )
      return ok(sanitized)
    }

    const result = await getClaimsUseCase.execute()
    if (!result.isSuccess) {
      return serverError('Failed to load claims', result.error)
    }

    return ok(result.value || [])
  } catch (e) {
    return serverError('Failed to load claims', e instanceof Error ? e.message : String(e))
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser().catch((err) => {
      console.warn('[POST /api/claims] Failed to resolve enterprise session:', err)
      return null
    })
    const { getCurrentCitizen } = await import('@/lib/citizen-auth')
    const citizen = user
      ? null
      : await getCurrentCitizen().catch((err) => {
          console.warn('[POST /api/claims] Failed to resolve citizen session:', err)
          return null
        })

    if (!user && !citizen) {
      return unauthorized('Authentication required to submit claim')
    }

    const body = await readJson<any>(req)

    let panNumber: string | undefined
    let claimant_name: string | undefined
    let pan_hash: string | undefined
    let actorId: string
    let onBehalfOf: any = undefined

    if (citizen) {
      // CITIZEN SESSION: Ignore body.panNumber / body.pan_number and body.claimant_name entirely
      // Derive strictly from authenticated citizen session
      actorId = String(citizen.id)
      claimant_name = citizen.full_name || citizen.name
      panNumber = citizen.pan_number || undefined
      pan_hash = citizen.pan_hash || (panNumber ? IdentityCryptoService.hashPAN(panNumber) || undefined : undefined)

      if (!panNumber && citizen.id && typeof claimRepository.findCitizenAccountById === 'function') {
        const acc = await claimRepository.findCitizenAccountById(citizen.id)
        if (acc?.pan_number_enc) {
          panNumber = (IdentityCryptoService.decrypt(acc.pan_number_enc) || '').trim().toUpperCase() || undefined
        }
        if (acc?.pan_hash) {
          pan_hash = acc.pan_hash
        }
      }
    } else {
      // STAFF SESSION: Submitting on behalf of a citizen
      // Require explicit staff permission (claim.create)
      if (!isPrivileged(user!) && !hasPermission(user!, 'claim.create')) {
        return forbidden('Staff user must possess claim.create permission to submit a claim on behalf of a citizen')
      }

      actorId = String(user!.id)
      panNumber = (body.panNumber || body.pan_number || '').trim().toUpperCase()
      if (!panNumber) {
        return badRequest('PAN number is required when submitting on behalf of a citizen')
      }
      claimant_name = (body.claimant_name || '').trim()
      if (!claimant_name) {
        return badRequest('Claimant name is required')
      }
      pan_hash = IdentityCryptoService.hashPAN(panNumber) || undefined

      onBehalfOf = {
        staff_id: user!.id,
        staff_name: user!.name,
        staff_email: user!.email,
        citizen_pan: panNumber,
      }

      // Explicit staff audit record
      try {
        await Container.auditService.logCustomAction({
          activity: `Staff ${user!.name || user!.id} submitted claim on behalf of citizen with PAN ${IdentityCryptoService.panLast4(panNumber) || panNumber}`,
          userId: user!.id,
        })
      } catch (auditErr) {
        console.warn('Staff on-behalf audit log failed:', auditErr)
      }
    }

    const parsed = submitClaimSchema.safeParse({
      ...body,
      entry_by: actorId,
      user_id: user?.id || citizen?.id,
      user_name: user?.name || citizen?.name || citizen?.full_name,
      user_email: user?.email,
      user_mobile: user?.mobile || citizen?.mobile,
      citizen_id: citizen?.id || body.citizen_id,
      owner_id: citizen?.owner_id || body.owner_id,
      claimant_name,
      panNumber,
      pan_hash,
      on_behalf_of: onBehalfOf,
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
