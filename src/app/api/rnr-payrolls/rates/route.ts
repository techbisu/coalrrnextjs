// GET /api/rnr-payrolls/rates — Dynamic SOR rates lookup
import { ok, serverError } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { rnrPayrollQueryService } from '@/infrastructure/di/Container'

export async function GET(_req: NextRequest) {
  try {
    const auth = await authorizeApi(['rnr.view', 'payroll.view', 'project.view'])
    if (!auth.success) return auth.response

    const result = await rnrPayrollQueryService.getSorRates()
    if (result.isFailure) {
      return serverError('Failed to load SOR rates', result.error)
    }
    return ok(result.value)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/rates] Unexpected error:', e)
    return serverError('Failed to load SOR rates')
  }
}
