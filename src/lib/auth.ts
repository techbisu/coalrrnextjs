// COALRR Auth — server-side session helpers (cookie-based, spec §1)
import { cookies, headers } from 'next/headers'
import { randomUUID } from 'crypto'
import { db } from '@/lib/db'
import { securityConfig } from '@/core/config/security.config'

export const SESSION_COOKIE = 'coalrr_session'
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

export interface AuthUser {
  id: string
  tenant_id: string | null
  roles: string[]
  permissions: string[]
  email: string | null
  mobile: string | null
  name: string
  designation: string | null
  scope: any // EffectiveScope from UserScopeService
  scope_details?: UserScopeDetails | null
}

import { authService, userOrgScopeRepositoryExport } from '@/infrastructure/di/Container'
import { cache } from 'react'
import { UserScopeService, type UserScopeDetails } from '@/core/authorization/services/UserScopeService'
import { Audit } from '@/core/audit/services/AuditService'
import { getRealIp } from '@/core/audit/utils/getRealIp'
import { rethrowIfNextControlFlowError } from '@/lib/utils/nextjs-errors'
import { isCookieSecure } from '@/lib/utils/cookie'

/**
 * Determine inactivity timeout in ms based on user realm.
 * Enterprise (tenant_id present) → shorter; Citizen (no tenant) → longer.
 */
function getInactivityTimeoutMs(isEnterprise: boolean): number {
  const cfg = securityConfig.inactivityTimeout
  return (isEnterprise ? cfg.enterpriseMinutes : cfg.citizenMinutes) * 60 * 1000
}

/**
 * Fire-and-forget debounced activity touch.
 * Updates last_activity_at only if the last update was > debounce window ago,
 * preventing a DB write on every single request.
 */
function touchActivityAsync(sessionId: string, lastActivity: Date): void {
  const now = Date.now()
  const debounceMs = securityConfig.sessionActivityDebounceMs
  if (now - lastActivity.getTime() < debounceMs) return // still within debounce window

  // Fire-and-forget — do NOT await; this must never block the response
  db.auth_session
    .update({
      where: { auth_session_id: sessionId },
      data: { last_activity_at: new Date(now) },
    })
    .catch((err) => {
      // Non-fatal; debounced warning avoids per-request log spam
      console.warn('[auth] Non-fatal error updating session last_activity_at:', err)
    })
}

export const getCurrentUser = cache(async function (): Promise<AuthUser | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE)?.value
  if (!token) return null

  const session = await db.auth_session.findUnique({
    where: { token },
    include: { user: true },
  })

  // 1. Hard expiry check (absolute TTL)
  if (!session || session.expires_at < new Date()) return null

  // 2. Inactivity timeout check (sliding window)
  const isEnterprise = !!session.user.tenant_id
  const timeoutMs = getInactivityTimeoutMs(isEnterprise)
  const idleMs = Date.now() - session.last_activity_at.getTime()
  if (idleMs > timeoutMs) {
    // Session timed out due to inactivity — destroy and log
    await db.auth_session.deleteMany({ where: { token } }).catch((err) => {
      console.warn('[auth] Failed to delete idle-expired session from DB:', err)
    })
    // Best-effort cookie clear. In Server Component render contexts (e.g.
    // DashboardLayout) Next.js forbids cookie mutation and throws — that is
    // expected and harmless: the auth_session row is already deleted above, so
    // the stale cookie is inert (its token resolves to no session). Route
    // Handlers and Server Actions clear it successfully on their next response.
    try {
      ;(await cookies()).delete(SESSION_COOKIE)
    } catch (err) {
      rethrowIfNextControlFlowError(err)
      // Intentionally silent — see comment above.
    }

    // Audit the forced logout — fire-and-forget
    const ipAddress = await getRealIp().catch((err) => {
      rethrowIfNextControlFlowError(err)
      console.warn('[auth] Failed to resolve client IP for idle expiry audit:', err)
      return undefined
    })
    Audit.logCustomAction({
      activity: 'Session expired (inactivity timeout)',
      userId: session.user_id.toString(),
      ipAddress: ipAddress ?? undefined,
    }).catch((err) => {
      console.warn('[auth] Failed to audit idle-expired session:', err)
    })

    return null
  }

  // 3. Debounced activity touch — updates last_activity_at in the background
  touchActivityAsync(session.auth_session_id, session.last_activity_at)

  const u = session.user

  // Load full RBAC profile
  const userId = u.user_id.toString()
  const roles = await authService.getUserRoles(userId)
  const permissions = await authService.getUserPermissions(userId)

  // Load Org Scope
  const activeScopes = typeof userOrgScopeRepositoryExport.getActiveScopesByUserId === 'function'
    ? await userOrgScopeRepositoryExport.getActiveScopesByUserId(userId)
    : await userOrgScopeRepositoryExport.getActiveScopeByUserId(userId).then(s => s ? [s] : [])
  const scope = UserScopeService.buildEffectiveScope(activeScopes)
  const scope_details = UserScopeService.resolveScopeDetails({ roles, permissions, scope })

  return {
    id: userId, tenant_id: u.tenant_id,
    roles, permissions,
    email: u.email, mobile: u.mobile, name: u.name,
    designation: u.designation,
    scope,
    scope_details,
  }
})

