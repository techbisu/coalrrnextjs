import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'
import { authConfig } from '@/core/config/auth.config'
import { securityConfig } from '@/core/config/security.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { Container } from '@/core/di/Container'
import { db } from '@/lib/db'
import { Audit } from '@/core/audit/services/AuditService'
import {
  getCurrentCitizen,
  applySessionCookies,
  createCitizenSession,
  createCitizenSessionToken,
  destroyCitizenSession,
  clearCitizenCookiesOnResponse,
  CITIZEN_SESSION_COOKIE,
} from '@/lib/citizen-auth'
import { EdgeRateLimiter, edgeRateLimiter } from '@/infrastructure/security/EdgeRateLimiter'
import { proxy } from '@/proxy'

const { mockCookieStore, mockGetRealIp } = vi.hoisted(() => ({
  mockCookieStore: {
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
  },
  mockGetRealIp: vi.fn().mockResolvedValue('127.0.0.1'),
}))

vi.mock('next/headers', () => ({
  cookies: vi.fn(() => Promise.resolve(mockCookieStore)),
  headers: vi.fn(() => Promise.resolve(new Headers({ 'user-agent': 'vitest-security-suite' }))),
}))

vi.mock('@/core/audit/utils/getRealIp', () => ({
  getRealIp: mockGetRealIp,
}))

function buildRequest(
  url: string,
  options?: {
    method?: string
    headers?: Record<string, string>
    cookies?: Record<string, string>
  }
): NextRequest {
  const target = new URL(url)
  const reqHeaders = new Headers(options?.headers || {})
  if (!reqHeaders.has('host')) {
    reqHeaders.set('host', target.host || 'localhost:3000')
  }
  const req = new NextRequest(target, {
    method: options?.method || 'GET',
    headers: reqHeaders,
  })
  if (options?.cookies) {
    for (const [k, v] of Object.entries(options.cookies)) {
      req.cookies.set(k, v)
    }
  }
  return req
}

