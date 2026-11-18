/**
 * CsrfValidationStage — composable pipeline stage for proxy.ts.
 *
 * Protects enterprise cookie-based sessions against CSRF by validating
 * Origin / Referer headers on state-mutating requests (POST, PUT, PATCH, DELETE).
 *
 * Strategy: Origin Validation (also known as "Origin-check" or "Simple CSRF").
 * - If an Origin header is present, it MUST match an allowed origin, the same-origin host, or a dev loopback.
 * - If no Origin but a Referer is present, the Referer origin MUST match.
 * - Requests with no Origin AND no Referer are rejected for state-mutating verbs
 *   (conservative: browsers always send at least one on cross-site requests).
 *
 * This is layered on top of Next.js 15+ built-in Server Action CSRF protection.
 * API routes that use httpOnly session cookies additionally benefit from this stage.
 *
 * Safe methods (GET, HEAD, OPTIONS) are always passed through.
 *
 * Config: CSRF_ALLOWED_ORIGINS env var (space-separated list of allowed origins),
 * plus hosts defined in appConfig.allowedHosts.
 * In development, permits any localhost / 127.0.0.1 / [::1] origin on any port.
 *
 * Usage in proxy.ts:
 *   const result = CsrfValidationStage.check(request)
 *   if (!result.ok) return SecurityHeadersStage.apply(request, result.response)
 */

import { NextRequest, NextResponse } from 'next/server'
import { appConfig } from '@/core/config/app.config'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export const DEV_LOOPBACK_ORIGIN_REGEX = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i

export const NGROK_ROOT_DOMAINS = [
  'ngrok-free.app',
  'ngrok.io',
  'ngrok-free.dev',
] as const

export function isNgrokOrigin(origin: string): boolean {
  try {
    const url = new URL(origin)
    const hostname = url.hostname.toLowerCase()
    return NGROK_ROOT_DOMAINS.some(
      (root) => hostname === root || hostname.endsWith('.' + root)
    )
  } catch {
    return false
  }
}

export function isDevLoopback(origin: string): boolean {
  if (process.env.NODE_ENV === 'production') return false
  return DEV_LOOPBACK_ORIGIN_REGEX.test(origin)
}

export function isSameOrigin(origin: string, host: string | null): boolean {
  if (!host) return false
  const lowerOrigin = origin.toLowerCase()
  const lowerHost = host.toLowerCase().trim()
  return (
    lowerOrigin === `http://${lowerHost}` ||
    lowerOrigin === `https://${lowerHost}`
  )
}

export function getAllowedOrigins(): Set<string> {
  const allowed = new Set<string>()

  const fromEnv = process.env.CSRF_ALLOWED_ORIGINS?.split(' ').filter(Boolean) ?? []
  for (const origin of fromEnv) {
    allowed.add(origin)
  }

  // Include configured allowed hosts as both http and https origins
  for (const host of appConfig.allowedHosts) {
    allowed.add(`http://${host}`)
    allowed.add(`https://${host}`)
  }

  // Development fallback — allow standard localhost variants
  allowed.add('http://localhost:3000')
  allowed.add('http://127.0.0.1:3000')
  allowed.add('http://localhost:3001')

  return allowed
}

export function isValidOrigin(
  origin: string,
  host: string | null,
  allowedOrigins: Set<string>
): boolean {
  // 1. Explicitly configured allowed origin
  if (allowedOrigins.has(origin)) return true

  // 2. Same-origin detection: matches http://${host} or https://${host}
  if (isSameOrigin(origin, host)) return true

  // 3. Dev loopback detection: in non-production, any localhost/127.0.0.1/[::1] on any port
  if (isDevLoopback(origin)) return true

  // 4. Ngrok online URL access when ALLOW_NGROK === 'true'
  if (process.env.ALLOW_NGROK === 'true' && isNgrokOrigin(origin)) return true

  return false
}

export const CsrfValidationStage = {
  /**
   * Validate CSRF for state-mutating HTTP methods.
   * Returns { ok: true } if safe, or { ok: false, response } if rejected.
   */
  check(req: NextRequest): { ok: true } | { ok: false; response: NextResponse } {
    // Safe methods — no CSRF risk
    if (SAFE_METHODS.has(req.method)) return { ok: true }

    const host = req.headers.get('host')
    const allowedOrigins = getAllowedOrigins()

    // 1. Prefer Origin header (most reliable)
    const origin = req.headers.get('origin')
    if (origin) {
      if (isValidOrigin(origin, host, allowedOrigins)) return { ok: true }
      return {
        ok: false,
        response: new NextResponse('CSRF: Origin not allowed', { status: 403 }),
      }
    }

    // 2. Fall back to Referer header
    const referer = req.headers.get('referer')
    if (referer) {
      try {
        const refererOrigin = new URL(referer).origin
        if (isValidOrigin(refererOrigin, host, allowedOrigins)) return { ok: true }
      } catch {
        // Malformed Referer — reject
      }
      return {
        ok: false,
        response: new NextResponse('CSRF: Referer not allowed', { status: 403 }),
      }
    }

    // 3. No Origin and no Referer on a mutation — reject conservatively
    // (Browsers always send at least one on legitimate cross-origin requests.)
    return {
      ok: false,
      response: new NextResponse('CSRF: Missing origin', { status: 403 }),
    }
  },
}
