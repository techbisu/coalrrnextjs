// GET /api/claims/[id] — view claim details (spec §1.2.2)
// PATCH /api/claims/[id] — update a draft claim's wizard step state (spec §1.2.2)
// PUT /api/claims/[id] — full update for inline claim editing or signed Form-I upload
import { ok, badRequest, notFound, forbidden, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { updateDraftClaimUseCase, claimRepository } from '@/infrastructure/di/Container'
import { authorizeApi, isCitizenAuthUser } from '@/core/authorization/middleware/authorize'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { updateDraftClaimSchema } from '@/shared/schemas/claim.schema'
import { isCitizenClaimOwner, sanitizeClaimForCitizen } from '@/shared/utils/claim.utils'

type Ctx = { params: Promise<{ id: string }> }

function buildPanHashes(panHash?: string | null, panNumber?: string | null): string[] {
  const hashes = new Set<string>()
  if (panHash) hashes.add(panHash.toLowerCase().trim())
  if (panNumber) {
    const cleanPan = panNumber.trim().toUpperCase()
    const canonical = IdentityCryptoService.hashPAN(cleanPan)
    if (canonical) hashes.add(canonical.toLowerCase())
  }
  return Array.from(hashes)
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params
    if (!id) return badRequest('Claim ID is required')

    const auth = await authorizeApi(['claim.view', 'citizen.claims.view'], { allowCitizen: true })
    if (!auth.success) return auth.response

    const claim = await claimRepository.findById(id)
    if (!claim) return notFound('Claim not found')

    if (isCitizenAuthUser(auth.user)) {
      const panHashes = buildPanHashes(auth.user.pan_hash, auth.user.pan_number)
      const isOwner = isCitizenClaimOwner(claim, {
        id: auth.user.id,
        panHash: auth.user.pan_hash ?? null,
        panHashes,
        ownerId: auth.user.owner_id ?? null,
      })
      if (!isOwner) {
        return forbidden('Access denied to this claim')
      }
      return ok(sanitizeClaimForCitizen(claim, auth.user.pan_last4))
    }

    return ok(claim)
  } catch (e) {
    return serverError('Failed to fetch claim', e instanceof Error ? e.message : String(e))
  }
}

async function handleDraftUpdate(req: NextRequest, ctx: Ctx, fallbackErrorMsg: string) {
  try {
    const auth = await authorizeApi('claim.edit', { allowCitizen: true })
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    if (!id) return badRequest('Claim ID is required')

    const body = await readJson<unknown>(req)
    const parsed = updateDraftClaimSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const isCitizen = isCitizenAuthUser(auth.user)
    const panHashes = isCitizen
      ? buildPanHashes(auth.user.pan_hash, auth.user.pan_number)
      : undefined
    const result = await updateDraftClaimUseCase.execute({
      id,
      body: parsed.data,
      actor: {
        id: String(auth.user.id),
        isCitizen,
        panHash: auth.user.pan_hash ?? null,
        panHashes,
        ownerId: auth.user.owner_id ?? null,
      },
    })

    if (!result.isSuccess) {
      const errMsg = String(result.error)
      if (errMsg === 'Claim not found') return notFound(errMsg)
      if (errMsg.startsWith('Forbidden')) return forbidden(errMsg)
      return badRequest(errMsg)
    }

    return ok(result.value)
  } catch (e) {
    return serverError(fallbackErrorMsg, e instanceof Error ? e.message : String(e))
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  return handleDraftUpdate(req, ctx, 'Failed to save claim step')
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  return handleDraftUpdate(req, ctx, 'Failed to update claim')
}

