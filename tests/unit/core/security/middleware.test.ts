import { describe, it, expect, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { proxy, proxy as middleware, config } from '@/proxy'
import { edgeRateLimiter } from '@/infrastructure/security/EdgeRateLimiter'
import { authConfig } from '@/core/config/auth.config'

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

  if (!reqHeaders.has('origin') && options?.method && options.method !== 'GET' && options.method !== 'HEAD') {
    reqHeaders.set('origin', reqUrl.origin)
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

describe('Next.js Edge Middleware (src/middleware.ts)', () => {
  beforeEach(() => {
    edgeRateLimiter.reset()
  })

  describe('1. Security Headers', () => {
    it('applies strict anti-framing defaults to standard routes', () => {
      const req = createRequest('http://localhost:3000/dashboard')
      const res = middleware(req)

      expect(res.status).toBe(200)

      // Content-Security-Policy
      const csp = res.headers.get('Content-Security-Policy')
      expect(csp).toBeDefined()
      expect(csp).toContain("default-src 'self'")
      expect(csp).toContain("base-uri 'self'")
      expect(csp).toContain("object-src 'none'")
      expect(csp).toContain("frame-ancestors 'none'")
      expect(csp).toContain("frame-src 'self'")
      expect(csp).not.toContain("frame-src 'self' blob:")
      expect(csp).toContain("script-src 'self' 'unsafe-eval' 'unsafe-inline'")
      expect(csp).toContain("style-src 'self' 'unsafe-inline'")
      expect(csp).toContain("img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://unpkg.com")
      expect(csp).toContain("font-src 'self' data:")
      expect(csp).toContain("connect-src 'self'")

      // Strict anti-framing and sniffing protection
      expect(res.headers.get('X-Frame-Options')).toBe('DENY')
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
      expect(res.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin')
      expect(res.headers.get('Permissions-Policy')).toBe(
        'camera=(), microphone=(), geolocation=(self)'
      )

      // HSTS
      const hsts = res.headers.get('Strict-Transport-Security')
      expect(hsts).toBeDefined()
      expect(hsts).toContain('max-age=31536000')
      expect(hsts).toContain('includeSubDomains')

      // Fingerprinting headers stripped
      expect(res.headers.get('X-Powered-By')).toBeNull()
      expect(res.headers.get('Server')).toBeNull()
    })

    it('allows same-origin framing without blob: on document and download routes', () => {
      const documentRoutes = [
        'http://localhost:3000/documents',
        'http://localhost:3000/documents/report-123',
        'http://localhost:3000/api/files/test-file-123/download',
        'http://localhost:3000/api/files/test-file-123/download?preview=true',
        'http://localhost:3000/api/claims/claim-001/download',
        'http://localhost:3000/api/claims/nomination-form-a/download',
        'http://localhost:3000/api/claims/nomination-form-d/download-form-a',
      ]

      for (const route of documentRoutes) {
        const req = createRequest(route)
        const res = middleware(req)

        expect(res.status).toBe(200)

        const csp = res.headers.get('Content-Security-Policy')
        expect(csp).toBeDefined()
        expect(csp).toContain("frame-ancestors 'self'")
        expect(csp).toContain("frame-src 'self'")
        expect(csp).not.toContain("frame-src 'self' blob:")
        expect(csp).not.toContain("frame-ancestors 'none'")
        expect(res.headers.get('X-Frame-Options')).toBe('SAMEORIGIN')
      }
    })

    it('limits frame-src self blob: strictly to the specific viewer route', () => {
      const viewerRoutes = [
        'http://localhost:3000/documents/viewer',
        'http://localhost:3000/documents/viewer/file-abc',
      ]

      for (const route of viewerRoutes) {
        const req = createRequest(route)
        const res = middleware(req)

        expect(res.status).toBe(200)

        const csp = res.headers.get('Content-Security-Policy')
        expect(csp).toBeDefined()
        expect(csp).toContain("frame-ancestors 'self'")
        expect(csp).toContain("frame-src 'self' blob:")
        expect(csp).not.toContain("frame-ancestors 'none'")
        expect(res.headers.get('X-Frame-Options')).toBe('SAMEORIGIN')
      }
    })
  })

  describe('2. Host Header Validation', () => {
    it('accepts legitimate configured hostnames (e.g. localhost:3000)', () => {
      const req = createRequest('http://localhost:3000/api/health', {
        headers: { host: 'localhost:3000' },
      })
      const res = middleware(req)
      expect(res.status).toBe(200)
    })

    it('accepts 127.0.0.1 host', () => {
      const req = createRequest('http://127.0.0.1:3000/api/health', {
        headers: { host: '127.0.0.1:3000' },
      })
      const res = middleware(req)
      expect(res.status).toBe(200)
    })

    it('rejects spoofed or unrecognised Host header with 400 Bad Request', async () => {
      const req = createRequest('http://localhost:3000/api/health', {
        headers: { host: 'attacker-controlled-site.com' },
      })
      const res = middleware(req)
      expect(res.status).toBe(400)
      const text = await res.text()
      expect(text).toContain('Invalid Host header')
    })

    it('accepts ngrok hostnames when ALLOW_NGROK is true', () => {
      const origNgrok = process.env.ALLOW_NGROK
      try {
        process.env.ALLOW_NGROK = 'true'
        const req = createRequest('https://subdomain.ngrok-free.app/api/health', {
          headers: { host: 'subdomain.ngrok-free.app' },
        })
        const res = middleware(req)
        expect(res.status).toBe(200)

        const req2 = createRequest('https://another.ngrok.io:443/api/health', {
          headers: { host: 'another.ngrok.io:443' },
        })
        const res2 = middleware(req2)
        expect(res2.status).toBe(200)
      } finally {
        if (origNgrok === undefined) {
          delete process.env.ALLOW_NGROK
        } else {
          process.env.ALLOW_NGROK = origNgrok
        }
      }
    })
  })

  describe('3. Edge Rate Limiting', () => {
    it('allows requests within threshold and blocks with 429 when breached on auth route', async () => {
      const ip = '192.168.1.50'
      const authUrl = 'http://localhost:3000/api/auth/login'

      // Auth limit is 5 requests per window
      for (let i = 0; i < 5; i++) {
        const req = createRequest(authUrl, {
          method: 'POST',
          headers: { 'x-forwarded-for': ip },
        })
        const res = middleware(req)
        expect(res.status).toBe(200)
      }

      // 6th request breaches the limit
      const blockedReq = createRequest(authUrl, {
        method: 'POST',
        headers: { 'x-forwarded-for': ip },
      })
      const blockedRes = middleware(blockedReq)

      expect(blockedRes.status).toBe(429)
      expect(blockedRes.headers.get('Retry-After')).toBeDefined()
      expect(blockedRes.headers.get('X-RateLimit-Remaining')).toBe('0')

      const body = await blockedRes.json()
      expect(body.error).toBe('Too Many Requests')
      expect(body.message).toContain('Rate limit exceeded')
    })

    it('isolates rate-limiting by client IP', () => {
      const ip1 = '10.0.0.1'
      const ip2 = '10.0.0.2'
      const authUrl = 'http://localhost:3000/api/auth/verify-otp'

      // Exhaust limit for IP 1
      for (let i = 0; i < 5; i++) {
        middleware(createRequest(authUrl, { headers: { 'x-forwarded-for': ip1 } }))
      }

      // IP 1 blocked
      const blockedRes = middleware(
        createRequest(authUrl, { headers: { 'x-forwarded-for': ip1 } })
      )
      expect(blockedRes.status).toBe(429)

      // IP 2 still allowed
      const allowedRes = middleware(
        createRequest(authUrl, { headers: { 'x-forwarded-for': ip2 } })
      )
      expect(allowedRes.status).toBe(200)
    })

    it('applies enterprise tier and isolates quotas per session cookie for authenticated requests', () => {
      const enterpriseUrl = 'http://localhost:3000/api/master-data/lookup/mine?ignore_scope=true'
      const session1 = 'enterprise-user-session-1'
      const session2 = 'enterprise-user-session-2'

      // Enterprise user 1 makes requests beyond unauthenticated limit (which is 60 or 30)
      for (let i = 0; i < 65; i++) {
        const res = middleware(
          createRequest(enterpriseUrl, {
            cookies: {
              [authConfig.cookies.session]: session1,
              [authConfig.cookies.sessionTimestamp]: Date.now().toString(),
            },
          })
        )
        expect(res.status).toBe(200)
      }

      // Enterprise user 2 on the same IP is completely unaffected
      const res2 = middleware(
        createRequest(enterpriseUrl, {
          cookies: {
            [authConfig.cookies.session]: session2,
            [authConfig.cookies.sessionTimestamp]: Date.now().toString(),
          },
        })
      )
      expect(res2.status).toBe(200)
    })
  })

  describe('4. Session Inactivity Tracking', () => {
    it('passes through active session and sets updated timestamp cookie', () => {
      const req = createRequest('http://localhost:3000/dashboard', {
        cookies: {
          [authConfig.cookies.session]: 'valid-session-uuid',
          [authConfig.cookies.sessionTimestamp]: Date.now().toString(),
        },
      })

      const res = middleware(req)
      expect(res.status).toBe(200)
      const setCookie = res.headers.get('set-cookie')
      expect(setCookie).toContain(authConfig.cookies.sessionTimestamp)
    })

    it('returns 401 and deletes session cookies for expired API requests', async () => {
      // 31 minutes ago (enterprise timeout is 30 mins)
      const expiredTimestamp = Date.now() - 31 * 60 * 1000

      const req = createRequest('http://localhost:3000/api/proposals', {
        cookies: {
          [authConfig.cookies.session]: 'expired-session-uuid',
          [authConfig.cookies.sessionTimestamp]: expiredTimestamp.toString(),
        },
      })

      const res = middleware(req)
      expect(res.status).toBe(401)

      const body = await res.json()
      expect(body.error).toBe('Unauthorized')
      expect(body.message).toContain('Session expired due to inactivity')

      // Assert cookies are deleted
      const cookiesHeader = res.headers.get('set-cookie') || ''
      expect(cookiesHeader).toContain(authConfig.cookies.session)
      expect(cookiesHeader).toContain('Max-Age=0')
    })

    it('redirects to login with expired query param and deletes cookies for expired page requests', () => {
      const expiredTimestamp = Date.now() - 35 * 60 * 1000

      const req = createRequest('http://localhost:3000/proposals/manage', {
        cookies: {
          [authConfig.cookies.session]: 'expired-session-uuid',
          [authConfig.cookies.sessionTimestamp]: expiredTimestamp.toString(),
        },
      })

      const res = middleware(req)
      expect(res.status).toBe(307) // NextResponse.redirect default
      expect(res.headers.get('location')).toContain('/?expired=1')

      const cookiesHeader = res.headers.get('set-cookie') || ''
      expect(cookiesHeader).toContain(authConfig.cookies.session)
      expect(cookiesHeader).toContain('Max-Age=0')
    })
  })

  describe('5. Route Matcher & Static Asset Bypass', () => {
    it('bypasses static files matching extensions directly', () => {
      const staticFiles = [
        'http://localhost:3000/assets/logo.svg',
        'http://localhost:3000/images/banner.png',
        'http://localhost:3000/favicon.ico',
        'http://localhost:3000/_next/static/chunks/app.js',
        'http://localhost:3000/_next/image?url=test.png',
      ]

      for (const url of staticFiles) {
        // Even if spoofed host, static assets bypass early
        const req = createRequest(url, { headers: { host: 'malicious-host.com' } })
        const res = middleware(req)
        expect(res.status).toBe(200)
      }
    })

    it('verifies matcher pattern excludes static patterns', () => {
      const apiMatcher = new RegExp(`^${config.matcher[0].replace(':path*', '.*')}$`)
      const pageMatcher = new RegExp(`^${config.matcher[1]}$`)
      const matches = (path: string) => apiMatcher.test(path) || pageMatcher.test(path)

      expect(matches('/_next/static/css/main.css')).toBe(false)
      expect(matches('/_next/image')).toBe(false)
      expect(matches('/favicon.ico')).toBe(false)
      expect(matches('/logo.svg')).toBe(false)
      expect(matches('/image.png')).toBe(false)

      // Application paths should match
      expect(matches('/dashboard')).toBe(true)
      expect(matches('/api/proposals')).toBe(true)
      expect(matches('/api/auth/login')).toBe(true)
    })
  })

  describe('6. Strict Realm Routing (DEC-3 & DEC-38)', () => {
    it('redirects citizen visiting / or internal routes to /citizen', () => {
      const citizenCookies = {
        [authConfig.cookies.citizenSession]: 'cit-session-123',
        [authConfig.cookies.citizenSessionTimestamp]: Date.now().toString(),
      }

      const rootReq = createRequest('http://localhost:3000/', { cookies: citizenCookies })
      const rootRes = middleware(rootReq)
      expect(rootRes.status).toBe(307)
      expect(rootRes.headers.get('location')).toBe('http://localhost:3000/citizen')

      const propReq = createRequest('http://localhost:3000/proposals', { cookies: citizenCookies })
      const propRes = middleware(propReq)
      expect(propRes.status).toBe(307)
      expect(propRes.headers.get('location')).toBe('http://localhost:3000/citizen')

      const pafReq = createRequest('http://localhost:3000/paf-census', { cookies: citizenCookies })
      const pafRes = middleware(pafReq)
      expect(pafRes.status).toBe(307)
      expect(pafRes.headers.get('location')).toBe('http://localhost:3000/citizen')
    })

    it('redirects staff visiting /citizen to /', () => {
      const staffCookies = {
        [authConfig.cookies.session]: 'staff-session-456',
        [authConfig.cookies.sessionTimestamp]: Date.now().toString(),
      }

      const citReq = createRequest('http://localhost:3000/citizen', { cookies: staffCookies })
      const citRes = middleware(citReq)
      expect(citRes.status).toBe(307)
      expect(citRes.headers.get('location')).toBe('http://localhost:3000/')

      const citSubReq = createRequest('http://localhost:3000/citizen/family', { cookies: staffCookies })
      const citSubRes = middleware(citSubReq)
      expect(citSubRes.status).toBe(307)
      expect(citSubRes.headers.get('location')).toBe('http://localhost:3000/')
    })

    it('does not redirect API routes', () => {
      const citizenCookies = {
        [authConfig.cookies.citizenSession]: 'cit-session-123',
        [authConfig.cookies.citizenSessionTimestamp]: Date.now().toString(),
      }

      const req = createRequest('http://localhost:3000/api/citizen/auth/me', { cookies: citizenCookies })
      const res = middleware(req)
      expect(res.status).toBe(200)
    })
  })

  describe('7. RSC vs HTML Vary & Cache-Control Protection', () => {
    it('sets RSC Vary and no-store Cache-Control headers on dynamic page and redirect responses', () => {
      const citizenCookies = {
        [authConfig.cookies.citizenSession]: 'cit-session-123',
        [authConfig.cookies.citizenSessionTimestamp]: Date.now().toString(),
      }

      const pageReq = createRequest('http://localhost:3000/citizen/nomination', {
        cookies: citizenCookies,
      })
      const pageRes = middleware(pageReq)
      expect(pageRes.status).toBe(200)
      expect(pageRes.headers.get('Cache-Control')).toBe(
        'private, no-cache, no-store, max-age=0, must-revalidate'
      )
      const vary = pageRes.headers.get('Vary') || ''
      expect(vary).toContain('RSC')
      expect(vary).toContain('Next-Router-State-Tree')
      expect(vary).toContain('Next-Router-Prefetch')
      expect(vary).toContain('Next-Router-Segment-Prefetch')
      expect(vary).toContain('Next-Url')

      const redirectReq = createRequest('http://localhost:3000/', {
        cookies: citizenCookies,
      })
      const redirectRes = middleware(redirectReq)
      expect(redirectRes.status).toBe(307)
      expect(redirectRes.headers.get('Cache-Control')).toBe(
        'private, no-cache, no-store, max-age=0, must-revalidate'
      )
      expect(redirectRes.headers.get('Vary')).toContain('RSC')
    })

    it('does not attach page Vary/Cache-Control headers to API routes', () => {
      const apiReq = createRequest('http://localhost:3000/api/citizen/auth/me')
      const apiRes = middleware(apiReq)
      expect(apiRes.status).toBe(200)
      expect(apiRes.headers.get('Cache-Control')).toBeNull()
      expect(apiRes.headers.get('Vary')).toBeNull()
    })
  })
})
