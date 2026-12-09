import { describe, it, expect, afterEach, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'
import {
  SecurityHeadersStage,
  isDocumentViewerRoute,
  isDocumentRoute,
  isBlobViewerRoute,
} from '@/infrastructure/security/stages/SecurityHeadersStage'
import { securityConfig } from '@/core/config/security.config'

function makeRequest(url: string): NextRequest {
  const reqUrl = new URL(url)
  return new NextRequest(reqUrl, {
    headers: { host: reqUrl.host || 'localhost:3000' },
  })
}

describe('SecurityHeadersStage & Clickjacking Mitigation', () => {
  describe('Route Matchers', () => {
    it('isBlobViewerRoute strictly identifies the specific viewer route and its sub-paths', () => {
      expect(isBlobViewerRoute('/documents/viewer')).toBe(true)
      expect(isBlobViewerRoute('/documents/viewer/')).toBe(true)
      expect(isBlobViewerRoute('/documents/viewer/doc-123')).toBe(true)

      // Other document routes must NOT match blob viewer
      expect(isBlobViewerRoute('/documents')).toBe(false)
      expect(isBlobViewerRoute('/documents/template-form-i')).toBe(false)
      expect(isBlobViewerRoute('/api/files/file-123/download')).toBe(false)
      expect(isBlobViewerRoute('/dashboard')).toBe(false)
      expect(isBlobViewerRoute('')).toBe(false)
    })

    it('isDocumentRoute identifies document routes, document workspace, and stream endpoints without blob:', () => {
      expect(isDocumentRoute('/documents')).toBe(true)
      expect(isDocumentRoute('/documents/preview')).toBe(true)
      expect(isDocumentRoute('/documents/template-form-i')).toBe(true)
      expect(isDocumentRoute('/document-workspace')).toBe(true)
      expect(isDocumentRoute('/document-workspace/modal')).toBe(true)
      expect(isDocumentRoute('/api/document-engine/workspace')).toBe(true)
      expect(isDocumentRoute('/api/document-engine/preview')).toBe(true)
      expect(isDocumentRoute('/api/proposals/prop-123/documents/att-456')).toBe(true)
      expect(isDocumentRoute('/api/files/file-123/download')).toBe(true)
      expect(isDocumentRoute('/api/files/abc-def-456/download/')).toBe(true)
      expect(isDocumentRoute('/api/claims/claim-789/download')).toBe(true)
      expect(isDocumentRoute('/api/claims/nomination-form-a/download')).toBe(true)
      expect(isDocumentRoute('/api/claims/nomination-form-a/download-form-a')).toBe(true)
      expect(isDocumentRoute('/api/claims/nomination-form-d/download-form-a')).toBe(true)
      expect(isDocumentRoute('/some/route/preview')).toBe(true)

      expect(isDocumentRoute('/')).toBe(false)
      expect(isDocumentRoute('/dashboard')).toBe(false)
      expect(isDocumentRoute('/api/auth/login')).toBe(false)
      expect(isDocumentRoute('/api/files/upload')).toBe(false)
    })

    it('isDocumentViewerRoute matches any document or viewer route requiring same-origin framing', () => {
      expect(isDocumentViewerRoute('/documents/viewer')).toBe(true)
      expect(isDocumentViewerRoute('/documents')).toBe(true)
      expect(isDocumentViewerRoute('/document-workspace')).toBe(true)
      expect(isDocumentViewerRoute('/api/files/file-123/download')).toBe(true)
      expect(isDocumentViewerRoute('/')).toBe(false)
      expect(isDocumentViewerRoute('/dashboard')).toBe(false)
      expect(isDocumentViewerRoute('')).toBe(false)
    })
  })

  describe('SecurityHeadersStage.apply()', () => {
    it('applies strict anti-framing defaults (DENY, frame-ancestors none, object-src none) while allowing same-origin frame-src on normal routes', () => {
      const normalRoutes = [
        'http://localhost:3000/',
        'http://localhost:3000/dashboard',
        'http://localhost:3000/api/proposals',
        'http://localhost:3000/api/auth/login',
        'http://localhost:3000/api/files/upload',
        'http://localhost:3000/projects/proj-123',
      ]

      for (const route of normalRoutes) {
        const req = makeRequest(route)
        const res = NextResponse.next()
        const modified = SecurityHeadersStage.apply(req, res)

        const csp = modified.headers.get('Content-Security-Policy')
        expect(csp).toBeDefined()
        expect(csp).toContain("frame-ancestors 'none'")
        expect(csp).toContain("frame-src 'self'")
        expect(csp).toContain("object-src 'none'")
        expect(csp).not.toContain("frame-ancestors 'self'")
        expect(csp).not.toContain("frame-src 'self' blob:")

        const frameSrc = csp?.split(';').find((d) => d.trim().startsWith('frame-src'))?.trim()
        expect(frameSrc).toBe("frame-src 'self'")
        expect(frameSrc).not.toContain('blob:')

        expect(modified.headers.get('X-Frame-Options')).toBe(
          securityConfig.headers.framing.strict.xFrameOptions
        )
        expect(modified.headers.get('X-Frame-Options')).toBe('DENY')

        expect(modified.headers.get('X-Content-Type-Options')).toBe('nosniff')
        expect(modified.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin')
        expect(modified.headers.get('Permissions-Policy')).toBe(
          'camera=(), microphone=(), geolocation=(self)'
        )
      }
    })

    it('allows same-origin framing without blob: (frame-src self, object-src self) on general document and download routes', () => {
      const documentRoutes = [
        'http://localhost:3000/documents',
        'http://localhost:3000/documents/form-i-preview',
        'http://localhost:3000/document-workspace',
        'http://localhost:3000/api/document-engine/workspace',
        'http://localhost:3000/api/files/doc-123/download',
        'http://localhost:3000/api/files/doc-123/download?preview=true',
        'http://localhost:3000/api/claims/claim-999/download',
        'http://localhost:3000/api/claims/nomination-form-a/download',
        'http://localhost:3000/api/claims/nomination-form-d/download-form-a',
      ]

      for (const route of documentRoutes) {
        const req = makeRequest(route)
        const res = NextResponse.next()
        const modified = SecurityHeadersStage.apply(req, res)

        const csp = modified.headers.get('Content-Security-Policy')
        expect(csp).toBeDefined()
        expect(csp).toContain("frame-ancestors 'self'")
        expect(csp).toContain("frame-src 'self'")
        expect(csp).toContain("object-src 'self'")
        expect(csp).not.toContain("frame-src 'self' blob:")
        expect(csp).not.toContain("frame-ancestors 'none'")
        expect(csp).not.toContain("frame-src 'none'")

        const frameSrc = csp?.split(';').find((d) => d.trim().startsWith('frame-src'))?.trim()
        expect(frameSrc).toBe("frame-src 'self'")
        expect(frameSrc).not.toContain('blob:')

        expect(modified.headers.get('X-Frame-Options')).toBe(
          securityConfig.headers.framing.document.xFrameOptions
        )
        expect(modified.headers.get('X-Frame-Options')).toBe('SAMEORIGIN')

        expect(modified.headers.get('X-Content-Type-Options')).toBe('nosniff')
      }
    })

    it('limits frame-src self blob: strictly to the specific viewer route', () => {
      const viewerRoutes = [
        'http://localhost:3000/documents/viewer',
        'http://localhost:3000/documents/viewer/',
        'http://localhost:3000/documents/viewer/doc-123',
      ]

      for (const route of viewerRoutes) {
        const req = makeRequest(route)
        const res = NextResponse.next()
        const modified = SecurityHeadersStage.apply(req, res)

        const csp = modified.headers.get('Content-Security-Policy')
        expect(csp).toBeDefined()
        expect(csp).toContain("frame-ancestors 'self'")
        expect(csp).toContain("frame-src 'self' blob:")
        expect(csp).not.toContain("frame-ancestors 'none'")
        expect(csp).not.toContain("frame-src 'none'")

        const frameSrc = csp?.split(';').find((d) => d.trim().startsWith('frame-src'))?.trim()
        expect(frameSrc).toBe("frame-src 'self' blob:")

        expect(modified.headers.get('X-Frame-Options')).toBe(
          securityConfig.headers.framing.documentViewer.xFrameOptions
        )
        expect(modified.headers.get('X-Frame-Options')).toBe('SAMEORIGIN')

        expect(modified.headers.get('X-Content-Type-Options')).toBe('nosniff')
      }
    })

    it('strips fingerprinting headers X-Powered-By and Server', () => {
      const req = makeRequest('http://localhost:3000/dashboard')
      const res = NextResponse.next()
      res.headers.set('X-Powered-By', 'Next.js')
      res.headers.set('Server', 'Node.js')

      const modified = SecurityHeadersStage.apply(req, res)
      expect(modified.headers.get('X-Powered-By')).toBeNull()
      expect(modified.headers.get('Server')).toBeNull()
    })
  })

  describe('Environment & CSP_FRAME_ANCESTORS Configuration', () => {
    afterEach(() => {
      vi.unstubAllEnvs()
      vi.resetModules()
    })

    it('allows http://localhost:3030 and omits X-Frame-Options in development when CSP_FRAME_ANCESTORS is unset', async () => {
      vi.resetModules()
      vi.stubEnv('NODE_ENV', 'development')
      vi.stubEnv('CSP_FRAME_ANCESTORS', '')

      const { SecurityHeadersStage: DevStage } = await import(
        '@/infrastructure/security/stages/SecurityHeadersStage'
      )

      for (const route of [
        'http://localhost:3030/',
        'http://localhost:3000/dashboard',
        'http://localhost:3030/api/files/doc-1/download',
        'http://localhost:3030/documents/viewer/doc-1',
      ]) {
        const req = makeRequest(route)
        const res = NextResponse.next()
        res.headers.set('X-Frame-Options', 'DENY')

        const modified = DevStage.apply(req, res)
        const csp = modified.headers.get('Content-Security-Policy') ?? ''
        const frameAncestors = csp
          .split(';')
          .find((d) => d.trim().startsWith('frame-ancestors'))
          ?.trim()

        expect(frameAncestors).toBe(
          "frame-ancestors 'self' http://localhost:3000 http://localhost:3030 http://127.0.0.1:3000 http://127.0.0.1:3030"
        )
        expect(csp).not.toContain("frame-ancestors 'none'")
        expect(modified.headers.get('X-Frame-Options')).toBeNull()
      }
    })

    it('enforces fail-safe strict defaults in production when CSP_FRAME_ANCESTORS is unset', async () => {
      vi.resetModules()
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('CSP_FRAME_ANCESTORS', '')

      const { SecurityHeadersStage: ProdStage } = await import(
        '@/infrastructure/security/stages/SecurityHeadersStage'
      )

      const strictRes = ProdStage.apply(makeRequest('https://coalrr.gov.in/'), NextResponse.next())
      expect(strictRes.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
      expect(strictRes.headers.get('X-Frame-Options')).toBe('DENY')

      const docRes = ProdStage.apply(
        makeRequest('https://coalrr.gov.in/api/files/doc-1/download'),
        NextResponse.next()
      )
      expect(docRes.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'self'")
      expect(docRes.headers.get('X-Frame-Options')).toBe('SAMEORIGIN')
    })

    it('supports explicit CSP_FRAME_ANCESTORS origins and prevents contradictory X-Frame-Options', async () => {
      vi.resetModules()
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('CSP_FRAME_ANCESTORS', "'self' http://localhost:3030")

      const { SecurityHeadersStage: CustomStage } = await import(
        '@/infrastructure/security/stages/SecurityHeadersStage'
      )

      const modified = CustomStage.apply(makeRequest('http://localhost:3030/'), NextResponse.next())
      const csp = modified.headers.get('Content-Security-Policy') ?? ''
      const frameAncestors = csp
        .split(';')
        .find((d) => d.trim().startsWith('frame-ancestors'))
        ?.trim()

      expect(frameAncestors).toBe("frame-ancestors 'self' http://localhost:3030")
      expect(modified.headers.get('X-Frame-Options')).toBeNull()
    })

    it('normalizes CSP_FRAME_ANCESTORS without explicit self token and enforces SAMEORIGIN when set to self only', async () => {
      vi.resetModules()
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('CSP_FRAME_ANCESTORS', 'http://localhost:3030')

      const { SecurityHeadersStage: OriginOnlyStage } = await import(
        '@/infrastructure/security/stages/SecurityHeadersStage'
      )

      const modified = OriginOnlyStage.apply(makeRequest('http://localhost:3000/'), NextResponse.next())
      expect(modified.headers.get('Content-Security-Policy')).toContain(
        "frame-ancestors 'self' http://localhost:3030"
      )
      expect(modified.headers.get('X-Frame-Options')).toBeNull()

      vi.resetModules()
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('CSP_FRAME_ANCESTORS', "'self'")

      const { SecurityHeadersStage: SelfOnlyStage } = await import(
        '@/infrastructure/security/stages/SecurityHeadersStage'
      )

      const selfRes = SelfOnlyStage.apply(makeRequest('https://coalrr.gov.in/'), NextResponse.next())
      expect(selfRes.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'self'")
      expect(selfRes.headers.get('X-Frame-Options')).toBe('SAMEORIGIN')

      vi.resetModules()
      vi.stubEnv('NODE_ENV', 'development')
      vi.stubEnv('CSP_FRAME_ANCESTORS', "'none'")

      const { SecurityHeadersStage: NoneOverrideStage } = await import(
        '@/infrastructure/security/stages/SecurityHeadersStage'
      )

      const strictNoneRes = NoneOverrideStage.apply(makeRequest('http://localhost:3030/'), NextResponse.next())
      expect(strictNoneRes.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
      expect(strictNoneRes.headers.get('X-Frame-Options')).toBe('DENY')

      const docSelfRes = NoneOverrideStage.apply(
        makeRequest('http://localhost:3030/api/files/doc-1/download'),
        NextResponse.next()
      )
      expect(docSelfRes.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'self'")
      expect(docSelfRes.headers.get('X-Frame-Options')).toBe('SAMEORIGIN')
    })
  })
})
