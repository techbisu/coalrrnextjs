// GET/PATCH/DELETE /api/rnr-payrolls/[id]
import { ok, notFound, badRequest, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import {
  Container,
  getRnrPayrollUseCase,
  updateRnrPayrollStateUseCase,
  deleteRnrPayrollUseCase,
} from '@/infrastructure/di/Container'
import { UpdateRnrPayrollStateSchema } from '@/shared/schemas/rnr-payroll.schema'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(['rnr.view', 'payroll.view', 'project.view'])
    if (!auth.success) return auth.response

    const { id } = await params
    
    const result = await getRnrPayrollUseCase.execute({ id })
    
    if (result.isSuccess) {
      return ok(result.value)
    }
    
    if (result.error === 'R&R payroll not found') {
      return notFound(result.error)
    }
    
    return serverError('Failed to load R&R payroll', result.error)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/[id]] Unexpected error:', e)
    return serverError('Failed to load R&R payroll')
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi([
      'rnr.assemble',
      'rnr.area_vet',
      'rnr.hq_vet',
      'rnr.award.publish',
      'workflow.approve',
      'payroll.create',
    ])
    if (!auth.success) return auth.response

    const { id } = await params
    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid body')

    const parsed = UpdateRnrPayrollStateSchema.safeParse({ id, ...body })
    if (!parsed.success) {
      return badRequest(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`)
    }

    const result = await updateRnrPayrollStateUseCase.execute({
      id,
      state: parsed.data.state,
      reason: parsed.data.reason,
      rr_award_no: parsed.data.rr_award_no,
    })
    
    if (result.isSuccess) {
      await Container.auditService.logCustomAction({
        activity: `Updated R&R payroll ${id} state to ${parsed.data.state}${parsed.data.reason ? ` (Reason: ${parsed.data.reason})` : ''}`,
        userId: auth.user.id,
      })
      return ok(result.value)
    }
    
    if (result.error === 'R&R payroll not found') {
      return notFound(result.error)
    }
    
    return badRequest(result.error as string)
  } catch (e) {
    console.error('[PATCH /api/rnr-payrolls/[id]] Unexpected error:', e)
    return serverError('Failed to update R&R payroll')
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(['rnr.create', 'payroll.create'])
    if (!auth.success) return auth.response

    const { id } = await params
    
    const result = await deleteRnrPayrollUseCase.execute({ id })
    
    if (result.isSuccess) {
      await Container.auditService.logCustomAction({
        activity: `Deleted R&R payroll ${id}`,
        userId: auth.user.id,
      })
      return ok({ deleted: true })
    }
    
    if (result.error === 'R&R payroll not found') {
      return notFound(result.error)
    }
    
    return badRequest(result.error as string)
  } catch (e) {
    console.error('[DELETE /api/rnr-payrolls/[id]] Unexpected error:', e)
    return serverError('Failed to delete R&R payroll')
  }
}