import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { NextRequest } from 'next/server'
import {
  CsrfValidationStage,
  isSameOrigin,
  isDevLoopback,
  isValidOrigin,
  getAllowedOrigins,
  DEV_LOOPBACK_ORIGIN_REGEX,
  isNgrokOrigin,
} from '@/infrastructure/security/stages/CsrfValidationStage'

function makeRequest(
  url: string,
  options?: {
    method?: string
    headers?: Record<string, string>
  }
): NextRequest {
  const reqUrl = new URL(url)
  const reqHeaders = new Headers(options?.headers || {})
  if (!reqHeaders.has('host')) {
    reqHeaders.set('host', reqUrl.host || 'localhost:3000')
  }

  return new NextRequest(reqUrl, {
    method: options?.method || 'POST',
    headers: reqHeaders,
  })
}

describe('CsrfValidationStage', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  describe('Helper: isSameOrigin', () => {
    it('returns true when origin matches http://${host}', () => {
      expect(isSameOrigin('http://localhost:3030', 'localhost:3030')).toBe(true)
      expect(isSameOrigin('http://example.com', 'example.com')).toBe(true)
    })

    it('returns true when origin matches https://${host}', () => {
      expect(isSameOrigin('https://localhost:3030', 'localhost:3030')).toBe(true)
      expect(isSameOrigin('https://coalrr.gov.in', 'coalrr.gov.in')).toBe(true)
    })

    it('is case-insensitive for host and origin', () => {
      expect(isSameOrigin('http://LOCALHOST:3030', 'localhost:3030')).toBe(true)
      expect(isSameOrigin('https://CoalRR.Gov.IN', 'coalrr.gov.in')).toBe(true)
    })

    it('returns false when host is null or empty', () => {
      expect(isSameOrigin('http://localhost:3030', null)).toBe(false)
      expect(isSameOrigin('http://localhost:3030', '')).toBe(false)
    })

    it('returns false when origins differ from host', () => {
      expect(isSameOrigin('http://attacker.com', 'localhost:3030')).toBe(false)
      expect(isSameOrigin('http://localhost:4000', 'localhost:3030')).toBe(false)
    })
  })

  describe('Helper: isDevLoopback & DEV_LOOPBACK_ORIGIN_REGEX', () => {
    it('matches localhost, 127.0.0.1, and [::1] on any port', () => {
      const validLoopbacks = [
        'http://localhost',
        'http://localhost:3000',
        'http://localhost:3030',
        'http://localhost:8080',
        'https://localhost:8443',
        'http://127.0.0.1',
        'http://127.0.0.1:3000',
        'http://127.0.0.1:3030',
        'http://[::1]',
        'http://[::1]:3000',
        'http://[::1]:3030',
      ]

      for (const origin of validLoopbacks) {
        expect(DEV_LOOPBACK_ORIGIN_REGEX.test(origin)).toBe(true)
        expect(isDevLoopback(origin)).toBe(true)
      }
    })

    it('rejects attacker domain lookalikes', () => {
      const malicious = [
        'http://localhost.attacker.com',
        'http://attacker-localhost.com',
        'http://127.0.0.1.attacker.com',
        'http://[::1].attacker.com',
        'http://localhost.evil.org:3000',
        'http://notlocalhost:3000',
      ]

      for (const origin of malicious) {
        expect(DEV_LOOPBACK_ORIGIN_REGEX.test(origin)).toBe(false)
        expect(isDevLoopback(origin)).toBe(false)
      }
    })

    it('returns false in production even for valid loopbacks', () => {
      vi.stubEnv('NODE_ENV', 'production')
      expect(isDevLoopback('http://localhost:3030')).toBe(false)
      expect(isDevLoopback('http://127.0.0.1:3000')).toBe(false)
    })
  })

  describe('CsrfValidationStage.check() Safe Methods', () => {
    it('allows GET, HEAD, and OPTIONS requests without Origin or Referer', () => {
      for (const method of ['GET', 'HEAD', 'OPTIONS']) {
        const req = makeRequest('http://localhost:3030/api/captcha/generate', { method })
        const res = CsrfValidationStage.check(req)
        expect(res.ok).toBe(true)
      }
    })

    it('allows GET requests with foreign origin (e.g. cross-origin pre-navigation)', () => {
      const req = makeRequest('http://localhost:3030/api/captcha/generate', {
        method: 'GET',
        headers: { origin: 'http://foreign-site.com' },
      })
      const res = CsrfValidationStage.check(req)
      expect(res.ok).toBe(true)
    })
  })

  describe('CsrfValidationStage.check() State-Mutating Methods (POST, PUT, PATCH, DELETE)', () => {
    it('allows same-origin POST requests on custom dev port (e.g. port 3030)', () => {
      const req = makeRequest('http://localhost:3030/api/captcha/generate', {
        method: 'POST',
        headers: {
          host: 'localhost:3030',
          origin: 'http://localhost:3030',
        },
      })
      const res = CsrfValidationStage.check(req)
      expect(res.ok).toBe(true)
    })

    it('allows same-origin Referer fallback when Origin header is omitted', () => {
      const req = makeRequest('http://localhost:3030/api/captcha/generate', {
        method: 'POST',
        headers: {
          host: 'localhost:3030',
          referer: 'http://localhost:3030/auth/login',
        },
      })
      const res = CsrfValidationStage.check(req)
      expect(res.ok).toBe(true)
    })

    it('allows cross-port dev loopback requests in non-production', () => {
      // E.g. Frontend dev server on 3000 calling API on 3030
      const req = makeRequest('http://localhost:3030/api/captcha/generate', {
        method: 'POST',
        headers: {
          host: 'localhost:3030',
          origin: 'http://localhost:3000',
        },
      })
      const res = CsrfValidationStage.check(req)
      expect(res.ok).toBe(true)
    })

    it('allows dev loopback Referer fallback in non-production', () => {
      const req = makeRequest('http://localhost:3030/api/captcha/generate', {
        method: 'POST',
        headers: {
          host: 'localhost:3030',
          referer: 'http://127.0.0.1:5173/portal/form',
        },
      })
      const res = CsrfValidationStage.check(req)
      expect(res.ok).toBe(true)
    })

    it('rejects POST requests with missing Origin AND missing Referer', async () => {
      const req = makeRequest('http://localhost:3030/api/captcha/generate', {
        method: 'POST',
        headers: { host: 'localhost:3030' },
      })
      const res = CsrfValidationStage.check(req)
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.response.status).toBe(403)
        const text = await res.response.text()
        expect(text).toBe('CSRF: Missing origin')
      }
    })

    it('rejects POST requests with disallowed external Origin', async () => {
      const req = makeRequest('http://localhost:3030/api/captcha/generate', {
        method: 'POST',
        headers: {
          host: 'localhost:3030',
          origin: 'http://attacker-controlled-site.com',
        },
      })
      const res = CsrfValidationStage.check(req)
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.response.status).toBe(403)
        const text = await res.response.text()
        expect(text).toBe('CSRF: Origin not allowed')
      }
    })

    it('rejects POST requests with disallowed external Referer when Origin is absent', async () => {
      const req = makeRequest('http://localhost:3030/api/captcha/generate', {
        method: 'POST',
        headers: {
          host: 'localhost:3030',
          referer: 'http://malicious-forum.com/csrf-attack',
        },
      })
      const res = CsrfValidationStage.check(req)
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.response.status).toBe(403)
        const text = await res.response.text()
        expect(text).toBe('CSRF: Referer not allowed')
      }
    })

    it('rejects POST requests with malformed Referer', async () => {
      const req = makeRequest('http://localhost:3030/api/captcha/generate', {
        method: 'POST',
        headers: {
          host: 'localhost:3030',
          referer: 'not-a-valid-url-format',
        },
      })
      const res = CsrfValidationStage.check(req)
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.response.status).toBe(403)
        const text = await res.response.text()
        expect(text).toBe('CSRF: Referer not allowed')
      }
    })
  })

  describe('Production enforcement (NODE_ENV=production)', () => {
    beforeEach(() => {
      vi.stubEnv('NODE_ENV', 'production')
    })

    it('permits genuine same-origin requests in production', () => {
      const req = makeRequest('https://coalrr.gov.in/api/proposals', {
        method: 'POST',
        headers: {
          host: 'coalrr.gov.in',
          origin: 'https://coalrr.gov.in',
        },
      })
      const res = CsrfValidationStage.check(req)
      expect(res.ok).toBe(true)
    })

    it('rejects cross-origin dev loopback requests targeting production hosts', async () => {
      const req = makeRequest('https://coalrr.gov.in/api/proposals', {
        method: 'POST',
        headers: {
          host: 'coalrr.gov.in',
          origin: 'http://localhost:3030',
        },
      })
      const res = CsrfValidationStage.check(req)
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.response.status).toBe(403)
        const text = await res.response.text()
        expect(text).toBe('CSRF: Origin not allowed')
      }
    })
  })

  describe('Ngrok Online Access (ALLOW_NGROK=true)', () => {
    it('identifies ngrok origins accurately and rejects imposters', () => {
      expect(isNgrokOrigin('https://test-subdomain.ngrok-free.app')).toBe(true)
      expect(isNgrokOrigin('https://sub.tunnel.ngrok.io')).toBe(true)
      expect(isNgrokOrigin('https://dev-instance.ngrok-free.dev')).toBe(true)
      expect(isNgrokOrigin('https://ngrok-free.app')).toBe(true)

      // Malicious lookalikes
      expect(isNgrokOrigin('https://evil-ngrok-free.app')).toBe(false)
      expect(isNgrokOrigin('https://ngrok-free.app.evil.com')).toBe(false)
      expect(isNgrokOrigin('not-a-url')).toBe(false)
    })

    it('allows ngrok origins when ALLOW_NGROK is true even in production', () => {
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('ALLOW_NGROK', 'true')

      const req = makeRequest('https://test-subdomain.ngrok-free.app/api/proposals', {
        method: 'POST',
        headers: {
          host: 'test-subdomain.ngrok-free.app',
          origin: 'https://test-subdomain.ngrok-free.app',
        },
      })
      const res = CsrfValidationStage.check(req)
      expect(res.ok).toBe(true)
    })
  })
})
