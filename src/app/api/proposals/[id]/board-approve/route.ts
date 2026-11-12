import { NextResponse, NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, notFound, serverError } from '@/app/api/_lib'
import { approveBoardDeviationUseCase, uploadFileUseCase } from '@/infrastructure/di/Container'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

const BoardApproveSchema = z.object({
  extendedLimitAcres: z.string(),
  oldLimitAcres: z.string(),
  extendedCostLimit: z.string().optional(),
  oldCostLimit: z.string().optional(),
  extendedEmploymentQuota: z.string().optional(),
  oldEmploymentQuota: z.string().optional(),
  comments: z.string().optional(),
})

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('proposal.approve')
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    const formData = await req.formData()

    const file = formData.get('file') as File | null

    // Form-safeParse for non-file fields
    const formFields = {
      extendedLimitAcres: formData.get('extendedLimitAcres'),
      oldLimitAcres: formData.get('oldLimitAcres'),
      extendedCostLimit: formData.get('extendedCostLimit'),
      oldCostLimit: formData.get('oldCostLimit'),
      extendedEmploymentQuota: formData.get('extendedEmploymentQuota'),
      oldEmploymentQuota: formData.get('oldEmploymentQuota'),
      comments: formData.get('comments'),
    }
    const parsed = BoardApproveSchema.safeParse(formFields)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
    }

    const { extendedLimitAcres, oldLimitAcres, extendedCostLimit, oldCostLimit, extendedEmploymentQuota, oldEmploymentQuota, comments } = parsed.data

    let fileId: string | undefined = undefined

    if (file) {
      // Create a buffer from the file
      const arrayBuffer = await file.arrayBuffer()
      const buffer = Buffer.from(arrayBuffer)

      const uploadResult = await uploadFileUseCase.execute({
        originalName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        buffer,
        ownerId: auth.user.id,
      })

      if (uploadResult.isSuccess) {
        fileId = uploadResult.value?.id
      } else {
        return badRequest(String(uploadResult.error))
      }
    }

    const result = await approveBoardDeviationUseCase.execute({
      proposalId: id,
      user_id: auth.user.id,
      oldLimitAcres,
      extendedLimitAcres,
      extendedCostLimit,
      oldCostLimit,
      extendedEmploymentQuota,
      oldEmploymentQuota,
      signedDocumentFileId: fileId,
      comments,
    })

    if (result.isFailure) {
      if (String(result.error).includes('not found')) {
        return notFound(String(result.error))
      }
      return badRequest(String(result.error))
    }

    return ok({ success: true, data: result.value })
  } catch (e: any) {
    console.error('POST /api/proposals/[id]/board-approve error:', e)
    return serverError('Failed to approve board deviation', e.message)
  }
}
