// GET /api/rnr-payrolls/entitlements/[paf_id] — Get statutory R&R entitlements package for a PAF
import { ok, badRequest, notFound, serverError } from '../../../_lib'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { rnrPayrollQueryService } from '@/infrastructure/di/Container'

export async function GET(_req: Request, { params }: { params: Promise<{ paf_id: string }> }) {
  try {
    const auth = await authorizeApi(['rnr.view', 'payroll.view', 'paf.view'])
    if (!auth.success) return auth.response

    const { paf_id } = await params
    if (!paf_id || paf_id.trim() === '') {
      return badRequest('validation.required: paf_id is required')
    }

    const result = await rnrPayrollQueryService.getFamilyEntitlements(paf_id.trim())

    if (result.isSuccess) {
      return ok(result.value)
    }

    if (typeof result.error === 'string' && result.error.includes('not found')) {
      return notFound(result.error)
    }

    return badRequest(result.error as string)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/entitlements/[paf_id]] Unexpected error:', e)
    return serverError('Failed to fetch PAF entitlements')
  }
}
