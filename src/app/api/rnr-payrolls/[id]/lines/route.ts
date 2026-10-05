// POST /api/rnr-payrolls/[id]/lines — Add line to R&R payroll
import { ok, notFound, badRequest, serverError, readJson } from '../../../_lib'
import { NextResponse, type NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { Container, addRnrPayrollLineUseCase } from '@/infrastructure/di/Container'
import { AddRnrLineSchema } from '@/shared/schemas/rnr-payroll.schema'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(['rnr.assemble', 'rnr.create'])
    if (!auth.success) return auth.response

    const { id } = await params
    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid body')

    const parsed = AddRnrLineSchema.safeParse({ payroll_id: id, ...body })
    if (!parsed.success) {
      return badRequest(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`)
    }

    const result = await addRnrPayrollLineUseCase.execute(parsed.data)
    
    if (result.isSuccess) {
      await Container.auditService.logCustomAction({
        activity: `Added line ${result.value.id} (${result.value.line_kind}) to R&R payroll ${id} for payee ${result.value.payee_name || result.value.beneficiary_name}`,
        userId: auth.user.id,
      })
      return ok(result.value, { status: 201 })
    }
    
    if (result.error === 'R&R payroll not found') {
      return notFound(result.error)
    }

    const errMsg = String(result.error)
    if (errMsg.includes('Anti-Double-Award') || errMsg.toLowerCase().includes('already awarded')) {
      return NextResponse.json(
        { error: errMsg, code: 'DUPLICATE_ASSET_AWARD' },
        { status: 409 }
      )
    }
    
    return badRequest(errMsg)
  } catch (e) {
    console.error('[POST /api/rnr-payrolls/[id]/lines] Unexpected error:', e)
    return serverError('Failed to add R&R line')
  }
}