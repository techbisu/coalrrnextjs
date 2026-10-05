import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { registerPafFamilyUseCase, listPafFamiliesUseCase } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { ListPafFamiliesQuerySchema } from '@/shared/schemas/paf.schema'

export async function POST(req: Request) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.CREATE)
    if (!auth.success) return auth.response

    const body = await req.json()
    const result = await registerPafFamilyUseCase.execute({
      ...body,
      actor_user_id: String(auth.user.id),
    })

    if (result.isFailure) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }

    return NextResponse.json({ data: result.value }, { status: 201 })
  } catch (e: any) {
    console.error('[API] POST /api/paf/family error:', e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function GET(req: Request) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.VIEW)
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const rawParams = Object.fromEntries(searchParams.entries())
    const parseResult = ListPafFamiliesQuerySchema.safeParse(rawParams)
    if (!parseResult.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parseResult.error.format() },
        { status: 400 }
      )
    }

    const result = await listPafFamiliesUseCase.execute(parseResult.data)

    if (result.isFailure) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }

    const safeItems = result.value.items.map((item: any) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { pan_hash, aadhaar_hash, ...safe } = item
      return safe
    })

    return NextResponse.json({
      ...result.value,
      items: safeItems,
    })
  } catch (e: any) {
    console.error('[API] GET /api/paf/family error:', e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
