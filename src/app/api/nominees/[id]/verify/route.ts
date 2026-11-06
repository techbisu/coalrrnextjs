import { NextRequest } from 'next/server'
import { ok, badRequest, serverError, readJson } from '../../../_lib'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { verifyNomineePoolUseCase } from '@/infrastructure/di/Container'
import { VerifyNomineePoolSchema } from '@/shared/schemas/nominee-pool.schema'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(['employment.verify', 'employment.unit_verify', 'employment.area_verify'])
    if (!auth.success) return auth.response

    const { id } = await params
    const body = (await readJson(req)) || {}

    const parsed = VerifyNomineePoolSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message || 'validation.invalid_input')
    }

    const result = await verifyNomineePoolUseCase.execute({
      pool_id: id,
      remarks: parsed.data.remarks,
      actor_id: auth.user.id,
    })

    if (!result.isSuccess) {
      return badRequest(result.error)
    }

    return ok({ success: true, data: result.value })
  } catch (error: any) {
    return serverError('employment.failed_to_verify_pool', error instanceof Error ? error.message : String(error))
  }
}
