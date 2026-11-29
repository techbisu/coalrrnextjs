/**
 * Next.js Network Proxy (formerly Edge Middleware) — COALRR Enterprise & Public Gatekeeper
 *
 * Implements Step 5: Network Boundary Security & Proxy Stream:
 * 1. Security Headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer & Permissions Policy)
 * 2. Host Header Validation (Anti-Host Header Poisoning via app.config.ts)
 * 3. CSRF Validation (Origin / Referer validation on state-mutating requests)
 * 4. Sliding-Window Rate Limiting (Sensitive auth & portal endpoints)
 * 5. Session Inactivity Tracking (Sliding idle timeout enforcement & cookie invalidation)
 * 6. Route Matcher (Excludes static assets, next images, and static formats)
 *
 * Conforms to Next.js 16+ "proxy" file convention (formerly middleware.ts).
 */

import { NextRequest, NextResponse } from 'next/server'
import { authConfig } from '@/core/config/auth.config'
import {
  SecurityHeadersStage,
  HostValidationStage,
  CsrfValidationStage,
  edgeRateLimiter,
} from '@/infrastructure/security'

// Regular expression matching static files and Next.js internal assets
const STATIC_ASSET_REGEX = /\.(svg|png|jpg|jpeg|gif|webp|ico|css|js)$/i

/**
 * Check if the request targets a static asset that should bypass security checks.
 */
function isStaticAssetRequest(pathname: string): boolean {
  return (
    pathname.startsWith('/_next/static') ||
    pathname.startsWith('/_next/image') ||
    pathname === '/favicon.ico' ||
    pathname.startsWith('/images/') ||
    pathname.startsWith('/locales/') ||
    STATIC_ASSET_REGEX.test(pathname)
  )
}

const INTERNAL_STAFF_ROUTES = [
  '/admin',
  '/claims',
  '/dashboard',
  '/disbursement',
  '/employment',
  '/land-purchase-tally',
  '/nomination',
  '/paf',
  '/paf-census',
  '/payment-ledger',
  '/payrolls',
  '/possession',
  '/profile',
  '/projects',
  '/proposals',
  '/resettlement-colony',
  '/rnr-asset',
  '/workflows',
] as const

function isInternalStaffRoute(pathname: string): boolean {
  if (pathname === '/') return true
  return INTERNAL_STAFF_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(route + '/')
  )
}