export async function createSession(user_id: string): Promise<AuthUser> {
  const token = randomUUID()
  const expires_at = new Date(Date.now() + SESSION_TTL_MS)
  const numericId = parseInt(user_id, 10);
  if (isNaN(numericId)) throw new Error('Invalid user ID');
  await db.auth_session.create({
    data: {
      auth_session_id: randomUUID(),
      token,
      user_id: numericId,
      expires_at,
      last_activity_at: new Date(), // sliding-window start
      updt_ts: new Date(),
    },
  })
  const h = await headers()
  let reqProto = h.get('x-forwarded-proto')
  if (!reqProto) {
    const originOrRef = h.get('origin') || h.get('referer')
    if (originOrRef?.startsWith('https://')) reqProto = 'https'
    else if (originOrRef?.startsWith('http://')) reqProto = 'http'
  }
  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', path: '/', expires: expires_at, secure: isCookieSecure(reqProto),
  })
  const u = await db.user.findUnique({ where: { user_id: numericId } })
  if (!u) throw new Error('user vanished')
    
  // Load full RBAC profile
  const userId = u.user_id.toString()
  const roles = await authService.getUserRoles(userId)
  const permissions = await authService.getUserPermissions(userId)

  // Load Org Scope
  const activeScopes = typeof userOrgScopeRepositoryExport.getActiveScopesByUserId === 'function'
    ? await userOrgScopeRepositoryExport.getActiveScopesByUserId(userId)
    : await userOrgScopeRepositoryExport.getActiveScopeByUserId(userId).then(s => s ? [s] : [])
  const scope = UserScopeService.buildEffectiveScope(activeScopes)
  const scope_details = UserScopeService.resolveScopeDetails({ roles, permissions, scope })

  const ipAddress = await getRealIp()
  const userAgent = h.get('user-agent') || null

  await Audit.logCustomAction({
    activity: 'User logged in',
    userId,
    ipAddress: ipAddress ?? undefined,
    userAgent: userAgent ?? undefined
  }).catch((err) => {
    console.warn('[auth] Failed to audit user login:', err)
  })

  return {
    id: userId, tenant_id: u.tenant_id,
    roles, permissions,
    email: u.email, mobile: u.mobile, name: u.name,
    designation: u.designation,
    scope,
    scope_details,
  }
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE)?.value
  let userId = 'system'
  if (token) {
    const session = await db.auth_session.findUnique({ where: { token } })
    if (session) {
      userId = session.user_id.toString()
      await db.auth_session.deleteMany({ where: { token } }).catch((err) => {
        console.warn('[auth] Failed to delete session on logout:', err)
      })
    }
  }
  cookieStore.delete(SESSION_COOKIE)

  try {
    const h = await headers()
    const ipAddress = await getRealIp()
    const userAgent = h.get('user-agent') || null

    await Audit.logCustomAction({
      activity: 'User logged out',
      userId,
      ipAddress: ipAddress ?? undefined,
      userAgent: userAgent ?? undefined
    })
  } catch (err) {
    rethrowIfNextControlFlowError(err)
    console.warn('[auth] Failed to audit user logout:', err)
  }
}


