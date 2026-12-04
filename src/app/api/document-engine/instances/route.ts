import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getDocumentInstancesUseCase } from '@/infrastructure/di/Container'
import { getDocumentInstancesQuerySchema } from '@/shared/schemas/document-instance.schema'
import { ok, badRequest, serverError } from '@/app/api/_lib'

/**
 * GET /api/document-engine/instances
 *
 * Query params:
 *  - template_code: string (required, e.g. 'FORM_II', 'FORM_III')
 *  - application_id: string (optional, filter by specific batch/claim)
 *
 * Replaces ad-hoc, duplicated registry routes with a clean, unified, UseCase-backed endpoint.
 * Follows .agents/rules/architecture.md, security.md, and validation.md.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await authorizeApi('project.view', { allowCitizen: false })
    if (!auth.success) return auth.response

    const { searchParams } = new URL(request.url)
    const rawQuery = {
      template_code: searchParams.get('template_code') || undefined,
      application_id: searchParams.get('application_id') || undefined,
      context_id: searchParams.get('context_id') || undefined,
    }

    const parseResult = getDocumentInstancesQuerySchema.safeParse(rawQuery)
    if (!parseResult.success) {
      return badRequest('validation.invalid_input', parseResult.error.flatten())
    }

    const { template_code, application_id, context_id } = parseResult.data

    const result = await getDocumentInstancesUseCase.execute({
      templateCode: template_code,
      applicationId: application_id,
      contextId: context_id,
    })

    if (result.isFailure) {
      return badRequest(result.error)
    }

    return ok({ success: true, data: result.value })
  } catch (err: any) {
    console.error('[GET /api/document-engine/instances] Error:', err)
    return serverError('error.failed_to_fetch_instances')
  }
}
