import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError, badRequest } from '@/app/api/_lib'
import { generateDocumentInstanceUseCase } from '@/infrastructure/di/Container'
import { runWithRequestContext } from '@/core/context/RequestContext'
import { z } from 'zod'

const GenerateDocumentSchema = z.object({
  instanceId: z.string(),
})

export async function POST(req: NextRequest) {
  const auth = await authorizeApi(['project.view', 'claim.view', 'claim.create', 'dashboard.view', '*'])
  if (!auth.success) {
    return auth.response
  }

  try {
    // Body-safeParse
    const body = await req.json()
    const parsed = GenerateDocumentSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: expected { instanceId: string }')
    }

    const { instanceId } = parsed.data

    const tenantId = auth.user.tenant_id || (auth.user as any)?.scope?.tenant_id || 'DEFAULT_TENANT'
    const userId = auth.user.id ? String(auth.user.id) : 'system'
    const tenantContext = {
      tenant_id: tenantId,
      user_id: userId,
      access_mode: 'user' as const,
    }

    const result = await runWithRequestContext(
      { userId, tenantId, accessMode: 'user' },
      async () => {
        return generateDocumentInstanceUseCase.execute({
          instanceId,
          tenantId,
          tenantContext,
          userId,
        })
      }
    )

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
        message: val.message || 'Document generation is already in progress'
      })
    }

    const { documentInstanceRepository } = await import('@/infrastructure/di/modules/document-engine.di')
    const updatedInstance = await documentInstanceRepository.findById(instanceId)

    return ok({
      success: true,
      instanceId: val.instanceId,
      status: updatedInstance?.status || val.status,
      fileId: updatedInstance?.generated_docx_path || undefined,
      pdfFileId: (updatedInstance as any)?.pdf_file_id || undefined,
    })
  } catch (error: any) {
    console.error('Error in POST /api/document-engine/generate:', error)
    return serverError('Failed to generate document', error.message)
  }
}
