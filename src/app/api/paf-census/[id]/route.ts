import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { resolvePafParam } from '@/modules/paf/services/PafIdParamResolver'
import { db } from '@/lib/db'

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
    const family = await db.paf_family.findUnique({
      where: { paf_id: pafId },
      include: {
        paf_family_member: {
          orderBy: { entry_ts: 'asc' },
        },
        paf_asset: {
          orderBy: { entry_ts: 'asc' },
        },
        paf_card: true,
        project: {
          select: {
            projCd: true,
            projNm: true,
          },
        },
      },
    })

    if (!family) {
      return NextResponse.json({ error: 'paf.not_found' }, { status: 404 })
    }

    // Sanitize PII
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { pan_hash, aadhaar_hash, ...safeFamily } = family

    const safeMembers = (family.paf_family_member || []).map((m) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { pan_hash: mPanHash, aadhaar_hash: mAadhaarHash, ...safeM } = m
      return safeM
    })

    return NextResponse.json({
      data: {
        ...safeFamily,
        members: safeMembers,
        assets: family.paf_asset || [],
        cards: family.paf_card ? [family.paf_card] : [],
      },
    })
  } catch (error: any) {
    const rawId = (await params).id
    console.error(`[API] GET /api/paf-census/${rawId} error:`, error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
