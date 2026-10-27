import { ok, badRequest, serverError, readJson } from '../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { payrollQueryService, createPayrollUseCase } from '@/infrastructure/di/Container'
import { CreatePayrollSchema } from '@/shared/schemas/compensation-payroll.schema'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'

export async function GET() {
  try {
    const auth = await authorizeApi('payroll.view')
    if (!auth.success) return auth.response

    // A6: announced behavior change — scoped users see only their org's payrolls.
    const result = await payrollQueryService.getPayrolls({ scope: auth.user.scope })

    if (result.isFailure) {
      return serverError('Failed to load payrolls', result.error)
    }

    return ok(result.value)
  } catch (e) {
    return serverError('Failed to load payrolls', e instanceof Error ? e.message : String(e))
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi('payroll.create')
    if (!auth.success) return auth.response

    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid body')

    // proposal_id is a NULLABLE uuid column (prisma: compensation_payroll.proposal_id).
    // Standalone batches legitimately have no proposal — passing a nil-UUID sentinel
    // violates the FK and pollutes the data; omit the field instead.
    const parsed = CreatePayrollSchema.safeParse({
      proposal_id: body.proposal_id || undefined,
      project_id: body.project_id,
      acq_mode_id: Number(body.acq_mode_id ?? ACQ_MODE_ID.RFCTLARR),
      multiplication_factor: Number(body.multiplication_factor ?? 1.0),
      is_s14_agreed: Boolean(body.is_s14_agreed),
      meta: body.meta,
    })
    if (!parsed.success) {
      return badRequest(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`)
    }

    const result = await createPayrollUseCase.execute(parsed.data)

    if (result.isFailure) {
      return badRequest(String(result.error))
    }

    return ok(result.value, { status: 201 })
  } catch (e) {
    return serverError('Failed to create payroll', e instanceof Error ? e.message : String(e))
  }
}
