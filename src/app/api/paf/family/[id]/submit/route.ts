import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { submitPafForVerificationUseCase } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT) // Requires edit permission
    if (!auth.success) return auth.response

    const pafId = decodeURIComponent((await params).id)
    const body = await req.json().catch(() => ({}))
    const result = await submitPafForVerificationUseCase.execute({
      paf_id: pafId,
      actor_user_id: String(auth.user.id),
      comments: body.comments,
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json(result.value)
  } catch (e: any) {
    const pafId = decodeURIComponent((await params).id)
    console.error(`[API] POST /api/paf/family/${pafId}/submit error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
