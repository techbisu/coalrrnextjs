import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { removePafAssetUseCase } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string; assetId: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (auth.error) return auth.error

    const body = await req.json().catch(() => ({}))
    const result = await removePafAssetUseCase.execute({
      paf_id: (await params).id,
      asset_id: (await params).assetId,
      actor_user_id: String(auth.user.id),
      reason: body.reason,
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    console.error(`[API] DELETE /api/paf/family/${(await params).id}/assets/${(await params).assetId} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
