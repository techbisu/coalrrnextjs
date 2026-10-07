import { NextResponse, NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError, badRequest } from '@/app/api/_lib'
import { Container, reviewDocumentInstanceUseCase } from '@/infrastructure/di/Container'
import { hasAnyPermission } from '@/core/authorization/utils/auth-user-guards'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { instanceId, decision, comment } = body

    if (!instanceId || !decision) {
      return badRequest('instanceId and decision are required')
    }

    if (!['APPROVED', 'REVISION_REQUESTED'].includes(decision)) {
      return badRequest('decision must be APPROVED or REVISION_REQUESTED')
    }

    // 1. Fetch document instance using repository to determine template-scoped permission
    const instance = await Container.documentInstanceRepository.findById(instanceId)
    if (!instance) {
      return badRequest('Document instance not found')
    }

    // 2. Server-side Auth and Permission Check
    const reqPerm = `${instance.template_code.toLowerCase()}.review`
    const auth = await authorizeApi([reqPerm, 'document.review', 'workflow.approve', 'proposal.approve', 'acquisition.approve', 'project.view'])
    if (!auth.success) {
      return auth.response
    }

    // Exact semantics — authorizeApi already granted wildcard privilege via
    // canAny; this recheck is exact-permission only, never role names.
    const hasPerm = hasAnyPermission(auth.user, [reqPerm, 'document.review', 'workflow.approve'])

    if (!hasPerm) {
      return NextResponse.json({ error: `Forbidden: Requires permission ${reqPerm}` }, { status: 403 })
    }

    // 3. Delegate to Clean Architecture Use Case
    const result = await reviewDocumentInstanceUseCase.execute({
      instanceId,
      decision,
      comment,
      reviewer: {
        id: auth.user.id,
        name: auth.user.name,
        email: auth.user.email ?? undefined
      }
    })

    if (result.isFailure) {
      return serverError('Failed to record document review', result.error as string)
    }

    return ok({
      success: true,
      decision: result.value.decision,
      reviews: result.value.reviews
    })
  } catch (error: any) {
    console.error('Error in POST /api/document-engine/review:', error)
    return serverError('Failed to record document review', error.message)
  }
}
