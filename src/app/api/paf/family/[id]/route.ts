import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getPafFamilyUseCase, savePafDraftUseCase, removePafFamilyUseCase } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { resolvePafParam } from '@/modules/paf/services/PafIdParamResolver'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.VIEW)
    if (!auth.success) return auth.response

    const rawId = (await params).id
    const resolved = await resolvePafParam(rawId)
    if (resolved.isFailure) {
      return NextResponse.json({ error: resolved.error }, { status: 400 })
    }

    const pafId = resolved.value
    const result = await getPafFamilyUseCase.execute({ paf_id: pafId })
    if (result.isFailure) {
      if (result.error === 'paf.not_found') return NextResponse.json({ error: 'Not Found' }, { status: 404 })
      return NextResponse.json({ error: result.error }, { status: 400 })
    }

    // Sanitize PII: Ensure pan_hash and aadhaar_hash are never exposed in API responses (defense-in-depth)
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { pan_hash, aadhaar_hash, ...safeData } = (result.value as any)
    return NextResponse.json(safeData)
  } catch (e: any) {
    const rawId = (await params).id
    console.error(`[API] GET /api/paf/family/${rawId} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (!auth.success) return auth.response

    const rawId = (await params).id
    const resolved = await resolvePafParam(rawId)
    if (resolved.isFailure) {
      return NextResponse.json({ error: resolved.error }, { status: 400 })
    }

    const pafId = resolved.value
    const body = await req.json()
    const result = await savePafDraftUseCase.execute({
      ...body,
      paf_id: pafId,
      actor_user_id: String(auth.user.id),
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    const rawId = (await params).id
    console.error(`[API] PATCH /api/paf/family/${rawId} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (!auth.success) return auth.response

    const rawId = (await params).id
    const resolved = await resolvePafParam(rawId)
    if (resolved.isFailure) {
      return NextResponse.json({ error: resolved.error }, { status: 400 })
    }

    const pafId = resolved.value
    const body = await req.json().catch(() => ({}))
    const result = await removePafFamilyUseCase.execute({
      paf_id: pafId,
      actor_user_id: String(auth.user.id),
      reason: body.reason ?? '',
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    const rawId = (await params).id
    console.error(`[API] DELETE /api/paf/family/${rawId} error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
