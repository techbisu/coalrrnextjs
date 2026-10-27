import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { removePafAssetUseCase, pafRepository } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { PafCodeSchema } from '@/shared/schemas/paf-code.schema'

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string; assetId: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (!auth.success) return auth.response

    const resolved = await params
    const parsed = PafCodeSchema.safeParse(resolved.id)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'validation.paf_code_checksum' },
        { status: 400 }
      )
    }

    const pafId = parsed.data
    const body = await req.json().catch(() => ({}))
    const result = await removePafAssetUseCase.execute({
      paf_id: pafId,
      asset_id: resolved.assetId,
      actor_user_id: String(auth.user.id),
      reason: body.reason,
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    const resolved = await params
    console.error(`[API] DELETE /api/paf/family/${resolved.id}/assets/${resolved.assetId} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; assetId: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (!auth.success) return auth.response

    const resolved = await params
    const parsed = PafCodeSchema.safeParse(resolved.id)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'validation.paf_code_checksum' },
        { status: 400 }
      )
    }

    const body = await req.json()
    const justification = String(body.justification || '')

    const result = await pafRepository.updateAssetJustification(
      resolved.assetId,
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
