// POST /api/rnr-payrolls/[id]/populate-lines — Populate statutory R&R payroll lines for all eligible PAFs
import { ok, badRequest, notFound, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { Container, populateRnrPayrollLinesUseCase } from '@/infrastructure/di/Container'
import { z } from 'zod'

const PopulateRnrLinesSchema = z.object({
  proposal_id: z.string().optional(),
})

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(['rnr.create', 'rnr.assemble', 'payroll.create'])
    if (!auth.success) return auth.response

    const { id } = await params

    // Body-safeParse: optional proposal_id
    const body = await req.json()
    const parsed = PopulateRnrLinesSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body')
    }

    const result = await populateRnrPayrollLinesUseCase.execute({
      payroll_id: id,
      proposal_id: parsed.data?.proposal_id,
    })

    if (result.isSuccess) {
      await Container.auditService.logCustomAction({
        activity: `Populated ${result.value.lines_created} statutory R&R payroll lines (${result.value.families_processed} families, ₹${result.value.total_materialized}) on R&R payroll ${id}`,
        userId: auth.user.id,
      })
      return ok(result.value)
    }

    if (typeof result.error === 'string' && result.error.includes('not found')) {
      return notFound(result.error)
    }

    return badRequest(result.error as string)
  } catch (e) {
    console.error('[POST /api/rnr-payrolls/[id]/populate-lines] Unexpected error:', e)
    return serverError('Failed to populate R&R payroll lines')
  }
}
