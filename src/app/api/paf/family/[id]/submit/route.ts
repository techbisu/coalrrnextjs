import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { submitPafForVerificationUseCase } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { resolvePafParam } from '@/modules/paf/services/PafIdParamResolver'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT) // Requires edit permission
    if (!auth.success) return auth.response

    const rawId = (await params).id
    const resolved = await resolvePafParam(rawId)
    if (resolved.isFailure) {
      return NextResponse.json({ error: resolved.error }, { status: 400 })
    }

    const pafId = resolved.value
    const body = await req.json().catch(() => ({}))
    const result = await submitPafForVerificationUseCase.execute({
      paf_id: pafId,
      actor_user_id: String(auth.user.id),
      comments: body.comments,
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json(result.value)
  } catch (e: any) {
    const rawId = (await params).id
    console.error(`[API] POST /api/paf/family/${rawId}/submit error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
