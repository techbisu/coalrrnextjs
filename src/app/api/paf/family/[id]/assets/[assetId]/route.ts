import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { removePafAssetUseCase, pafRepository } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string; assetId: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (!auth.success) return auth.response

    const pafId = decodeURIComponent((await params).id)
    const body = await req.json().catch(() => ({}))
    const result = await removePafAssetUseCase.execute({
      paf_id: pafId,
      asset_id: (await params).assetId,
      actor_user_id: String(auth.user.id),
      reason: body.reason,
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    const pafId = decodeURIComponent((await params).id)
    console.error(`[API] DELETE /api/paf/family/${pafId}/assets/${(await params).assetId} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; assetId: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (!auth.success) return auth.response

    const { assetId } = await params
    const body = await req.json()
    const justification = String(body.justification || '')

    const result = await pafRepository.updateAssetJustification(
      assetId,
      justification,
      String(auth.user.id)
    )

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    const resolved = await params
    console.error(`[API] PATCH /api/paf/family/${resolved.id}/assets/${resolved.assetId} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
