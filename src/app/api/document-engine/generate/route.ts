import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError, badRequest } from '@/app/api/_lib'
import { generateDocumentInstanceUseCase } from '@/infrastructure/di/Container'

export async function POST(req: NextRequest) {
  const auth = await authorizeApi(['project.view', 'claim.view', 'claim.create', 'dashboard.view', '*'])
  if (!auth.success) {
    return auth.response
  }

  try {
    const body = await req.json()
    const { instanceId } = body

    if (!instanceId) {
      return badRequest('instanceId is required')
    }

    const result = await generateDocumentInstanceUseCase.execute({
      instanceId,
      userId: auth.user?.id,
    })

    if (result.isFailure) {
      const err = result.error as string
      if (err.includes('not found')) {
        return badRequest(err)
      }
      return serverError('Failed to queue document generation', err)
    }

    const val = result.value
    if (val.alreadyInProgress) {
      return ok({
        success: true,
        instanceId: val.instanceId,
        status: val.status,
        pdfStatus: val.pdfStatus,
        fileId: val.fileId,
        message: val.message || 'Document generation is already in progress'
      })
    }

    return ok({
      success: true,
      instanceId: val.instanceId,
      status: val.status,
      pdfStatus: val.pdfStatus,
      fileId: val.fileId
    })
  } catch (error: any) {
    console.error('Error in POST /api/document-engine/generate:', error)
    return serverError('Failed to generate document', error.message)
  }
}
