/**
 * CsrfValidationStage — composable pipeline stage for the future proxy.ts.
 *
 * Protects enterprise cookie-based sessions against CSRF by validating
 * Origin / Referer headers on state-mutating requests (POST, PUT, PATCH, DELETE).
 *
 * Strategy: Origin Validation (also known as "Origin-check" or "Simple CSRF").
 * - If an Origin header is present, it MUST match an allowed origin.
 * - If no Origin but a Referer is present, the Referer hostname MUST match.
 * - Requests with no Origin AND no Referer are rejected for state-mutating verbs
 *   (conservative: browsers always send at least one on cross-site requests).
 *
 * This is layered on top of Next.js 15's built-in Server Action CSRF protection.
 * API routes that use httpOnly session cookies additionally benefit from this stage.
 *
 * Safe methods (GET, HEAD, OPTIONS) are always passed through.
 *
 * Config: CSRF_ALLOWED_ORIGINS env var (space-separated list of allowed origins).
 * In development, falls back to permitting localhost origins automatically.
 *
 * Usage in proxy.ts:
 *   const result = CsrfValidationStage.check(request)
 *   if (!result.ok) return result.response
 */

import { NextRequest, NextResponse } from 'next/server'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function getAllowedOrigins(): Set<string> {
  const fromEnv = process.env.CSRF_ALLOWED_ORIGINS?.split(' ').filter(Boolean) ?? []
  if (fromEnv.length > 0) return new Set(fromEnv)

  // Development fallback — allow all localhost variants
  return new Set([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:3001',
  ])
}

export const CsrfValidationStage = {
  /**
   * Validate CSRF for state-mutating HTTP methods.
   * Returns { ok: true } if safe, or { ok: false, response } if rejected.
   */
  check(req: NextRequest): { ok: true } | { ok: false; response: NextResponse } {
    // Safe methods — no CSRF risk
    if (SAFE_METHODS.has(req.method)) return { ok: true }

    const allowedOrigins = getAllowedOrigins()

    // 1. Prefer Origin header (most reliable)
    const origin = req.headers.get('origin')
    if (origin) {
      if (allowedOrigins.has(origin)) return { ok: true }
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
        if (allowedOrigins.has(refererOrigin)) return { ok: true }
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
