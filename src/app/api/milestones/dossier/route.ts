import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { badRequest, forbidden, notFound, serverError } from '@/app/api/_lib'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { db } from '@/lib/db'
import { sealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'

/**
 * 1-Click Milestone Dossier Docket Download Endpoint
 * GET /api/milestones/dossier?entityType=...&entityId=...&milestoneCode=...
 *
 * Provides physical dispatchers and legal scrutinizers with a certified, bundled
 * statutory docket (ZIP containing proposal sheet, plot schedule, Form-XVI/Form-VII
 * certificates, and boundary documents) prior to external milestone dispatch.
 */
export async function GET(req: NextRequest) {
  // 1. Authorize access
  const auth = await authorizeApi(['proposal.view', 'workflow.view'])
  if (!auth.success) return auth.response

  try {
    const searchParams = req.nextUrl.searchParams
    const entityId = searchParams.get('entityId')
    const rawEntityType = searchParams.get('entityType') || CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
    const milestoneCode = searchParams.get('milestoneCode') || undefined

    if (!entityId) {
      return badRequest('Query parameter "entityId" is required')
    }

    const canonicalEntityType =
      rawEntityType === 'proposal' || rawEntityType === 'acq_proposal'
        ? CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
        : rawEntityType

    // 2. Org-scoping for land acquisition proposals
    if (canonicalEntityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE) {
      const proposal = await db.acq_proposal.findUnique({
        where: { proposal_id: entityId },
        select: { area_cd: true, mine_cd: true },
      })
      if (!proposal) {
        return notFound(`Proposal ${entityId} not found`)
      }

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
          return forbidden(`Record ${entityId} is outside your organization scope (${scope.level}).`)
        }
      }
    }

    // 3. Compile or retrieve dossier ZIP bundle
    const result = await sealDossierUseCase.getOrCompileDossierZip({
      entityType: canonicalEntityType,
      entityId,
    })

    if (result.isFailure) {
      return badRequest(String(result.error))
    }

    const { buffer, fileName, isSealed } = result.value
    const safeFilename = fileName || `dossier_${entityId}.zip`

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
        'X-Dossier-Sealed': isSealed ? 'true' : 'false',
        'X-Milestone-Code': milestoneCode || 'STATUTORY_DOSSIER',
        'Content-Length': String(buffer.length),
      },
    })
  } catch (e: any) {
    console.error('GET /api/milestones/dossier error:', e)
    return serverError('Failed to generate milestone dossier docket', e?.message)
  }
}

