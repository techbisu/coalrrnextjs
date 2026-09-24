// GET /api/rnr-payrolls/rates — Dynamic SOR rates lookup
import { ok, serverError } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { db } from '@/lib/db'

export async function GET(_req: NextRequest) {
  try {
    const auth = await authorizeApi(['rnr.view', 'payroll.view', 'project.view'])
    if (auth.error) return auth.error

    // 1. Primary Strategy: Query master.sor_rate if table exists
    try {
      const rows = await db.$queryRaw<Array<{ rate_code: string; label?: string; rate_per_unit: number | string; unit?: string }>>`
        SELECT rate_code, rate_code AS label, rate_per_unit, 'unit' AS unit
        FROM master.sor_rate
        WHERE effective_from <= CURRENT_DATE
          AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)
        ORDER BY rate_code ASC
      `
      if (rows && rows.length > 0) {
        return ok(
          rows.map((r) => ({
            code: r.rate_code,
            label: r.label || r.rate_code,
            rate_per_unit: Number(r.rate_per_unit),
            unit: r.unit || 'unit',
          }))
        )
      }
      return ok([])
    } catch (dbErr) {
      console.error('[GET /api/rnr-payrolls/rates] DB query error:', dbErr)
      return serverError('Failed to load master SOR rates from database')
    }
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/rates] Unexpected error:', e)
    return serverError('Failed to load SOR rates')
  }
}
