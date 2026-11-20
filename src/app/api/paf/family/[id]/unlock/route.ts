import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { resolvePafParam } from '@/modules/paf/services/PafIdParamResolver'
import { pafRepository } from '@/infrastructure/di/Container'
import { pafWorkflowService } from '@/modules/paf/services/PafWorkflowService'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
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
    const reason = body.reason || body.comments || 'Reverted to Field Survey for census amendment'

    const family = await pafRepository.findById(pafId)
    if (!family) return NextResponse.json({ error: 'paf.not_found' }, { status: 404 })

    if (family.census_state !== 'LOCKED') {
      return NextResponse.json(
        { error: 'paf.not_locked', message: 'Only locked census records can be unlocked for amendment' },
        { status: 400 }
      )
    }

    // Advance workflow spine and update domain state
    await pafWorkflowService.unlockPafForAmendment(pafId, String(auth.user.id), reason)
    await pafRepository.updateCensusState(pafId, 'FIELDSURVEY', String(auth.user.id))

    return NextResponse.json({ success: true, census_state: 'FIELDSURVEY' })
  } catch (e: any) {
    const rawId = (await params).id
    console.error(`[API] POST /api/paf/family/${rawId}/unlock error:`, e)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
