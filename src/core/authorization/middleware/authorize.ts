import { authService } from '@/infrastructure/di/Container'
import { getCurrentUser, type AuthUser } from '@/lib/auth'
import { unauthorized, forbidden, serverError } from '@/app/api/_lib'
import { isPrivileged } from '@/core/authorization/privilege'
import { CITIZEN_CAPABILITIES } from '@/core/authorization/config/citizen-capabilities.config'
import { ROLE_NAMES } from '@/core/config/rbac.config'
import { rethrowIfNextControlFlowError } from '@/lib/utils/nextjs-errors'
import type { NextResponse } from 'next/server'

export interface AuthorizeApiOptions {
  /**
   * Explicitly opt in (`true`) on dual-realm endpoints that permit verified
   * citizen sessions (`coalrr_citizen_session`) evaluated against `CITIZEN_CAPABILITIES`.
   * Defaults to `false` (fail-closed) so staff-only routes never admit citizens.
   */
  allowCitizen?: boolean
}

export type AuthorizedApiUser = AuthUser & {
  is_citizen?: boolean
  pan_hash?: string
  pan_number?: string | null
  pan_last4?: string | null
  owner_id?: string | null
  aadhaar_hash?: string
}

export type AuthorizeApiSuccess = {
  success: true
  user: AuthorizedApiUser
}

export type AuthorizeApiFailure = {
  success: false
  response: NextResponse
}

export type AuthorizeApiResult = AuthorizeApiSuccess | AuthorizeApiFailure

export function isCitizenAuthUser(user: { is_citizen?: boolean } | null | undefined): boolean {
  return user?.is_citizen === true
}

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
 * Security model (DEC-3):
 *  - Citizen sessions are verified exclusively via the cryptographically-signed
 *    `coalrr_citizen_session` cookie. HTTP headers (Referer, X-Pathname) are NOT
 *    used for permission resolution — they are trivially spoofable.
 *  - Staff-only endpoints (`options?.allowCitizen !== true`) reject citizen-only
 *    sessions with 403 Forbidden.
 *  - Dual-realm endpoints (`options?.allowCitizen === true`) evaluate citizen
 *    capability OR-arrays (`some`) strictly against `CITIZEN_CAPABILITIES`,
 *    never matching wildcard `'*'`.
 *  - If both citizen and enterprise sessions exist simultaneously, a security
 *    warning is logged and identities are never merged or elevated.
 */
export async function authorizeApi(
  permission: string | string[],
  options?: AuthorizeApiOptions
): Promise<AuthorizeApiResult> {
  const { getCurrentCitizen } = await import('@/lib/citizen-auth')
  const citizen = await getCurrentCitizen().catch((err) => {
    rethrowIfNextControlFlowError(err)
    console.warn('[authorizeApi] Failed to resolve citizen session:', err)
    return null
  })
  const user = await getCurrentUser().catch((err) => {
    rethrowIfNextControlFlowError(err)
    console.warn('[authorizeApi] Failed to resolve enterprise user session:', err)
    return null
  })

  const allowCitizen = options?.allowCitizen === true
  const perms = Array.isArray(permission) ? permission : [permission]

  if (citizen && user) {
    console.warn(
      '[authorizeApi] Dual-realm session collision detected (both citizen and enterprise sessions active)',
      { citizenId: citizen.id, staffUserId: user.id, allowCitizen }
    )
  }

  // Dual-realm endpoint opted into citizen access: prefer strict citizen identity
  // when citizen session is present so citizen capabilities never silently elevate
  // to staff permissions.
  if (citizen && allowCitizen) {
    const citizenAllowedPerms = CITIZEN_CAPABILITIES as readonly string[]
    // Evaluate OR-arrays consistently with staff `canAny`, while forbidding '*'
    const hasAccess = perms.some((p) => p !== '*' && citizenAllowedPerms.includes(p))
    if (hasAccess) {
      return {
        success: true,
        user: {
          id: citizen.id,
          email: `${citizen.pan_last4}@citizen.local`,
          name: citizen.full_name,
          mobile: citizen.mobile || '',
          designation: null,
          pan_hash: citizen.pan_hash || '',
          pan_number: citizen.pan_number || null,
          pan_last4: citizen.pan_last4 || null,
          owner_id: citizen.owner_id || null,
          aadhaar_hash: citizen.pan_hash || '',
          roles: [ROLE_NAMES.CITIZEN],
          permissions: [...CITIZEN_CAPABILITIES],
          scope: { all: false, tenant_id: 'public' },
          tenant_id: 'public',
          is_citizen: true,
        },
      }
    }
    return { success: false, response: forbidden() }
  }

  // Staff-only endpoint (or allowCitizen not opted in): reject citizen-only sessions.
  if (!user) {
    if (citizen) {
      return { success: false, response: forbidden() }
    }
    return { success: false, response: unauthorized() }
  }

  let hasAccess = false
  try {
    hasAccess = await authService.canAny(user.id, perms)
  } catch (err: any) {
    console.error('[authorizeApi] Permission lookup failed:', err.message)
    return { success: false, response: serverError('authorization.lookup_failed') }
  }

  if (!hasAccess) {
    if (process.env.DEBUG_AUTH === 'true') {
      console.debug(`[authorizeApi] Access denied: userId=${user.id}, required=${perms.join(',')}`)
    }
    return { success: false, response: forbidden() }
  }

  return { success: true, user }
}

/**
 * Module-aware API authorization that dynamically resolves required permissions
 * from module code and action (e.g. 'view', 'edit', 'sign', 'transition').
 * Strictly staff-only: rejects citizen sessions with 403 Forbidden.
 */
export async function authorizeModuleApi(moduleCode: string, action: string = 'view'): Promise<AuthorizeApiResult> {
  const { getCurrentCitizen } = await import('@/lib/citizen-auth')
  const citizen = await getCurrentCitizen().catch((err) => {
    rethrowIfNextControlFlowError(err)
    console.warn('[authorizeModuleApi] Failed to resolve citizen session:', err)
    return null
  })
  const user = await getCurrentUser().catch((err) => {
    rethrowIfNextControlFlowError(err)
    console.warn('[authorizeModuleApi] Failed to resolve enterprise user session:', err)
    return null
  })

  if (citizen && user) {
    console.warn(
      '[authorizeModuleApi] Dual-realm session collision detected (both citizen and enterprise sessions active)',
      { citizenId: citizen.id, staffUserId: user.id, moduleCode, action }
    )
  }

  if (!user) {
    if (citizen) {
      return { success: false, response: forbidden() }
    }
    return { success: false, response: unauthorized() }
  }

  // Privilege override = holding the wildcard permission (exact — never a
  // role-name heuristic; see docs/authorization.md).
  if (isPrivileged(user)) {
    return { success: true, user }
  }

  const { PermissionResolver } = await import('@/core/authorization/services/PermissionResolver')
  const hasAccess = PermissionResolver.hasPermission(user, moduleCode, action)

  if (!hasAccess) {
    return { success: false, response: forbidden() }
  }

  return { success: true, user }
}
