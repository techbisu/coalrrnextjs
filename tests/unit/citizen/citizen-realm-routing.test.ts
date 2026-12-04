import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { proxy as middleware } from '@/proxy'
import { authConfig } from '@/core/config/auth.config'
import { securityConfig } from '@/core/config/security.config'
import { EdgeRateLimiter, edgeRateLimiter } from '@/infrastructure/security/EdgeRateLimiter'
import { GET as getAuthMe } from '@/app/api/auth/me/route'
import * as authLib from '@/lib/auth'

function createRequest(
  url: string,
  options?: {
    headers?: Record<string, string>
    cookies?: Record<string, string>
    method?: string
  }
): NextRequest {
  const reqUrl = new URL(url)
  const reqHeaders = new Headers(options?.headers || {})
  if (!reqHeaders.has('host')) {
    reqHeaders.set('host', reqUrl.host || 'localhost:3000')
  }
  const req = new NextRequest(reqUrl, {
    method: options?.method || 'GET',
    headers: reqHeaders,
  })
  if (options?.cookies) {
    for (const [name, val] of Object.entries(options.cookies)) {
      req.cookies.set(name, val)
    }
  }
  return req
}

describe('Citizen & ECL Internal Portal Realm Routing Separation (DEC-3 & DEC-38)', () => {
  beforeEach(() => {
    edgeRateLimiter.reset()
  })

  describe('Layer 1: Edge Boundary & Proxy Redirection', () => {
    it('redirects citizen visiting / to /citizen', () => {
      const req = createRequest('http://localhost:3000/', {
        cookies: {
          [authConfig.cookies.citizenSession]: 'cit-session-123',
          [authConfig.cookies.citizenSessionTimestamp]: Date.now().toString(),
        },
      })
      const res = middleware(req)
      expect(res.status).toBe(307)
      expect(res.headers.get('location')).toBe('http://localhost:3000/citizen')
    })

    it('redirects citizen visiting /proposals or /paf-census to /citizen', () => {
      const internalRoutes = [
        'http://localhost:3000/proposals',
        'http://localhost:3000/proposals/PRJ-001',
        'http://localhost:3000/paf-census',
        'http://localhost:3000/paf-census/families',
        'http://localhost:3000/claims',
        'http://localhost:3000/payrolls',
        'http://localhost:3000/disbursement',
        'http://localhost:3000/admin/settings',
      ]

      for (const route of internalRoutes) {
        const req = createRequest(route, {
          cookies: {
            [authConfig.cookies.citizenSession]: 'cit-session-123',
            [authConfig.cookies.citizenSessionTimestamp]: Date.now().toString(),
          },
        })
        const res = middleware(req)
        expect(res.status).toBe(307)
        expect(res.headers.get('location')).toBe('http://localhost:3000/citizen')
      }
    })

    it('redirects enterprise staff visiting /citizen to /', () => {
      const citizenRoutes = [
        'http://localhost:3000/citizen',
        'http://localhost:3000/citizen/family',
        'http://localhost:3000/citizen/nomination',
        'http://localhost:3000/citizen/portal',
      ]

      for (const route of citizenRoutes) {
        const req = createRequest(route, {
          cookies: {
            [authConfig.cookies.session]: 'staff-session-456',
            [authConfig.cookies.sessionTimestamp]: Date.now().toString(),
          },
        })
        const res = middleware(req)
        expect(res.status).toBe(307)
        expect(res.headers.get('location')).toBe('http://localhost:3000/')
      }
    })

    it('does not intercept public static assets or API routes with UI page redirects', () => {
      // API routes should not be redirected to /citizen or /
      const citizenApiReq = createRequest('http://localhost:3000/api/citizen/auth/me', {
        cookies: {
          [authConfig.cookies.citizenSession]: 'cit-session-123',
          [authConfig.cookies.citizenSessionTimestamp]: Date.now().toString(),
        },
      })
      const citizenApiRes = middleware(citizenApiReq)
      expect(citizenApiRes.status).toBe(200)

      const staffApiReq = createRequest('http://localhost:3000/api/proposals', {
        cookies: {
          [authConfig.cookies.session]: 'staff-session-456',
          [authConfig.cookies.sessionTimestamp]: Date.now().toString(),
        },
      })
      const staffApiRes = middleware(staffApiReq)
      expect(staffApiRes.status).toBe(200)
    })

    it('allows unauthenticated visitors to access /citizen and /login without redirection', () => {
      const citReq = createRequest('http://localhost:3000/citizen')
      const citRes = middleware(citReq)
      expect(citRes.status).toBe(200)

      const loginReq = createRequest('http://localhost:3000/login')
      const loginRes = middleware(loginReq)
      expect(loginRes.status).toBe(200)
    })
  })

  describe('Layer 3: SSoT Realm Isolation in /api/auth/me', () => {
    it('returns user: null when only a citizen session exists (no citizen spoofing)', async () => {
      // Mock getCurrentUser to return null (no enterprise user logged in)
      vi.spyOn(authLib, 'getCurrentUser').mockResolvedValue(null)

      const res = await getAuthMe()
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.user).toBeNull()
    })
  })

  describe('Layer 4: Plan 15.01 Hardening — EdgeRateLimiter & Proxy Dual-Cookie / Logout Safety', () => {
    it('routes /api/citizen/auth/verify, kyc-lookup, login, and nomination/kyc-lookup to strict auth tier even with citizen session', () => {
      expect(edgeRateLimiter.getTierForPath('/api/citizen/auth/verify')).toBe('auth')
      expect(edgeRateLimiter.getTierForPath('/api/citizen/auth/kyc-lookup')).toBe('auth')
      expect(edgeRateLimiter.getTierForPath('/api/citizen/auth/login')).toBe('auth')
      expect(edgeRateLimiter.getTierForPath('/api/citizen/nomination/kyc-lookup')).toBe('auth')
      expect(
        edgeRateLimiter.getTierForPath('/api/citizen/auth/verify', { hasCitizenSession: true })
      ).toBe('auth')
      expect(
        edgeRateLimiter.getTierForPath('/api/citizen/auth/kyc-lookup', { hasCitizenSession: true })
      ).toBe('auth')
      expect(
        edgeRateLimiter.getTierForPath('/api/citizen/auth/me', { hasCitizenSession: true })
      ).toBe('citizen')
    })

    it('shares globalThis.__coalrrEdgeRateLimitStore across EdgeRateLimiter instances and enforces bounded size', () => {
      const limiterA = new EdgeRateLimiter()
      const limiterB = new EdgeRateLimiter()

      limiterA.check('10.10.10.1', 'auth')
      const store = (globalThis as unknown as { __coalrrEdgeRateLimitStore?: Map<string, unknown> })
        .__coalrrEdgeRateLimitStore
      expect(store).toBeDefined()
      expect(store?.has('auth:10.10.10.1')).toBe(true)

      const secondCheck = limiterB.check('10.10.10.1', 'auth')
      expect(secondCheck.remaining).toBe(securityConfig.rateLimiter.auth.maxRequests - 2)

      // Verify bounded pruning respects maxEntries cap
      const originalMax = securityConfig.edgeRateLimiterMaxEntries
      ;(securityConfig as { edgeRateLimiterMaxEntries: number }).edgeRateLimiterMaxEntries = 3
      try {
        limiterA.reset()
        limiterA.check('ip-1', 'auth')
        limiterA.check('ip-2', 'auth')
        limiterA.check('ip-3', 'auth')
        limiterA.check('ip-4', 'auth')
        expect(store?.size).toBeLessThanOrEqual(3)
      } finally {
        ;(securityConfig as { edgeRateLimiterMaxEntries: number }).edgeRateLimiterMaxEntries = originalMax
      }
    })

    it('resolves dual-cookie conflicts deterministically by path context and logs inactivity expiry', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        // Both cookies present; citizen route with expired citizen timestamp -> 401
        const expiredCitizenTs = (Date.now() - 65 * 60 * 1000).toString()
        const validStaffTs = Date.now().toString()
        const reqCitizenExpired = createRequest('http://localhost:3000/api/citizen/claims', {
          cookies: {
            [authConfig.cookies.session]: 'staff-sess-1',
            [authConfig.cookies.sessionTimestamp]: validStaffTs,
            [authConfig.cookies.citizenSession]: 'cit-sess-1',
            [authConfig.cookies.citizenSessionTimestamp]: expiredCitizenTs,
          },
        })
        const resCitizenExpired = middleware(reqCitizenExpired)
        expect(resCitizenExpired.status).toBe(401)
        expect(warnSpy).toHaveBeenCalledWith(
          '[proxy] Session expired due to inactivity',
          expect.objectContaining({ realm: 'citizen', pathname: '/api/citizen/claims' })
        )

        // Both cookies present and valid; citizen path refreshes citizenSessionTimestamp only
        const reqCitizenValid = createRequest('http://localhost:3000/api/citizen/auth/me', {
          cookies: {
            [authConfig.cookies.session]: 'staff-sess-1',
            [authConfig.cookies.sessionTimestamp]: validStaffTs,
            [authConfig.cookies.citizenSession]: 'cit-sess-1',
            [authConfig.cookies.citizenSessionTimestamp]: Date.now().toString(),
          },
        })
        const resCitizenValid = middleware(reqCitizenValid)
        expect(resCitizenValid.status).toBe(200)
        expect(resCitizenValid.cookies.get(authConfig.cookies.citizenSessionTimestamp)?.value).toBeTruthy()
        expect(resCitizenValid.cookies.get(authConfig.cookies.sessionTimestamp)).toBeUndefined()

        // Both cookies present and valid; staff path refreshes sessionTimestamp only
        const reqStaffValid = createRequest('http://localhost:3000/api/proposals', {
          cookies: {
            [authConfig.cookies.session]: 'staff-sess-1',
            [authConfig.cookies.sessionTimestamp]: validStaffTs,
            [authConfig.cookies.citizenSession]: 'cit-sess-1',
            [authConfig.cookies.citizenSessionTimestamp]: Date.now().toString(),
          },
        })
        const resStaffValid = middleware(reqStaffValid)
        expect(resStaffValid.status).toBe(200)
        expect(resStaffValid.cookies.get(authConfig.cookies.sessionTimestamp)?.value).toBeTruthy()
        expect(resStaffValid.cookies.get(authConfig.cookies.citizenSessionTimestamp)).toBeUndefined()
      } finally {
        warnSpy.mockRestore()
      }
    })

    it('never refreshes activity timestamp cookies on logout endpoints', () => {
      const logoutEndpoints = [
        { url: 'http://localhost:3000/api/citizen/auth/logout', cookie: authConfig.cookies.citizenSession, tsCookie: authConfig.cookies.citizenSessionTimestamp },
        { url: 'http://localhost:3000/api/auth/logout', cookie: authConfig.cookies.session, tsCookie: authConfig.cookies.sessionTimestamp },
        { url: 'http://localhost:3000/api/users/logout', cookie: authConfig.cookies.session, tsCookie: authConfig.cookies.sessionTimestamp },
      ]

      for (const ep of logoutEndpoints) {
        const req = createRequest(ep.url, {
          method: 'POST',
          headers: { origin: 'http://localhost:3000' },
          cookies: {
            [ep.cookie]: 'active-token',
            [ep.tsCookie]: Date.now().toString(),
          },
        })
        const res = middleware(req)
        expect(res.status).toBe(200)
        expect(res.cookies.get(ep.tsCookie)).toBeUndefined()
      }
    })
  })
})
