import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { registerPafCensusUseCase } from '@/infrastructure/di/Container'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { RegisterPafCensusSchema } from '@/shared/schemas/paf-census.schema'
import { db } from '@/lib/db'

export async function POST(req: Request) {
  try {
    const auth = await authorizeApi([PAF_PERMISSIONS.CREATE, PAF_PERMISSIONS.EDIT])
    if (!auth.success) return auth.response

    const body = await req.json()
    const parseResult = RegisterPafCensusSchema.safeParse(body)
    if (!parseResult.success) {
      return NextResponse.json(
        { error: 'validation.invalid_input', details: parseResult.error.format() },
        { status: 400 }
      )
    }

    const result = await registerPafCensusUseCase.execute({
      ...parseResult.data,
      actor_user_id: String(auth.user.id),
    })

    if (result.isFailure) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }

    return NextResponse.json({ data: result.value }, { status: 201 })
  } catch (error: any) {
    console.error('[API] POST /api/paf-census error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function GET(req: Request) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.VIEW)
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10))
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)))
    const proposalId = searchParams.get('proposal_id') || searchParams.get('proposalId')
    const projCd = searchParams.get('proj_cd') || searchParams.get('projCd')
    const search = searchParams.get('search')?.trim()
    const state = searchParams.get('state')

    const where: any = {
      superseded_by: null,
    }

    if (proposalId) {
      where.proposal_id = proposalId
    }
    if (projCd) {
      where.proj_cd = projCd
    }
    if (state) {
      where.census_state = state
    }
    if (search) {
      where.OR = [
        { family_head_name: { contains: search, mode: 'insensitive' } },
        { paf_id: { contains: search } },
        { pan_last4: { contains: search } },
      ]
    }

    const [total, items] = await Promise.all([
      db.paf_family.count({ where }),
      db.paf_family.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { entry_ts: 'desc' },
        include: {
          _count: {
            select: {
              paf_family_member: true,
              paf_asset: true,
            },
          },
          paf_card: {
            select: { card_id: true },
          },
        },
      }),
    ])

    const safeItems = items.map((row) => {
      // Defense in depth: PII sanitation
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { pan_hash, aadhaar_hash, ...safe } = row
      return {
        ...safe,
        members_count: row._count.paf_family_member,
        assets_count: row._count.paf_asset,
        cards_count: row.paf_card ? 1 : 0,
      }
    })

    return NextResponse.json({
      items: safeItems,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error: any) {
    console.error('[API] GET /api/paf-census error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
