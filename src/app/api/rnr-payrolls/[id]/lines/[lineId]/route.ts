// PATCH/DELETE /api/rnr-payrolls/[id]/lines/[lineId]
import { ok, notFound, badRequest, serverError, readJson } from '../../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { z } from 'zod'
import { Container, updateRnrPayrollLineUseCase, deleteRnrPayrollLineUseCase } from '@/infrastructure/di/Container'

const RnrPayrollLinePatchSchema = z.object({
  beneficiary_name: z.string().optional(),
  entitlement_type: z.string().optional(),
  valuation_amount: z.number().positive().optional(),
  pwd_rate_reference: z.string().optional(),
  formula_snapshot: z.string().optional(),
})

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; lineId: string }> }) {
  try {
    const auth = await authorizeApi(['rnr.assemble', 'rnr.create'])
    if (!auth.success) return auth.response

    const { id, lineId } = await params
    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid body')

    const parsed = RnrPayrollLinePatchSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
    }

    const result = await updateRnrPayrollLineUseCase.execute({
      payroll_id: id,
      lineId,
      beneficiary_name: parsed.data.beneficiary_name,
      entitlement_type: parsed.data.entitlement_type,
      valuation_amount: parsed.data.valuation_amount,
      pwd_rate_reference: parsed.data.pwd_rate_reference,
      formula_snapshot: parsed.data.formula_snapshot,
    })
    
    if (result.isSuccess) {
      await Container.auditService.logCustomAction({
        activity: `Updated line ${lineId} on R&R payroll ${id}`,
        userId: auth.user.id,
      })
      return ok(result.value)
    }
    
    if (result.error === 'Line not found') {
      return notFound(result.error)
    }
    
    return badRequest(result.error as string)
  } catch (e) {
    console.error('[PATCH /api/rnr-payrolls/[id]/lines/[lineId]] Unexpected error:', e)
    return serverError('Failed to update line')
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; lineId: string }> }) {
  try {
    const auth = await authorizeApi(['rnr.assemble', 'rnr.create'])
    if (!auth.success) return auth.response

    const { id, lineId } = await params
    
    const result = await deleteRnrPayrollLineUseCase.execute({ payroll_id: id, lineId })
    
    if (result.isSuccess) {
      await Container.auditService.logCustomAction({
        activity: `Deleted line ${lineId} from R&R payroll ${id}`,
        userId: auth.user.id,
      })
      return ok({ deleted: true })
    }
    
    if (result.error === 'Line not found') {
      return notFound(result.error)
    }
    
    return badRequest(result.error as string)
  } catch (e) {
    console.error('[DELETE /api/rnr-payrolls/[id]/lines/[lineId]] Unexpected error:', e)
    return serverError('Failed to delete line')
  }
}