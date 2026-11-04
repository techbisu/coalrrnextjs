// GET /api/rnr-payrolls — List R&R asset payrolls
// POST /api/rnr-payrolls — Create new R&R payroll
import { ok, badRequest, serverError, readJson } from '../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { Container, rnrPayrollQueryService, createRnrPayrollUseCase } from '@/infrastructure/di/Container'
import { CreateRnrPayrollSchema } from '@/shared/schemas/rnr-payroll.schema'

export async function GET() {
  try {
    const auth = await authorizeApi(['rnr.view', 'payroll.view', 'project.view'])
    if (!auth.success) return auth.response

    const result = await rnrPayrollQueryService.getAll()
    
    if (result.isSuccess) {
      return ok(result.value)
    }
    
    return serverError('Failed to load R&R payrolls', result.error)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls] Unexpected error:', e)
    return serverError('Failed to load R&R payrolls')
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['rnr.create', 'payroll.create'])
    if (!auth.success) return auth.response

    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid body')

    const parsed = CreateRnrPayrollSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`)
    }

    const result = await createRnrPayrollUseCase.execute(parsed.data)
    
    if (result.isSuccess) {
      await Container.auditService.logCustomAction({
        activity: `Created R&R payroll ${result.value.payroll_code || result.value.id} for proposal ${result.value.proposal_id || result.value.projectName || result.value.project_id || ''}`,
        userId: auth.user.id,
      })
      return ok(result.value, { status: 201 })
    }
    
    return badRequest(result.error as string)
  } catch (e) {
    console.error('[POST /api/rnr-payrolls] Unexpected error:', e)
    return serverError('Failed to create R&R payroll')
  }
}