function isCookieSecure(): boolean {
  if (process.env.COOKIE_SECURE !== undefined) {
    return process.env.COOKIE_SECURE === 'true' || process.env.COOKIE_SECURE === '1'
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || ''
  if (appUrl.startsWith('http://') && !appUrl.includes('https://')) {
    return false
  }
  return process.env.NODE_ENV === 'production' && !process.env.ALLOW_HTTP_COOKIES
}

/**
 * Clear all authentication and activity cookies with Max-Age=0.
 */
function clearAuthCookies(res: NextResponse): void {
  const expiredOpts = { maxAge: 0, path: '/', expires: new Date(0) }
  res.cookies.set(authConfig.cookies.session, '', expiredOpts)
  res.cookies.set(authConfig.cookies.citizenSession, '', expiredOpts)
  res.cookies.set(authConfig.cookies.sessionTimestamp, '', expiredOpts)
  res.cookies.set(authConfig.cookies.citizenSessionTimestamp, '', expiredOpts)
}

/**
 * Extract session timestamp from companion cookie or token format.
 */
function getSessionTimestamp(req: NextRequest, isCitizen: boolean): number | null {
  const cookieName = isCitizen
    ? authConfig.cookies.citizenSessionTimestamp
    : authConfig.cookies.sessionTimestamp
  const tsCookie = req.cookies.get(cookieName)?.value
  if (tsCookie) {
    const parsed = Number(tsCookie)
    if (!isNaN(parsed) && parsed > 0) return parsed
  }

  // Fallback: check if session cookie has an embedded timestamp (e.g. token:timestamp or token.timestamp)
  const sessionCookie = isCitizen
    ? req.cookies.get(authConfig.cookies.citizenSession)?.value
    : req.cookies.get(authConfig.cookies.session)?.value

  if (sessionCookie && (sessionCookie.includes(':') || sessionCookie.includes('.'))) {
    const parts = sessionCookie.includes(':')
      ? sessionCookie.split(':')
      : sessionCookie.split('.')
    const lastPart = parts[parts.length - 1]
    const parsed = Number(lastPart)
    if (!isNaN(parsed) && parsed > 1_000_000_000) return parsed
  }

  return null
}

export function proxy(req: NextRequest): NextResponse {
  const { pathname } = req.nextUrl

  // 1. Bypass static assets
  if (isStaticAssetRequest(pathname)) {
    return NextResponse.next()
  }

  // 2. Host Header Validation (anti-poisoning)
  const hostCheck = HostValidationStage.check(req)
  if (!hostCheck.ok) {
    return hostCheck.response
  }

  // 3. CSRF Validation (Origin / Referer validation on mutating requests)
  const csrfCheck = CsrfValidationStage.check(req)
  if (!csrfCheck.ok) {
    return SecurityHeadersStage.apply(req, csrfCheck.response)
  }

  // 4. Session Inactivity Tracking
  const sessionCookie = req.cookies.get(authConfig.cookies.session)?.value
  const citizenCookie = req.cookies.get(authConfig.cookies.citizenSession)?.value
  const hasActiveSession = Boolean(sessionCookie || citizenCookie)
  const isCitizen = Boolean(citizenCookie && !sessionCookie)
  const isStaff = Boolean(sessionCookie && !citizenCookie)

  if (hasActiveSession) {
    const sessionTimestamp = getSessionTimestamp(req, isCitizen)
    if (sessionTimestamp) {
      const idleTimeoutMinutes = isCitizen
        ? authConfig.idleTimeout.citizenMinutes
        : authConfig.idleTimeout.enterpriseMinutes
      const maxIdleMs = idleTimeoutMinutes * 60 * 1000
      const idleMs = Date.now() - sessionTimestamp

      if (idleMs > maxIdleMs) {
        // Session expired due to inactivity
        let response: NextResponse

        if (pathname.startsWith('/api/')) {
          response = NextResponse.json(
            {
              error: 'Unauthorized',
              message: 'Session expired due to inactivity',
            },
            { status: 401 }
          )
        } else {
          const redirectUrl = new URL(
            isCitizen
              ? '/?portal=public&expired=1'
              : '/?expired=1',
            req.url
          )
          response = NextResponse.redirect(redirectUrl)
        }

        // Clear active session and timestamp cookies with Max-Age=0
        clearAuthCookies(response)

        return SecurityHeadersStage.apply(req, response)
      }
    }
  }

  // 5. Strict Realm Routing (DEC-3 & DEC-38 Separation)
  // Ensure public assets and API routes (/api/**) are never intercepted by UI page redirects.
  if (!pathname.startsWith('/api/')) {
    // When isCitizen is true (has coalrr_citizen_session and no coalrr_session):
    // If pathname === '/' or targets internal dashboard/staff routes, redirect immediately to /citizen
    if (isCitizen && isInternalStaffRoute(pathname)) {
      const redirectRes = NextResponse.redirect(new URL('/citizen', req.url))
      return SecurityHeadersStage.apply(req, redirectRes)
    }

    // When an enterprise staff user has sessionCookie && !citizenCookie and requests /citizen or /citizen/:path*
    // (except unauthenticated public assets and public citizen manual), redirect to /
    if (
      isStaff &&
      !pathname.startsWith('/citizen/manual') &&
      (pathname === '/citizen' || pathname.startsWith('/citizen/'))
    ) {
      const redirectRes = NextResponse.redirect(new URL('/', req.url))
      return SecurityHeadersStage.apply(req, redirectRes)
    }
  }

  // 6. Rate Limiting on sensitive routes & APIs
  const rateLimitTier = edgeRateLimiter.getTierForPath(pathname, {
    hasEnterpriseSession: Boolean(sessionCookie),
    hasCitizenSession: isCitizen,
  })

  if (rateLimitTier) {
    const clientIp = edgeRateLimiter.getClientIp(req)
    // Rate limit identifier: for authenticated users, isolate quota per user session so
    // office NAT gateways and localhost dev do not throttle multiple tabs/users.
    // For auth and unauthenticated routes, track by client IP for anti-abuse & brute-force prevention.
    const identifier =
      rateLimitTier === 'enterprise' && sessionCookie
        ? `sess_${sessionCookie}`
        : rateLimitTier === 'citizen' && citizenCookie
        ? `cit_${citizenCookie}`
        : clientIp

    const rateLimit = edgeRateLimiter.check(identifier, rateLimitTier)

    if (!rateLimit.allowed) {
      const response = NextResponse.json(
        {
          error: 'Too Many Requests',
          message: 'Rate limit exceeded. Please try again later.',
        },
        { status: 429 }
      )
      response.headers.set('Retry-After', String(rateLimit.retryAfter ?? 60))
      response.headers.set('X-RateLimit-Limit', String(rateLimit.limit))
      response.headers.set('X-RateLimit-Remaining', '0')
      response.headers.set('X-RateLimit-Reset', String(Math.ceil(rateLimit.resetAt / 1000)))
      return SecurityHeadersStage.apply(req, response)
    }
  }

  // 7. Proceed with request
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-pathname', pathname)
  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })

  // Sliding window: refresh activity timestamp for active sessions
  if (hasActiveSession) {
    const targetTimestampCookie = isCitizen
      ? authConfig.cookies.citizenSessionTimestamp
      : authConfig.cookies.sessionTimestamp
    response.cookies.set({
      name: targetTimestampCookie,
      value: Date.now().toString(),
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: isCookieSecure(),
    })
  }

  // 8. Apply Security Headers
  return SecurityHeadersStage.apply(req, response)
}

// Backward-compatible alias if needed during transition
export const middleware = proxy

export const config = {
  matcher: [
    '/api/:path*',
    '/((?!_next/static|_next/image|favicon\\.ico|api|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
  ],
}
