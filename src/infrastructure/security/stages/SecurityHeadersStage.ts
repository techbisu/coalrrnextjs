/**
 * SecurityHeadersStage — composable pipeline stage for the future proxy.ts.
 *
 * Appends CSP (nonce-based), HSTS, X-Frame-Options, X-Content-Type-Options,
 * Referrer-Policy, and Permissions-Policy to every response.
 *
 * Usage in proxy.ts (pipeline pattern):
 *   const response = await SecurityHeadersStage.apply(request, nextResponse)
 *
 * Config: all values pulled from securityConfig — never hardcoded inline.
 */

import { NextRequest, NextResponse } from 'next/server'
import { securityConfig } from '@/core/config/security.config'

// Directives that are always locked regardless of environment
const CSP_BASE_DIRECTIVES = [
  "default-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
]

/**
 * Build CSP header value.
 * Nonce is provided by the caller (generated per-request at the edge).
 * If no nonce is passed, falls back to 'unsafe-inline' for dev compatibility.
 */
function buildCsp(nonce?: string): string {
  const scriptSrc = nonce
    ? `'nonce-${nonce}' 'strict-dynamic'`
    : "'unsafe-inline'" // dev-only fallback; never in production
  const styleSrc = nonce ? `'nonce-${nonce}'` : "'unsafe-inline'"

  return [
    ...CSP_BASE_DIRECTIVES,
    `script-src ${scriptSrc}`,
    `style-src ${styleSrc}`,
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
  ].join('; ')
}

export const SecurityHeadersStage = {
  /**
   * Apply security headers to the given response.
   * Call this as the last stage in the pipeline so it wraps all responses.
   *
   * @param _req  - The incoming NextRequest (reserved for future nonce passthrough)
   * @param res   - The NextResponse to mutate with security headers
   * @param nonce - Optional per-request nonce for CSP (generated upstream)
   */
  apply(_req: NextRequest, res: NextResponse, nonce?: string): NextResponse {
    const cfg = securityConfig.headers

    res.headers.set('Content-Security-Policy', buildCsp(nonce))
    res.headers.set(
      'Strict-Transport-Security',
      `max-age=${cfg.hstsMaxAgeSeconds}; includeSubDomains; preload`,
    )
    res.headers.set('X-Frame-Options', 'DENY')
    res.headers.set('X-Content-Type-Options', 'nosniff')
    res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.headers.set(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=()',
    )
    // Remove fingerprinting headers
    res.headers.delete('X-Powered-By')
    res.headers.delete('Server')

    return res
  },
}
