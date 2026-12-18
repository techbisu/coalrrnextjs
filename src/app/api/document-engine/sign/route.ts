import { NextResponse, NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError, badRequest, forbidden } from '@/app/api/_lib'
import { signDocumentUseCase } from '@/infrastructure/di/Container'
import { hasAnyPermission } from '@/core/authorization/utils/auth-user-guards'
import { runWithRequestContext } from '@/core/context/RequestContext'

export async function POST(req: NextRequest) {
  const auth = await authorizeApi([
    'document.sign',
    'proposal.sign',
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
    const {
      instanceId,
      role: providedRole,
      sig_permission,
      signatureText,
      moduleCode,
      entityType,
    } = body
    const targetPerm = sig_permission || providedRole

    if (!instanceId || !targetPerm || !signatureText) {
      return badRequest('instanceId, sig_permission (or role), and signatureText are required')
    }

    // Server-side Permission Validation (Strict Security Guard)
    const isAuthorized = hasAnyPermission(auth.user, [targetPerm, 'document.sign'])
    if (!isAuthorized) {
      return NextResponse.json({ error: `Forbidden: Missing signature permission ${targetPerm}` }, { status: 403 })
    }

    const tenantId = auth.user.tenant_id || (auth.user as any)?.scope?.tenant_id || 'DEFAULT_TENANT'
    const userId = auth.user.id ? String(auth.user.id) : 'system'

    const result = await runWithRequestContext(
      { userId, tenantId, accessMode: 'user' },
      async () => {
        return signDocumentUseCase.execute({
          instanceId,
          targetPerm,
          signatureText,
          moduleCode,
          entityType,
          tenantId,
          user: {
            id: auth.user.id,
            name: auth.user.name,
            email: auth.user.email,
            designation: (auth.user as any).designation,
            roles: auth.user.roles,
            permissions: auth.user.permissions,
            tenant_id: tenantId,
          },
        })
      }
    )

    if (result.isFailure) {
      const err = String(result.error || '')
      if (err.includes('ENTITY_FROZEN')) {
        return forbidden(err)
      }
      return badRequest(result.error)
    }

    return ok(result.value)
  } catch (error: any) {
    console.error('Error signing document:', error)
    return serverError('Failed to apply signature to document', error.message)
  }
}
