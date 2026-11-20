import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { removePafMemberUseCase, updatePafMemberUseCase } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { resolvePafParam } from '@/modules/paf/services/PafIdParamResolver'

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string; memberId: string }> }
) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (!auth.success) return auth.response

    const resolved = await params
    const resolvedId = await resolvePafParam(resolved.id)
    if (resolvedId.isFailure) {
      return NextResponse.json({ error: resolvedId.error }, { status: 400 })
    }

    const pafId = resolvedId.value
    const result = await removePafMemberUseCase.execute({
      paf_id: pafId,
      member_id: resolved.memberId,
      actor_user_id: String(auth.user.id),
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    const resolved = await params
    console.error(`[API] DELETE /api/paf/family/${resolved.id}/members/${resolved.memberId} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; memberId: string }> }
) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (!auth.success) return auth.response

    const resolved = await params
    const resolvedId = await resolvePafParam(resolved.id)
    if (resolvedId.isFailure) {
      return NextResponse.json({ error: resolvedId.error }, { status: 400 })
    }

    const pafId = resolvedId.value
    const body = await req.json()
    const result = await updatePafMemberUseCase.execute({
      paf_id: pafId,
      member_id: resolved.memberId,
      patch: body,
      actor_user_id: String(auth.user.id),
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json(result.value)
  } catch (e: any) {
    const resolved = await params
    console.error(`[API] PATCH /api/paf/family/${resolved.id}/members/${resolved.memberId} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
