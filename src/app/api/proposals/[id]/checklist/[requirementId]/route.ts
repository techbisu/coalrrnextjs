import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, serverError } from '@/app/api/_lib'
import { updateChecklistSubmissionUseCase } from '@/infrastructure/di/Container'
import { ACQ_LAND_SCHEDULE, MODULE_CODES } from '@/core/config/module-codes.config'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string; requirementId: string }> }

const MODULE_CODE = MODULE_CODES.LAND_SCHEDULE
const CHECKABLE_TYPE = ACQ_LAND_SCHEDULE

const ChecklistSubmissionSchema = z.object({
  documentId: z.string().optional(),
  userInput: z.record(z.string(), z.unknown()).optional(),
})

export async function POST(req: NextRequest, { params }: Ctx) {
  const auth = await authorizeApi('proposal.edit')
  if (!auth.success) return auth.response

  const { id, requirementId } = await params

  try {
    // Body-safeParse
    const body = await req.json().catch(() => ({}))
    const parsed = ChecklistSubmissionSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body')
    }

    const result = await updateChecklistSubmissionUseCase.execute({
      moduleCode: MODULE_CODE,
      chk_id: requirementId,
      requirementId,
      checkableType: CHECKABLE_TYPE,
      checkableId: id,
      documentId: parsed.data?.documentId,
      userInput: parsed.data?.userInput,
      userId: auth.user.id,
      user: {
        roles: auth.user.roles,
        permissions: auth.user.permissions,
        scope: auth.user.scope,
      },
    })

    if (result.isFailure) return badRequest(String(result.error))

    return ok({ success: true, data: result.value })
  } catch (e: any) {
    console.error('POST /api/proposals/[id]/checklist/[requirementId] error:', e)
    return serverError('Failed to update checklist item', e.message)
  }
}
