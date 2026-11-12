import { NextRequest, NextResponse } from 'next/server'
import { issueEvictionNoticeUseCase } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { IssueEvictionNoticeSchema } from '@/shared/schemas/encroachment.schema'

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

    // Body-safeParse
    const body = await req.json()
    const parsed = IssueEvictionNoticeSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request body', details: parsed.error.issues },
        { status: 400 }
      )
    }

    const result = await issueEvictionNoticeUseCase.execute({
      encroachment_id: id,
      ...parsed.data,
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
