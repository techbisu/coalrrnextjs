// GET /api/rnr-payrolls/rates — Dynamic SOR rates lookup
import { ok, serverError } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { PrismaRnrPayrollRepository } from '@/infrastructure/persistence/repositories/PrismaRnrPayrollRepository'

export async function GET(_req: NextRequest) {
  try {
    const auth = await authorizeApi(['rnr.view', 'payroll.view', 'project.view'])
    if (!auth.success) return auth.response

    const repo = new PrismaRnrPayrollRepository()
    const rates = await repo.getSorRates()
    return ok(rates)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/rates] Unexpected error:', e)
    return serverError('Failed to load SOR rates')
  }
}
