import { NextRequest, NextResponse } from 'next/server'
import { issueEvictionNoticeUseCase } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function POST(req: NextRequest, ctx: RouteContext) {
  try {
    const auth = await authorizeApi([
      'possession.dispatch',
      'possession.admin',
      'possession.edit',
      'possession.view',
    ])
    if (!auth.success) {
      return auth.response
    }

    const { id } = await ctx.params
    const body = await req.json()

    const result = await issueEvictionNoticeUseCase.execute({
      encroachment_id: id,
      ...body,
    })

    if (!result.isSuccess) {
      return NextResponse.json(
        { error: result.error.message, code: result.error.code, details: result.error.details },
        { status: 400 }
      )
    }

    return NextResponse.json({ data: result.value }, { status: 200 })
  } catch (error: any) {
    console.error('[POST /api/possession/encroachments/[id]/notice Error]:', error)
    return NextResponse.json(
      { error: 'Internal server error while issuing eviction notice' },
      { status: 500 }
    )
  }
}
