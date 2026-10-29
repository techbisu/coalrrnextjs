import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { checkPanDuplicateUseCase } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { enterpriseRateLimiter, getClientIdentifier } from '@/infrastructure/security'
import { PanCheckRequestSchema } from '@/shared/schemas/paf.schema'

export async function POST(req: Request) {
  try {
    const clientId = getClientIdentifier(req)
    const rateLimit = enterpriseRateLimiter.check(clientId)
    
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too Many Requests' },
        {
          status: 429,
          headers: {
            'X-RateLimit-Limit': '100', // adjust as needed
            'X-RateLimit-Remaining': '0',
            'X-RateLimit-Reset': new Date(rateLimit.resetAt).toISOString(),
            'Retry-After': Math.ceil((rateLimit.resetAt - Date.now()) / 1000).toString(),
          }
        }
      )
    }

    const auth = await authorizeApi(PAF_PERMISSIONS.CREATE)
    if (!auth.success) return auth.response

    const body = await req.json()
    const parsed = PanCheckRequestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'validation.invalid_input' }, { status: 400 })
    }

    const result = await checkPanDuplicateUseCase.execute({
      pan: parsed.data.pan,
      proposal_id: parsed.data.proposal_id,
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json(result.value)
  } catch (e: any) {
    console.error(`[API] POST /api/paf/pan/check error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
