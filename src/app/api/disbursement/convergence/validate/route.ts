// POST /api/disbursement/convergence/validate — batch validate convergence for candidate proposal/payroll lines
import { ok, badRequest, serverError, readJson } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { convergenceService, Container } from '@/infrastructure/di/Container'
import { ValidateConvergenceBatchSchema } from '@/shared/schemas/disbursement.schema'

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi('disbursement.view')
    if (!auth.success) return auth.response

    const body = await readJson(req)
    if (!body) {
      return badRequest('validation.invalid_json')
    }

    const parseResult = ValidateConvergenceBatchSchema.safeParse(body)
    if (!parseResult.success) {
      return badRequest(
        parseResult.error.issues[0]?.message || 'validation.invalid_input',
        parseResult.error.issues
      )
    }

    const batchResult = await convergenceService.validateBatch(parseResult.data)

    await Container.auditService.logCustomAction({
      activity: `Batch validated 4-way convergence (total: ${batchResult.total_lines}, converged: ${batchResult.converged_count}, all_converged: ${batchResult.all_converged})`,
      userId: auth.user.id,
    })

    return ok(batchResult)
  } catch (e) {
    return serverError(
      'Failed to batch validate convergence',
      e instanceof Error ? e.message : String(e)
    )
  }
}
