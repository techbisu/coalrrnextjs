import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getPafFamilyUseCase, savePafDraftUseCase, removePafFamilyUseCase } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.VIEW)
    if (auth.error) return auth.error

    const pafId = decodeURIComponent((await params).id)
    const result = await getPafFamilyUseCase.execute({ paf_id: pafId })
    if (result.isFailure) {
      if (result.error === 'paf.not_found') return NextResponse.json({ error: 'Not Found' }, { status: 404 })
      return NextResponse.json({ error: result.error }, { status: 400 })
    }

    return NextResponse.json(result.value)
  } catch (e: any) {
    const pafId = decodeURIComponent((await params).id)
    console.error(`[API] GET /api/paf/family/${pafId} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (auth.error) return auth.error

    const pafId = decodeURIComponent((await params).id)
    const body = await req.json()
    const result = await savePafDraftUseCase.execute({
      ...body,
      paf_id: pafId,
      actor_user_id: String(auth.user.id),
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    const pafId = decodeURIComponent((await params).id)
    console.error(`[API] PATCH /api/paf/family/${pafId} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (auth.error) return auth.error

    const pafId = decodeURIComponent((await params).id)
    const body = await req.json().catch(() => ({}))
    const result = await removePafFamilyUseCase.execute({
      paf_id: pafId,
      actor_user_id: String(auth.user.id),
      reason: body.reason ?? '',
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    console.error(`[API] DELETE /api/paf/family/${(await params).id} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
