/**
 * HostValidationStage — composable pipeline stage for the future proxy.ts.
 *
 * Validates the incoming Host header against the ALLOWED_HOSTS allowlist.
 * Rejects requests with an unrecognised Host header with 400 Bad Request
 * to prevent Host-header injection attacks (password-reset poisoning, etc.).
 *
 * Config: allowedHosts is set via ALLOWED_HOSTS env var in securityConfig.
 * In development (allowedHosts is empty), validation is skipped to avoid
 * blocking local tooling.
 *
 * Usage in proxy.ts:
 *   const result = HostValidationStage.check(request)
 *   if (!result.ok) return result.response
 */

import { NextRequest, NextResponse } from 'next/server'
import { securityConfig } from '@/core/config/security.config'

export const HostValidationStage = {
  /**
   * Validate the Host header.
   * Returns { ok: true } if allowed, or { ok: false, response } if rejected.
   */
  check(req: NextRequest): { ok: true } | { ok: false; response: NextResponse } {
    const allowedHosts = securityConfig.headers.allowedHosts

    // Skip in development when no allowlist is configured
    if (allowedHosts.length === 0) return { ok: true }

    const host = req.headers.get('host') ?? ''
    // Strip port for comparison — compare hostname only
    const hostname = host.split(':')[0]

    if (!allowedHosts.includes(hostname)) {
      return {
        ok: false,
        response: new NextResponse('Invalid Host header', { status: 400 }),
      }
    }

    return { ok: true }
  },
}
