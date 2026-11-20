import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { removePafAssetUseCase, updatePafAssetUseCase, pafRepository } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { resolvePafParam } from '@/modules/paf/services/PafIdParamResolver'

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string; assetId: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (!auth.success) return auth.response

    const resolved = await params
    const resolvedId = await resolvePafParam(resolved.id)
    if (resolvedId.isFailure) {
      return NextResponse.json({ error: resolvedId.error }, { status: 400 })
    }

    const pafId = resolvedId.value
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
    const resolvedId = await resolvePafParam(resolved.id)
    if (resolvedId.isFailure) {
      return NextResponse.json({ error: resolvedId.error }, { status: 400 })
    }

    const pafId = resolvedId.value
    const body = await req.json()

    // If only justification is provided
    const bodyKeys = Object.keys(body).filter((k) => body[k] !== undefined)
    if (bodyKeys.length === 1 && bodyKeys[0] === 'justification') {
      const justRes = await pafRepository.updateAssetJustification(
        resolved.assetId,
        String(body.justification ?? ''),
        String(auth.user.id)
      )
      if (justRes.isFailure) return NextResponse.json({ error: justRes.error }, { status: 400 })
      return NextResponse.json({ success: true })
    }

    const result = await updatePafAssetUseCase.execute({
      paf_id: pafId,
      asset_id: resolved.assetId,
      patch: body,
      actor_user_id: String(auth.user.id),
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json(result.value ?? { success: true })
  } catch (e: any) {
    const resolved = await params
    console.error(`[API] PATCH /api/paf/family/${resolved.id}/assets/${resolved.assetId} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
