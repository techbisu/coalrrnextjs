import { authService } from '@/infrastructure/di/Container'
import { getCurrentUser, type AuthUser } from '@/lib/auth'
import { unauthorized, forbidden } from '@/app/api/_lib'
import { isPrivileged } from '@/core/authorization/privilege'
import { CITIZEN_CAPABILITIES } from '@/core/authorization/config/citizen-capabilities.config'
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
 *
 * Security model:
 *  - Citizen sessions are verified exclusively via the cryptographically-signed
 *    `coalrr_citizen_session` cookie. HTTP headers (Referer, X-Pathname) are NOT
 *    used for permission resolution — they are trivially spoofable.
 *  - Citizens may only exercise the specific capabilities in CITIZEN_CAPABILITIES.
 *    No wildcard prefix matching (claim.*, document.*) is permitted.
 */
export async function authorizeApi(permission: string | string[]): Promise<AuthorizeApiResult> {
  // NOTE: Referer / pathname headers are NOT used for authorization decisions —
  // they are trivially spoofable by any HTTP client and must never be treated as
  // a security boundary. Only the cryptographically-verified session cookie is trusted.
  const { getCurrentCitizen } = await import('@/lib/citizen-auth')
  const citizen = await getCurrentCitizen().catch(() => null)
  const user = await getCurrentUser().catch(() => null)

  // Citizen session guard — only valid for explicitly verified citizen sessions.
  // NOTE: Referer/pathname headers are intentionally NOT used for permission resolution
  // as they are trivially spoofable. Only a live citizen session cookie is trusted.
  if (citizen) {
    const perms = Array.isArray(permission) ? permission : [permission]
    const citizenAllowedPerms = CITIZEN_CAPABILITIES as readonly string[]
    // Strict allowlist: citizens may ONLY hold the specific capabilities defined in
    // CITIZEN_CAPABILITIES. Any permission outside this set returns 403 immediately.
    // Wildcard prefixes such as `claim.*` and `document.*` are intentionally removed
    // to prevent privilege escalation (e.g. claim.approve, claim.certify, document.admin).
    const hasAccess = perms.every((p) => citizenAllowedPerms.includes(p))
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
          permissions: [...CITIZEN_CAPABILITIES],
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
