// POST /api/claims/[id]/certify-plot — Update Title Certification status & Legal Searching Certificate for plot(s)
import { ok, badRequest, serverError, readJson } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { certifyClaimPlotUseCase } from '@/infrastructure/di/modules/land.di'

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('claim.certify')
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    const body = await readJson<any>(req)

    const { plot_ids, plot_id, title_approval_status, legal_searching_doc_id, scrutiny_remarks } = body || {}

    const targetPlotIds: string[] = Array.isArray(plot_ids) && plot_ids.length > 0
      ? plot_ids
      : plot_id
      ? [plot_id]
      : []

    if (targetPlotIds.length === 0) {
      return badRequest('At least one plot ID or plot_ids array is required')
    }

    if (!title_approval_status) {
      return badRequest('title_approval_status (APPROVED | MODIFY_REQUIRED | REJECTED) is required')
    }

    const result = await certifyClaimPlotUseCase.execute({
      claimId: id,
      plotIds: targetPlotIds,
      titleApprovalStatus: title_approval_status,
      scrutinyRemarks: scrutiny_remarks,
      legalSearchingDocId: legal_searching_doc_id,
      actor: (auth.user as any)?.id || 'system',
    })

    if (result.isFailure) {
      return badRequest(result.error)
    }

    return ok({ success: true, count: result.value.count, landOwnerSynced: result.value.landOwnerSynced })
  } catch (e) {
    return serverError('Failed to update plot certification', e instanceof Error ? e.message : String(e))
  }
}

