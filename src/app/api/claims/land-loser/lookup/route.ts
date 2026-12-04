import { NextRequest, NextResponse } from 'next/server'
import { lookupLandLoserProfileUseCase } from '@/infrastructure/di/modules/land.di'
import { validateIdentifier } from '@/shared/schemas/land-loser-kyc.schema'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { badRequest, forbidden } from '@/app/api/_lib'

const ALLOWED_AUTH_TYPES = new Set(['pan', 'aadhaar', 'epic'])

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['claim.view', 'claim.create'], { allowCitizen: true })
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const rawAuthType = (searchParams.get('authType') || 'pan').trim().toLowerCase()
    if (!ALLOWED_AUTH_TYPES.has(rawAuthType)) {
      return badRequest('Invalid authType parameter')
    }
    const authType = rawAuthType as 'pan' | 'aadhaar' | 'epic'
    const rawIdentifier = searchParams.get('identifier') || ''

    if (auth.user.is_citizen === true && authType !== 'pan') {
      return forbidden('Citizens may only verify their own PAN identity')
    }

    if (!rawIdentifier) {
      return NextResponse.json({ exists: false })
    }

    const validation = validateIdentifier(authType, rawIdentifier)
    if (!validation.isValid) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }

    // Ownership scoping for verified citizens: may ONLY look up their own verified PAN
    if (auth.user.is_citizen === true) {
      const allowedPanHashes = new Set<string>()
      if (auth.user.pan_hash) {
        const normalized = auth.user.pan_hash.toLowerCase().trim()
        if (normalized) allowedPanHashes.add(normalized)
      }
      if (auth.user.pan_number) {
        const canonical = IdentityCryptoService.hashPAN(auth.user.pan_number.trim().toUpperCase())
        if (canonical) allowedPanHashes.add(canonical.toLowerCase().trim())
      }

      const requestedPanHash = IdentityCryptoService.hashPAN(validation.cleanValue)
        ?.toLowerCase()
        .trim()

      if (!requestedPanHash || !allowedPanHashes.has(requestedPanHash)) {
        return forbidden('Access denied: citizens may only look up their own verified PAN')
      }
    }

    const result = await lookupLandLoserProfileUseCase.execute({
      authType,
      identifier: validation.cleanValue,
    })
    if (result.isFailure) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }

    return NextResponse.json(result.value)
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lookup failed' }, { status: 500 })
  }
}
