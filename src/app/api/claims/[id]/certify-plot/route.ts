// POST /api/claims/[id]/certify-plot — Update Title Certification status & Legal Searching Certificate for plot(s)
import { ok, badRequest, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { certifyClaimPlotUseCase } from '@/infrastructure/di/modules/land.di'
import { z } from 'zod'

const CertifyPlotSchema = z.object({
  plot_ids: z.array(z.string()).optional(),
  plot_id: z.string().optional(),
  title_approval_status: z.enum(['APPROVED', 'MODIFY_REQUIRED', 'REJECTED']),
  legal_searching_doc_id: z.string().optional(),
  scrutiny_remarks: z.string().optional(),
})

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi('claim.certify')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    // Body-safeParse: certification payload
    const body = await req.json()
    const parsed = CertifyPlotSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body')
    }

    const { plot_ids, plot_id, title_approval_status, legal_searching_doc_id, scrutiny_remarks } = parsed.data

    const targetPlotIds: string[] = Array.isArray(plot_ids) && plot_ids.length > 0
      ? plot_ids
      : plot_id
        ? [plot_id]
        : []

    if (targetPlotIds.length === 0) {
      return badRequest('At least one plot ID or plot_ids array is required')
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

