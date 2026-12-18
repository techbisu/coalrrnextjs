import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError, badRequest, forbidden } from '@/app/api/_lib'
import { saveDocumentFormUseCase } from '@/infrastructure/di/Container'

export async function POST(req: NextRequest) {
  const auth = await authorizeApi([
    'document.edit',
    'proposal.edit',
    'acquisition.edit',
    'proposal.view',
    'acquisition.view',
    'project.view',
    'claim.view',
    'claim.create',
    'dashboard.view',
    '*',
  ])
  if (!auth.success) {
    return auth.response
  }

  try {
    const body = await req.json()
    const { instanceId, formData, entityType, moduleCode } = body

    if (!instanceId || !formData) {
      return badRequest('instanceId and formData are required')
    }

    const result = await saveDocumentFormUseCase.execute({
      instanceId,
      formData,
      userId: auth.user.id,
      entityType,
      moduleCode,
    })

    if (result.isFailure) {
      const err = String(result.error || '')
      if (err.includes('ENTITY_FROZEN')) {
        return forbidden(err)
      }
      if (err === 'DOCUMENT_IMMUTABLE' || err === 'FORM_ALREADY_SUBMITTED') {
        return NextResponse.json({ error: err }, { status: 409 })
      }
      if (err.includes('not found') || err.includes('required') || err.includes('validation.')) {
        return badRequest(err)
      }
      return serverError('Failed to save form data', err)
    }

    const { instance, contentChanged, signaturesInvalidated } = result.value

    return ok({
      success: true,
      contentChanged,
      signaturesInvalidated,
      form_submitted_at: (instance as any)?.form_submitted_at ?? null,
    })
  } catch (error: any) {
    console.error('Error saving form data:', error)
    return serverError('Failed to save form data', error.message)
  }
}
