import { authService } from '@/infrastructure/di/Container'
import { getCurrentUser, type AuthUser } from '@/lib/auth'
import { unauthorized, forbidden } from '@/app/api/_lib'
import { isPrivileged } from '@/core/authorization/privilege'
import type { NextResponse } from 'next/server'

export type AuthorizeApiSuccess = {
  success: true
  user: AuthUser
}

export type AuthorizeApiFailure = {
  success: false
  response: NextResponse
}

export type AuthorizeApiResult = AuthorizeApiSuccess | AuthorizeApiFailure

/**
 * Route protection middleware for API route handlers and Server Actions.
 * Throws an error or returns a Next.js response.
 */
export async function authorize(permission: string, providedUserId?: string) {
  const user_id = providedUserId || (await getCurrentUser())?.id
  if (!user_id) {
    throw new Error('Unauthorized')
  }

  const hasAccess = await authService.can(user_id, permission)
  if (!hasAccess) {
    throw new Error(`Forbidden: requires permission ${permission}`)
  }
}

/**
 * API-friendly version that returns a Next.js Response if unauthorized,
 * or returns the user if authorized.
 */
import { headers } from 'next/headers'

export async function authorizeApi(permission: string | string[]): Promise<AuthorizeApiResult> {
  const h = await headers().catch(() => null)
  const referer = h?.get('referer') || ''
  const pathname = h?.get('x-pathname') || h?.get('x-invoke-path') || ''
  const isCitizenContext =
    referer.includes('/citizen') ||
    referer.includes('/api/citizen') ||
    pathname.startsWith('/citizen') ||
    pathname.startsWith('/api/citizen')

  const { getCurrentCitizen } = await import('@/lib/citizen-auth')
  const citizen = await getCurrentCitizen().catch(() => null)
  const user = await getCurrentUser().catch(() => null)

  // Explicit citizen routes/permissions: only authorized when visiting /citizen or /api/citizen/
  if (citizen && isCitizenContext) {
    const perms = Array.isArray(permission) ? permission : [permission]
    const citizenAllowedPerms = [
      'project.view',
      'claim.view',
      'claim.create',
      'claim.submit',
      'claim.edit',
      'document.view',
      'document.generate',
      'document.save',
    ]
    const hasAccess = perms.every(
      (p) =>
        citizenAllowedPerms.includes(p) ||
        p.startsWith('claim.') ||
        p.startsWith('document.')
    )
    if (hasAccess) {
      return {
        success: true,
        user: {
          id: citizen.id,
          email: `${citizen.pan_last4}@citizen.local`,
          name: citizen.full_name,
          mobile: citizen.mobile || '',
          pan_hash: citizen.pan_hash || '',
          pan_number: citizen.pan_number || null,
          pan_last4: citizen.pan_last4 || null,
          owner_id: citizen.owner_id || null,
          aadhaar_hash: citizen.pan_hash || '',
          roles: ['citizen'],
          permissions: citizenAllowedPerms,
          scope: { all: true, tenant_id: 'public' },
          tenant_id: 'public',
          is_citizen: true,
        } as any,
      }
    }
    const res = forbidden()
    return { success: false, response: res }
  }

  if (!user) {
    const res = unauthorized()
    return { success: false, response: res }
  }

  const perms = Array.isArray(permission) ? permission : [permission]
  const hasAccess = await authService.canAny(user.id, perms)

  if (!hasAccess) {
    if (process.env.DEBUG_AUTH === 'true') {
      console.debug(`[authorizeApi] Access denied: userId=${user.id}, required=${perms.join(',')}`)
    }
    const res = forbidden()
    return { success: false, response: res }
  }

  return { success: true, user }
}

/**
 * Module-aware API authorization that dynamically resolves required permissions
 * from module code and action (e.g. 'view', 'edit', 'sign', 'transition').
 */
export async function authorizeModuleApi(moduleCode: string, action: string = 'view'): Promise<AuthorizeApiResult> {
  const user = await getCurrentUser()
  if (!user) {
    const res = unauthorized()
    return { success: false, response: res }
  }

  // Privilege override = holding the wildcard permission (exact — never a
  // role-name heuristic; see docs/authorization.md).
  if (isPrivileged(user)) {
    return { success: true, user }
  }

  const { PermissionResolver } = await import('@/core/authorization/services/PermissionResolver')
  const hasAccess = PermissionResolver.hasPermission(user, moduleCode, action)

  if (!hasAccess) {
    const res = forbidden()
    return { success: false, response: res }
  }

  return { success: true, user }
}
