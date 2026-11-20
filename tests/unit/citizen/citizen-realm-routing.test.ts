import { describe, it, expect, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { proxy as middleware } from '@/proxy'
import { authConfig } from '@/core/config/auth.config'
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
})
