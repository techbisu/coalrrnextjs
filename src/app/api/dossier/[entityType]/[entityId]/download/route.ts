import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { badRequest, forbidden, notFound, serverError } from '@/app/api/_lib'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { db } from '@/lib/db'
import { sealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'

type Ctx = { params: Promise<{ entityType: string; entityId: string }> }

/**
 * Universal Dossier Docket Download API Route
 * GET /api/dossier/[entityType]/[entityId]/download
 *
 * Reusable across ANY module in COALRR:
 *   - Land Acquisition Proposal: `acq_land_schedule`
 *   - Form-I Claims: `form_i_claim`
 *   - Employment Applications: `employment_application`
 *   - Compensation Payroll: `compensation_payroll`
 *   - Possession & Title Scrutiny: `possession`
 *
 * Packaging Semantics:
 *   - If an intact CR4 statutory seal exists (e.g. apex entry), streams the certified sealed ZIP.
 *   - If still in active review/verification, compiles a live working docket on the fly
 *     bundling all current checklist submissions, generated documents, and file attachments.
 */
export async function GET(req: NextRequest, { params }: Ctx) {
  const { entityType, entityId } = await params

  // 1. Dynamic module-level authorization gating
  let requiredPermission = 'proposal.view'
  if (entityType === CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM || entityType.toLowerCase().includes('claim')) {
    requiredPermission = 'claim.view'
  } else if (entityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION || entityType.toLowerCase().includes('employment')) {
    requiredPermission = 'employment.view'
  } else if (entityType === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL || entityType.toLowerCase().includes('payroll')) {
    requiredPermission = 'payroll.view'
  }

  const auth = await authorizeApi(requiredPermission)
  if (!auth.success) return auth.response

  try {
    // 2. Org-scoping for land schedule proposals
    if (entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE || entityType === 'PROPOSAL') {
      const proposal = await db.acq_proposal.findUnique({
        where: { proposal_id: entityId },
        select: { area_cd: true, mine_cd: true },
      })
      if (!proposal) return notFound(`Proposal ${entityId} not found`)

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

    // 3. Compile or retrieve dossier ZIP
    const result = await sealDossierUseCase.getOrCompileDossierZip({
      entityType,
      entityId,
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
    console.error(`GET /api/dossier/${entityType}/${entityId}/download error:`, e)
    return serverError('Failed to compile dossier download', e?.message)
  }
}
