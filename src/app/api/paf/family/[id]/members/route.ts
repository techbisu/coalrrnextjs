import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { addPafMemberUseCase, getPafFamilyUseCase } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.VIEW)
    if (!auth.success) return auth.response

    const pafId = decodeURIComponent((await params).id)
    const result = await getPafFamilyUseCase.execute({ paf_id: pafId })
    if (result.isFailure) {
      if (result.error === 'paf.not_found') return NextResponse.json({ error: 'Not Found' }, { status: 404 })
      return NextResponse.json({ error: result.error }, { status: 400 })
    }

    return NextResponse.json(result.value.members)
  } catch (e: any) {
    const pafId = decodeURIComponent((await params).id)
    console.error(`[API] GET /api/paf/family/${pafId}/members error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
    if (!auth.success) return auth.response

    const pafId = decodeURIComponent((await params).id)
    const body = await req.json()
    const result = await addPafMemberUseCase.execute({
      ...body,
      paf_id: pafId,
      actor_user_id: String(auth.user.id),
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json(result.value, { status: 201 })
  } catch (e: any) {
    const pafId = decodeURIComponent((await params).id)
    console.error(`[API] POST /api/paf/family/${pafId}/members error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
