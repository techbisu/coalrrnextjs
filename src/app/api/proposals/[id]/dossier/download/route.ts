import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { badRequest, forbidden, notFound, serverError } from '@/app/api/_lib'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { db } from '@/lib/db'
import { sealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'

type Ctx = { params: Promise<{ id: string }> }

/**
 * GET /api/proposals/[id]/dossier/download
 *
 * Downloads the full dossier docket as a byte-carrying ZIP archive.
 *
 * Availability:
 *   - Available at ANY review/verification stage once the proposal moves past Drafting.
 *   - If an intact CR4 statutory seal exists (apex sanction / execution states), streams
 *     the certified sealed ZIP (manifest + SHA-256 digests).
 *   - If still in active verification (UnitVetting, AreaVetting, HqVetting), compiles
 *     a live working docket on the fly containing all current checklist submissions,
 *     generated forms, and uploaded attachments.
 *
 * Access Control:
 *   - Gated via canonical `authorizeApi('proposal.view')` + DB org scope check (BR-23).
 */
export async function GET(req: NextRequest, { params }: Ctx) {
  const auth = await authorizeApi('proposal.view')
  if (!auth.success) return auth.response

  const { id } = await params

  try {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: id },
      select: { proposal_id: true, proposal_no: true, area_cd: true, mine_cd: true, overall_status: true },
    })

    if (!proposal) return notFound(`Proposal ${id} not found`)

    // DB org scope verification (BR-23) — privileged users bypass
    if (!isPrivileged(auth.user)) {
      const { UserScopeService } = await import('@/core/authorization/services/UserScopeService')
      const scope = UserScopeService.buildEffectiveScope(
        await db.user_org_scope.findMany({ where: { user_id: Number(auth.user.id) } })
      )
      const inScope =
        scope.level === 'HQ' ||
        (scope.level === 'AREA' && scope.areaIds.includes(proposal.area_cd)) ||
        (scope.level === 'UNIT' && (scope.unitsByArea[proposal.area_cd] ?? []).includes(proposal.mine_cd))
      if (!inScope) {
        return forbidden(`Proposal ${id} (area ${proposal.area_cd}) is outside your org scope (${scope.level}).`)
      }
    }

    const result = await sealDossierUseCase.getOrCompileDossierZip({
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: id,
    })

    if (result.isFailure) {
      return badRequest(String(result.error))
    }

    const { buffer, fileName, isSealed } = result.value

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'X-Dossier-Sealed': isSealed ? 'true' : 'false',
        'Content-Length': String(buffer.length),
      },
    })
  } catch (e: any) {
    console.error('GET /api/proposals/[id]/dossier/download error:', e)
    return serverError('Failed to download dossier', e?.message)
  }
}
