// COALRR Auth — server-side session helpers (cookie-based, spec §1)
import { cookies, headers } from 'next/headers'
import { randomUUID } from 'crypto'
import { db } from '@/lib/db'
import { CITIZEN_SESSION_COOKIE, destroyCitizenSession } from '@/lib/citizen-auth'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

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
  aadhaar_hash?: string | null
  designation: string | null
  scope: any // EffectiveScope from UserScopeService
}

import { authService, userOrgScopeRepositoryExport } from '@/infrastructure/di/Container'
import { cache } from 'react'
import { UserScopeService } from '@/core/authorization/services/UserScopeService'
import { Audit } from '@/core/audit/services/AuditService'
import { getRealIp } from '@/core/audit/utils/getRealIp'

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
    .catch(() => {
      // Silently ignore — a missed touch is non-fatal; the session will just
      // expire slightly early on the next request. Never surface DB errors here.
    })
}

export const getCurrentUser = cache(async function (): Promise<AuthUser | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE)?.value

  // 1. Check employee session
  if (token) {
    const session = await db.auth_session.findUnique({
      where: { token },
      include: { user: true },
    })
    if (session && session.expires_at >= new Date()) {
      const u = session.user

      // Load full RBAC profile
      const roles = await authService.getUserRoles(u.id.toString())
      const permissions = await authService.getUserPermissions(u.id.toString())

      // Load Org Scope
      const activeScope = await userOrgScopeRepositoryExport.getActiveScopeByUserId(u.id.toString())
      const scope = UserScopeService.buildEffectiveScope(activeScope ? [activeScope] : [])

      return {
        id: u.id.toString(),
        tenant_id: u.tenant_id,
        roles,
        permissions,
        email: u.email,
        mobile: u.mobile,
        name: u.name,
        aadhaar_hash: u.aadhaar_hash,
        designation: u.designation,
        scope,
      }
    }
  }

  // 2. Check citizen session (dedicated realm for public citizens)
  const citizenToken = cookieStore.get(CITIZEN_SESSION_COOKIE)?.value
  if (citizenToken) {
    const citizenSession = await db.citizen_session.findUnique({
      where: { token: citizenToken },
    })
    if (citizenSession && citizenSession.expires_at >= new Date()) {
      const account = await db.citizen_account.findUnique({
        where: { id: citizenSession.citizen_id },
      })
      if (account && account.status === 'ACTIVE') {
        const plainMobile = account.mobile_number_enc
          ? IdentityCryptoService.decrypt(account.mobile_number_enc)
          : null

        return {
          id: account.id,
          tenant_id: 'public',
          roles: ['citizen'],
          permissions: ['citizen:read', 'citizen:write', 'form_i:claim:create', 'form_i:claim:read'],
          email: null,
          mobile: plainMobile,
          name: account.full_name,
          designation: 'Citizen / Land Owner',
          scope: {
            allTenants: false,
            tenantIds: ['public'],
            subsidiaryCodes: [],
            areaCodes: [],
            projectCodes: [],
          },
        }
      }
    }
  }

  return null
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
  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', path: '/', expires: expires_at, secure: process.env.NODE_ENV === 'production',
  })
  const u = await db.user.findUnique({ where: { user_id: numericId } })
  if (!u) throw new Error('user vanished')
    
  // Load full RBAC profile
  const userId = u.user_id.toString()
  const roles = await authService.getUserRoles(userId)
  const permissions = await authService.getUserPermissions(userId)

  // Load Org Scope
  const activeScope = await userOrgScopeRepositoryExport.getActiveScopeByUserId(userId)
  const scope = UserScopeService.buildEffectiveScope(activeScope ? [activeScope] : [])

  const h = await headers()
  const ipAddress = await getRealIp()
  const userAgent = h.get('user-agent') || null

  await Audit.logCustomAction({
    activity: 'User logged in',
    userId,
    ipAddress: ipAddress ?? undefined,
    userAgent: userAgent ?? undefined
  }).catch(() => {})

  return {
    id: userId, tenant_id: u.tenant_id,
    roles, permissions,
    email: u.email, mobile: u.mobile, name: u.name,
    designation: u.designation,
    scope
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
      await db.auth_session.deleteMany({ where: { token } }).catch(() => {})
    }
  }
  cookieStore.delete(SESSION_COOKIE)

  // Also destroy citizen session if any
  await destroyCitizenSession().catch(() => {})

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
  } catch (e) {}
}



