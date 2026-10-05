import { ok, badRequest, notFound, serverError } from '../../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { deletePayrollLineUseCase } from '@/infrastructure/di/Container'

type Ctx = { params: Promise<{ id: string; lineId: string }> }

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('payroll.edit')
    if (!auth.success) return auth.response

    const { id, lineId } = await ctx.params
    const result = await deletePayrollLineUseCase.execute({ id, lineId })

    if (result.isFailure) {
      if (String(result.error) === 'Payroll not found') return notFound('Payroll not found')
      if (String(result.error) === 'Line not found in this payroll') return notFound('Payroll line not found')
      return badRequest(String(result.error))
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to delete line', e instanceof Error ? e.message : String(e))
  }
}
