/**
 * HostValidationStage — composable pipeline stage for Edge Middleware and Proxy.
 *
 * Validates the incoming Host header against the configured allowedHosts in app.config.ts.
 * Rejects requests with an unrecognized or spoofed Host header with 400 Bad Request
 * to prevent Host Header Poisoning and cache poisoning attacks.
 */

import { NextRequest, NextResponse } from 'next/server'
import { appConfig } from '@/core/config/app.config'
import { securityConfig } from '@/core/config/security.config'

export const HostValidationStage = {
  /**
   * Validate the Host header.
   * Returns { ok: true } if allowed, or { ok: false, response } if rejected.
   */
  check(req: NextRequest): { ok: true } | { ok: false; response: NextResponse } {
    const allowed = (appConfig.allowedHosts && appConfig.allowedHosts.length > 0)
      ? appConfig.allowedHosts
      : securityConfig.headers.allowedHosts

    const host = req.headers.get('host') ?? ''

    // Empty host header is strictly malformed HTTP/1.1
    if (!host) {
      return {
        ok: false,
        response: new NextResponse('Invalid Host header', { status: 400 }),
      }
    }

    // Skip check if no allowlist is configured
    if (!allowed || allowed.length === 0) {
      return { ok: true }
    }

    // Strip port for comparison — compare hostname only as well as full host
    const hostname = host.split(':')[0].toLowerCase()
    const rawHost = host.toLowerCase()

    const isAllowed = allowed.some((h) => {
      const normalized = h.toLowerCase()
      return normalized === hostname || normalized === rawHost
    })

    if (!isAllowed) {
      return {
        ok: false,
        response: new NextResponse('Invalid Host header', { status: 400 }),
      }
    }

    return { ok: true }
  },
}
