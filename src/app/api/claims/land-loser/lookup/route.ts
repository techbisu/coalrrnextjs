import { NextRequest, NextResponse } from 'next/server'
import { LookupLandLoserProfileUseCase } from '@/application/use-cases/land-acquisition/claims/LookupLandLoserProfileUseCase'
import { validateIdentifier } from '@/shared/schemas/land-loser-kyc.schema'
import { authorizeApi } from '@/core/authorization/middleware/authorize'

const lookupUseCase = new LookupLandLoserProfileUseCase()

export async function GET(req: NextRequest) {
  try {
    // KYC existence lookup — same claims-module permission array as POST /api/claims.
    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const authType = (searchParams.get('authType') || 'pan') as 'pan' | 'aadhaar' | 'epic'
    const rawIdentifier = searchParams.get('identifier') || ''

    if (!rawIdentifier) {
      return NextResponse.json({ exists: false })
    }

    const validation = validateIdentifier(authType, rawIdentifier)
    if (!validation.isValid) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }

    const result = await lookupUseCase.execute({ authType, identifier: validation.cleanValue })
    if (result.isFailure) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }

    return NextResponse.json(result.value)
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lookup failed' }, { status: 500 })
  }
}

