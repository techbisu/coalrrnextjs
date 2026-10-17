import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { verifyPafUseCase } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { PafCodeSchema } from '@/shared/schemas/paf-code.schema'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.VERIFY)
    if (!auth.success) return auth.response

    const rawId = (await params).id
    const parsed = PafCodeSchema.safeParse(rawId)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'validation.paf_code_checksum' },
        { status: 400 }
      )
    }

    const pafId = parsed.data
    const body = await req.json().catch(() => ({}))
    const result = await verifyPafUseCase.execute({
      paf_id: pafId,
      actor_user_id: String(auth.user.id),
      pan_verified: body.pan_verified,
      comments: body.comments,
    })

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 })
    return NextResponse.json(result.value ?? { success: true })
  } catch (e: any) {
    const rawId = (await params).id
    console.error(`[API] POST /api/paf/family/${rawId}/verify error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