describe('Plan 15.05 — Citizen Session Lifecycle, Cookie Security, EdgeRateLimiter & Proxy Hardening', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    mockGetRealIp.mockResolvedValue('127.0.0.1')
    process.env = { ...originalEnv }
    edgeRateLimiter.reset()
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    vi.useRealTimers()
  })

  describe('getCurrentCitizen() & Citizen Cookie Lifecycle', () => {
    it('does NOT trigger DB auto-heal writes when pan_number_enc is a valid base64url AES-256-GCM token', async () => {
      const encPan = IdentityCryptoService.encrypt('ABCDE1234F')!
      expect(encPan).not.toContain(':')

      mockCookieStore.get.mockImplementation((name: string) => {
        if (name === CITIZEN_SESSION_COOKIE) return { value: 'sess-tok-valid-enc' }
        if (name === authConfig.cookies.citizenSessionTimestamp) {
          return { value: Date.now().toString() }
        }
        return undefined
      })

      vi.spyOn(Container.citizenRepository, 'findSessionByToken').mockResolvedValueOnce({
        id: 'sess-valid-1',
        citizen_id: 'cit-valid-1',
        token: 'sess-tok-valid-enc',
        expires_at: new Date(Date.now() + 3600_000),
        entry_ts: new Date(),
      })
      vi.spyOn(Container.citizenRepository, 'findAccountById').mockResolvedValueOnce({
        id: 'cit-valid-1',
        owner_id: 'own-1',
        pan_hash: IdentityCryptoService.hashPAN('ABCDE1234F')!,
        full_name: 'Valid Encrypted Citizen',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        pan_number_enc: encPan,
        mobile_number_enc: IdentityCryptoService.encrypt('9876543210'),
      })

      const upsertSpy = vi.spyOn(Container.citizenRepository, 'upsertAccount')
      const dbAccountUpdateSpy = vi.spyOn(db.account, 'update')

      const citizen = await getCurrentCitizen()
      expect(citizen).not.toBeNull()
      expect(citizen?.pan_number).toBe('ABCDE1234F')
      expect(upsertSpy).not.toHaveBeenCalled()
      expect(dbAccountUpdateSpy).not.toHaveBeenCalled()
    })

    it('enforces server-side idle timeout using session activity even if client timestamp cookie is absent or forged fresh', async () => {
      const expiredServerActivity = new Date(
        Date.now() - (authConfig.idleTimeout.citizenMinutes + 5) * 60_000
      )
      mockCookieStore.get.mockImplementation((name: string) => {
        if (name === CITIZEN_SESSION_COOKIE) return { value: 'sess-tok-server-idle' }
        // Client tries to present a fresh timestamp cookie while DB entry_ts/last_activity_at is stale
        if (name === authConfig.cookies.citizenSessionTimestamp) {
          return { value: Date.now().toString() }
        }
        return undefined
      })

      vi.spyOn(Container.citizenRepository, 'findSessionByToken').mockResolvedValueOnce({
        id: 'sess-idle-srv',
        citizen_id: 'cit-idle-srv',
        token: 'sess-tok-server-idle',
        expires_at: new Date(Date.now() + 3600_000),
        entry_ts: expiredServerActivity,
        last_activity_at: expiredServerActivity,
      } as any)
      const deleteSpy = vi
        .spyOn(Container.citizenRepository, 'deleteSessionByToken')
        .mockResolvedValueOnce(undefined)
      const auditSpy = vi.spyOn(Audit, 'logCustomAction').mockResolvedValueOnce(undefined as any)
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        const citizen = await getCurrentCitizen()
        expect(citizen).toBeNull()
        expect(deleteSpy).toHaveBeenCalledWith('sess-tok-server-idle')
        expect(mockCookieStore.set).toHaveBeenCalledWith(
          CITIZEN_SESSION_COOKIE,
          '',
          expect.objectContaining({ maxAge: 0, httpOnly: true, path: '/' })
        )
        expect(mockCookieStore.set).toHaveBeenCalledWith(
          authConfig.cookies.citizenSessionTimestamp,
          '',
          expect.objectContaining({ maxAge: 0, httpOnly: true, path: '/' })
        )
        expect(auditSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: 'cit-idle-srv',
            activity: 'Citizen session expired (inactivity timeout)',
          })
        )
        expect(warnSpy).toHaveBeenCalledWith(
          '[citizen-auth] Citizen session expired due to inactivity',
          expect.objectContaining({ citizen_id: 'cit-idle-srv' })
        )
      } finally {
        warnSpy.mockRestore()
        auditSpy.mockRestore()
        deleteSpy.mockRestore()
      }
    })

    it('applySessionCookies() and createCitizenSession() set httpOnly: true on citizenSessionTimestamp', async () => {
      vi.spyOn(Container.citizenRepository, 'createSession').mockResolvedValue({
        id: 'sess-new-1',
        citizen_id: 'cit-1',
        token: 'tok-new-1',
        expires_at: new Date(Date.now() + 3600_000),
      })
      vi.spyOn(Audit, 'logCustomAction').mockResolvedValue(undefined as any)

      const sess = await createCitizenSessionToken('cit-1')
      const res = applySessionCookies(NextResponse.json({ ok: true }), sess)

      const sessionCookie = res.cookies.get(authConfig.cookies.citizenSession)
      const tsCookie = res.cookies.get(authConfig.cookies.citizenSessionTimestamp)
      expect(sessionCookie?.httpOnly).toBe(true)
      expect(tsCookie?.httpOnly).toBe(true)
      expect(tsCookie?.sameSite).toBe('lax')
      expect(tsCookie?.path).toBe('/')

      await createCitizenSession('cit-1')
      expect(mockCookieStore.set).toHaveBeenCalledWith(
        authConfig.cookies.citizenSessionTimestamp,
        expect.any(String),
        expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/' })
      )
    })

    it('destroyCitizenSession() and clearCitizenCookiesOnResponse() expire both cookies with maxAge: 0 and epoch-0 expires', async () => {
      mockCookieStore.get.mockReturnValueOnce({ value: 'tok-to-destroy' })
      const deleteSpy = vi
        .spyOn(Container.citizenRepository, 'deleteSessionByToken')
        .mockResolvedValueOnce(undefined)

      await destroyCitizenSession()
      expect(deleteSpy).toHaveBeenCalledWith('tok-to-destroy')

      for (const cookieName of [
        CITIZEN_SESSION_COOKIE,
        authConfig.cookies.citizenSessionTimestamp,
      ]) {
        expect(mockCookieStore.set).toHaveBeenCalledWith(
          cookieName,
          '',
          expect.objectContaining({
            maxAge: 0,
            path: '/',
            httpOnly: true,
            expires: new Date(0),
          })
        )
      }

      const response = clearCitizenCookiesOnResponse(NextResponse.json({ ok: true }))
      for (const cookieName of [
        CITIZEN_SESSION_COOKIE,
        authConfig.cookies.citizenSessionTimestamp,
      ]) {
        const cleared = response.cookies.get(cookieName)
        expect(cleared?.value).toBe('')
        expect(cleared?.maxAge).toBe(0)
        expect(cleared?.httpOnly).toBe(true)
        const expires = cleared?.expires
        expect(expires instanceof Date ? expires.getTime() : expires).toBe(0)
      }
    })
  })

  describe('EdgeRateLimiter Hardening', () => {
    it.each([
      ['/api/citizen/auth/verify', false, 'auth'],
      ['/api/citizen/auth/verify', true, 'auth'],
      ['/api/citizen/auth/kyc-lookup', false, 'auth'],
      ['/api/citizen/auth/kyc-lookup', true, 'auth'],
      ['/api/citizen/auth/login', true, 'auth'],
      ['/api/citizen/nomination/kyc-lookup', true, 'auth'],
      ['/api/citizen/claims', true, 'citizen'],
    ] as const)(
      'classifies %s (hasCitizenSession=%s) strictly under tier "%s"',
      (pathname, hasCitizenSession, expectedTier) => {
        expect(edgeRateLimiter.getTierForPath(pathname, { hasCitizenSession })).toBe(expectedTier)
      }
    )

    it('pins store on globalThis.__coalrrEdgeRateLimitStore and prunes expired buckets before evicting live entries', () => {
      vi.useFakeTimers()
      const baseTime = new Date('2026-12-03T10:00:00Z')
      vi.setSystemTime(baseTime)

      const limiterA = new EdgeRateLimiter()
      const limiterB = new EdgeRateLimiter()
      const originalMax = securityConfig.edgeRateLimiterMaxEntries
      ;(securityConfig as { edgeRateLimiterMaxEntries: number }).edgeRateLimiterMaxEntries = 3

      try {
        limiterA.reset()
        // Fill 2 entries under 'auth' (15 min window) and 1 under 'citizen' (1 min window)
        limiterA.check('expired-candidate', 'citizen')
        vi.setSystemTime(new Date(baseTime.getTime() + securityConfig.rateLimiter.citizen.windowMs + 5_000))
        limiterA.check('live-1', 'auth')
        limiterA.check('live-2', 'auth')

        // Adding a 4th distinct key hits maxEntries=3: expired 'citizen:expired-candidate' must be evicted first,
        // preserving both 'auth:live-1' and 'auth:live-2'
        limiterB.check('live-3', 'auth')

        const store = (globalThis as unknown as {
          __coalrrEdgeRateLimitStore?: Map<string, { count: number; resetAt: number }>
        }).__coalrrEdgeRateLimitStore

        expect(store).toBeDefined()
        expect(store?.size).toBeLessThanOrEqual(3)
        expect(store?.has('citizen:expired-candidate')).toBe(false)
        expect(store?.has('auth:live-1')).toBe(true)
        expect(store?.has('auth:live-2')).toBe(true)
        expect(store?.has('auth:live-3')).toBe(true)
      } finally {
        ;(securityConfig as { edgeRateLimiterMaxEntries: number }).edgeRateLimiterMaxEntries = originalMax
        limiterA.reset()
      }
    })
  })

  describe('proxy() Dual-Cookie Isolation & Logout Non-Resurrection', () => {
    it('does not skip inactivity enforcement on dual-cookie requests and cleans up expired secondary realm cookies', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        const now = Date.now()
        const expiredStaffTs = (now - (authConfig.idleTimeout.enterpriseMinutes + 5) * 60_000).toString()
        const expiredCitizenTs = (now - (authConfig.idleTimeout.citizenMinutes + 5) * 60_000).toString()
        const freshTs = now.toString()

        // 1. Staff path with expired staff cookie + fresh citizen cookie -> must still reject 401 (no bypass)
        const staffRes = proxy(
          buildRequest('http://localhost:3000/api/proposals', {
            cookies: {
              [authConfig.cookies.session]: 'staff-tok',
              [authConfig.cookies.sessionTimestamp]: expiredStaffTs,
              [authConfig.cookies.citizenSession]: 'cit-tok',
              [authConfig.cookies.citizenSessionTimestamp]: freshTs,
            },
          })
        )
        expect(staffRes.status).toBe(401)
        expect(warnSpy).toHaveBeenCalledWith(
          '[proxy] Session expired due to inactivity',
          expect.objectContaining({ realm: 'staff', pathname: '/api/proposals' })
        )

        // 2. Citizen path with expired citizen cookie + fresh staff cookie -> must reject 401 (no bypass)
        const citizenRes = proxy(
          buildRequest('http://localhost:3000/api/citizen/claims', {
            cookies: {
              [authConfig.cookies.session]: 'staff-tok',
              [authConfig.cookies.sessionTimestamp]: freshTs,
              [authConfig.cookies.citizenSession]: 'cit-tok',
              [authConfig.cookies.citizenSessionTimestamp]: expiredCitizenTs,
            },
          })
        )
        expect(citizenRes.status).toBe(401)

        // 3. Citizen path with fresh citizen cookie + expired secondary staff cookie -> succeeds & expires staff cookies
        const mixedValidCitizenRes = proxy(
          buildRequest('http://localhost:3000/api/citizen/claims', {
            cookies: {
              [authConfig.cookies.session]: 'staff-tok',
              [authConfig.cookies.sessionTimestamp]: expiredStaffTs,
              [authConfig.cookies.citizenSession]: 'cit-tok',
              [authConfig.cookies.citizenSessionTimestamp]: freshTs,
            },
          })
        )
        expect(mixedValidCitizenRes.status).toBe(200)
        expect(mixedValidCitizenRes.cookies.get(authConfig.cookies.session)?.maxAge).toBe(0)
        expect(mixedValidCitizenRes.cookies.get(authConfig.cookies.sessionTimestamp)?.maxAge).toBe(0)
        expect(mixedValidCitizenRes.cookies.get(authConfig.cookies.citizenSessionTimestamp)?.value).toBeTruthy()
      } finally {
        warnSpy.mockRestore()
      }
    })

    it('never resurrects coalrr_citizen_session_ts on POST /api/citizen/auth/logout', () => {
      const logoutReq = buildRequest('http://localhost:3000/api/citizen/auth/logout', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000' },
        cookies: {
          [authConfig.cookies.citizenSession]: 'active-cit-tok',
          [authConfig.cookies.citizenSessionTimestamp]: Date.now().toString(),
        },
      })

      const res = proxy(logoutReq)
      expect(res.status).toBe(200)
      expect(res.cookies.get(authConfig.cookies.citizenSessionTimestamp)).toBeUndefined()
    })
  })
})
