import { authService } from '@/infrastructure/di/Container'
import { getCurrentUser } from '@/lib/auth'
import { unauthorized, forbidden } from '@/app/api/_lib'
import { isPrivileged } from '@/core/authorization/privilege'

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
export async function authorizeApi(permission: string | string[]) {
  const user = await getCurrentUser()
  if (!user) {
    const { getCurrentCitizen } = await import('@/lib/citizen-auth')
    const citizen = await getCurrentCitizen().catch(() => null)
    if (citizen) {
      const perms = Array.isArray(permission) ? permission : [permission]
      const citizenAllowedPerms = [
        'project.view',
        'claim.view',
        'claim.create',
        'claim.submit',
        'claim.edit',
        'dashboard.view',
        'document.view',
        'document.generate',
        'document.save',
        '*',
      ]
      const hasAccess = perms.some(
        (p) =>
          citizenAllowedPerms.includes(p) ||
          p.startsWith('claim.') ||
          p.startsWith('document.') ||
          p === 'project.view' ||
          p === 'dashboard.view'
      )
      if (hasAccess) {
        return {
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
    }
    return { error: unauthorized() }
  }

  const perms = Array.isArray(permission) ? permission : [permission]
  const hasAccess = await authService.canAny(user.id, perms)
  if (!hasAccess) {
    return { error: forbidden() }
  }

  return { user }
}

/**
 * Module-aware API authorization that dynamically resolves required permissions
 * from module code and action (e.g. 'view', 'edit', 'sign', 'transition').
 */
export async function authorizeModuleApi(moduleCode: string, action: string = 'view') {
  const user = await getCurrentUser()
  if (!user) {
    const { getCurrentCitizen } = await import('@/lib/citizen-auth')
    const citizen = await getCurrentCitizen().catch(() => null)
    if (citizen) {
      return {
        user: {
          id: citizen.id,
          email: `${citizen.pan_last4}@citizen.local`,
          name: citizen.full_name,
          roles: ['citizen'],
          permissions: ['*'],
          scope: { all: true, tenant_id: 'public' },
          is_citizen: true,
        } as any,
      }
    }
    return { error: unauthorized() }
  }

  // Privilege override = holding the wildcard permission (exact — never a
  // role-name heuristic; see docs/authorization.md).
  if (isPrivileged(user)) {
    return { user }
  }

  const { PermissionResolver } = await import('@/core/authorization/services/PermissionResolver')
  const hasAccess = PermissionResolver.hasPermission(user, moduleCode, action)

  if (!hasAccess) {
    return { error: forbidden() }
  }

  return { user }
}
