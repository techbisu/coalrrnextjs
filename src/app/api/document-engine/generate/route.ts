import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError, badRequest, forbidden, readJson } from '@/app/api/_lib'
import { generateDocumentInstanceUseCase } from '@/infrastructure/di/Container'
import { documentInstanceRepository } from '@/infrastructure/di/modules/document-engine.di'
import { claimRepository } from '@/infrastructure/di/modules/land.di'
import { runWithRequestContext } from '@/core/context/RequestContext'
import { isCitizenPermittedTemplate } from '@/core/config/document-engine.config'
import { buildCitizenClaimActor, isCitizenClaimOwner } from '@/shared/utils/claim.utils'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { z } from 'zod'

const GenerateDocumentSchema = z.object({
  instanceId: z.string().trim().min(1),
  entityType: z.string().trim().optional(),
  moduleCode: z.string().trim().optional(),
})

export async function POST(req: NextRequest) {
  const auth = await authorizeApi(
    ['document.generate', 'claim.create', 'project.view'],
    { allowCitizen: true }
  )
  if (!auth.success) {
    return auth.response
  }

  try {
    const body = await readJson<unknown>(req)
    const parsed = GenerateDocumentSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: expected { instanceId: string }')
    }

    const { instanceId, entityType, moduleCode } = parsed.data

    // Ownership & template allowlist check for citizen callers before queuing generation
    if (auth.user.is_citizen === true) {
      const instance = await documentInstanceRepository.findById(instanceId)
      if (!instance || !isCitizenPermittedTemplate(instance.template_code)) {
        return forbidden('Access denied: document instance is not accessible to citizen')
      }

      const claim =
        (await claimRepository.findById(instance.application_id)) ||
        (typeof claimRepository.findClaimByIdOrCode === 'function'
          ? await claimRepository.findClaimByIdOrCode(instance.application_id)
          : null)

      const actor = buildCitizenClaimActor(auth.user, (pan) => IdentityCryptoService.hashPAN(pan))
      if (!isCitizenClaimOwner(claim, actor)) {
        return forbidden('Access denied: you do not own the claim for this document instance')
      }
    }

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
          entityType,
          moduleCode,
        })
      }
    )

    if (result.isFailure) {
      const err = String(result.error || '')
      if (err.includes('ENTITY_FROZEN')) {
        return forbidden(err)
      }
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
        message: val.message || 'Document generation is already in progress',
      })
    }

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
