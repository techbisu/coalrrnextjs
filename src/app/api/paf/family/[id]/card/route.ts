import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { getPafFamilyUseCase, generatePafCardUseCase } from '@/infrastructure/di/Container'
import { pafRepository } from '@/infrastructure/di/modules/paf.di'
import { PafCardFormatter } from '@/modules/paf/services/PafCardFormatter'
import { PafCodeSchema } from '@/shared/schemas/paf-code.schema'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.VIEW)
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

    // 1. Fetch family record
    const familyResult = await getPafFamilyUseCase.execute({ paf_id: pafId })
    if (familyResult.isFailure) {
      if (familyResult.error === 'paf.not_found') {
        return NextResponse.json({ error: 'Not Found' }, { status: 404 })
      }
      return NextResponse.json({ error: familyResult.error }, { status: 400 })
    }

    const family = familyResult.value as any

    // 2. Fetch active card or auto-generate initial IDENTITY card
    let activeCard = await pafRepository.getActiveCard(pafId)
    if (!activeCard) {
      const genResult = await generatePafCardUseCase.execute({
        paf_id: pafId,
        version: family.census_state === 'LOCKED' ? 'FULL' : 'IDENTITY',
        actor_user_id: String(auth.user.id),
      })
      if (genResult.isSuccess) {
        activeCard = await pafRepository.getActiveCard(pafId)
      }
    }

    // 3. Format full digital card model
    const formattedCard = PafCardFormatter.formatCard(family, activeCard)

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
