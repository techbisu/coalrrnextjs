import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { verifyPafUseCase } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.VERIFY)
    if (auth.error) return auth.error

    const body = await req.json().catch(() => ({}))
    const result = await verifyPafUseCase.execute({
      paf_id: (await params).id,
      actor_user_id: String(auth.user.id),
      pan_verified: body.pan_verified,
      comments: body.comments,
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json(result.value)
  } catch (e: any) {
    console.error(`[API] POST /api/paf/family/${(await params).id}/verify error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
