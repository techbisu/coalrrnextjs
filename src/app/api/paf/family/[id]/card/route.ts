import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getPafFamilyUseCase, generatePafCardUseCase } from '@/infrastructure/di/Container'
import { pafRepository } from '@/infrastructure/di/modules/paf.di'
import { PafCardFormatter } from '@/modules/paf/services/PafCardFormatter'
import {
  generatePafCardDocketPdf,
  getPafCardPdfFilename,
} from '@/modules/paf/services/PafCardPdfGenerator'
import { PafCodeSchema } from '@/shared/schemas/paf-code.schema'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const url = new URL(req.url)
    const format = url.searchParams.get('format')

    // 1. Dual authentication gate: Citizen Session or Staff Permission
    const citizen = await getCurrentCitizen()
    let actorUserId = 'system'

    if (citizen) {
      actorUserId = `citizen:${citizen.id}`
    } else {
      const auth = await authorizeApi(PAF_PERMISSIONS.VIEW)
      if (!auth.success) return auth.response
      actorUserId = String(auth.user.id)
    }

    const rawId = (await params).id
    const parsed = PafCodeSchema.safeParse(rawId)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'validation.paf_code_checksum' },
        { status: 400 }
      )
    }

    const pafId = parsed.data

    // 2. Fetch family record
    const familyResult = await getPafFamilyUseCase.execute({ paf_id: pafId })
    if (familyResult.isFailure) {
      if (familyResult.error === 'paf.not_found') {
        return NextResponse.json({ error: 'Not Found' }, { status: 404 })
      }
      return NextResponse.json({ error: familyResult.error }, { status: 400 })
    }

    const family = familyResult.value as any

    // 3. Citizen Authorization Verification (Owner / Head / Member check)
    if (citizen) {
      const matchesHead =
        (family.pan_hash && family.pan_hash === citizen.pan_hash) ||
        (family.owner_id && family.owner_id === citizen.owner_id) ||
        (family.pan_last4 && family.pan_last4 === citizen.pan_last4)
      const matchesMember =
        Array.isArray(family.members) &&
        family.members.some(
          (m: any) =>
            (m.pan_hash && m.pan_hash === citizen.pan_hash) ||
            (m.owner_id && m.owner_id === citizen.owner_id)
        )

      if (!matchesHead && !matchesMember) {
        return NextResponse.json(
          { error: 'Forbidden: Access denied to this PAF family' },
          { status: 403 }
        )
      }
    }

    // 4. Fetch active card or auto-generate initial IDENTITY card
    let activeCard = await pafRepository.getActiveCard(pafId)
    if (!activeCard) {
      const genResult = await generatePafCardUseCase.execute({
        paf_id: pafId,
        version: family.census_state === 'LOCKED' ? 'FULL' : 'IDENTITY',
        actor_user_id: actorUserId,
      })
      if (genResult.isSuccess) {
        activeCard = await pafRepository.getActiveCard(pafId)
      }
    }

    // 5. Format full digital card model
    const formattedCard = PafCardFormatter.formatCard(family, activeCard)

    // 6. Direct binary PDF stream if ?format=pdf
    if (format === 'pdf') {
      const pdfBytes = await generatePafCardDocketPdf(formattedCard)
      const filename = getPafCardPdfFilename(formattedCard)
      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store, max-age=0',
        },
      })
    }

    return NextResponse.json({
      success: true,
      card: activeCard,
      formattedCard,
    })
  } catch (e: any) {
    const rawId = (await params).id
    console.error(`[API] GET /api/paf/family/${rawId}/card error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
