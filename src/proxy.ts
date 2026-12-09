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
import { isCookieSecure } from '@/lib/utils/cookie'
import {
  SecurityHeadersStage,
  HostValidationStage,
  CsrfValidationStage,
  edgeRateLimiter,
} from '@/infrastructure/security'

// Regular expression matching static files and Next.js internal assets
const STATIC_ASSET_REGEX = /\.(svg|png|jpg|jpeg|gif|webp|ico|css|js)$/i

const RSC_VARY_HEADERS = [
  'RSC',
  'Next-Router-State-Tree',
  'Next-Router-Prefetch',
  'Next-Router-Segment-Prefetch',
  'Next-Url',
] as const

/**
 * Prevent browser/proxy cache collisions between RSC Flight (`text/x-component`)
 * responses and full HTML document (`text/html`) navigations on dynamic routes.
 */
function applyNavigationHeaders(pathname: string, res: NextResponse): NextResponse {
  if (pathname.startsWith('/api/') || isStaticAssetRequest(pathname)) {
    return res
  }

  const existingVary = res.headers.get('Vary')
  const varyTokens = new Set(
    (existingVary ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean)
  )
  const lowerTokens = new Set(Array.from(varyTokens).map((t) => t.toLowerCase()))
  for (const header of RSC_VARY_HEADERS) {
    if (!lowerTokens.has(header.toLowerCase())) {
      varyTokens.add(header)
      lowerTokens.add(header.toLowerCase())
    }
  }
  res.headers.set('Vary', Array.from(varyTokens).join(', '))

  if (!res.headers.has('Cache-Control')) {
    res.headers.set('Cache-Control', 'private, no-cache, no-store, max-age=0, must-revalidate')
  }

  return res
}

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

const LOGOUT_PATHS = new Set([
  '/api/citizen/auth/logout',
  '/api/auth/logout',
  '/api/users/logout',
])

function isCitizenPath(pathname: string): boolean {
  return (
    pathname === '/citizen' ||
    pathname.startsWith('/citizen/') ||
    pathname === '/api/citizen' ||
    pathname.startsWith('/api/citizen/')
  )
}

function isInternalStaffRoute(pathname: string): boolean {
  if (pathname === '/') return true
  return INTERNAL_STAFF_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(route + '/')
  )
}

/**
 * Clear authentication and activity cookies for a specific realm with Max-Age=0.
 */
function clearRealmCookies(res: NextResponse, realm: 'citizen' | 'staff', req?: NextRequest): void {
  const expiredOpts = {
    maxAge: 0,
    path: '/',
    expires: new Date(0),
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isCookieSecure(req),
  }
  if (realm === 'citizen') {
    res.cookies.set(authConfig.cookies.citizenSession, '', expiredOpts)
    res.cookies.set(authConfig.cookies.citizenSessionTimestamp, '', expiredOpts)
  } else {
    res.cookies.set(authConfig.cookies.session, '', expiredOpts)
    res.cookies.set(authConfig.cookies.sessionTimestamp, '', expiredOpts)
  }
}

/**
 * Clear all authentication and activity cookies with Max-Age=0.
 */
function clearAuthCookies(res: NextResponse, req?: NextRequest): void {
  clearRealmCookies(res, 'staff', req)
  clearRealmCookies(res, 'citizen', req)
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

function isRealmIdleExpired(req: NextRequest, realm: 'citizen' | 'staff'): boolean {
  const sessionTimestamp = getSessionTimestamp(req, realm === 'citizen')
  if (!sessionTimestamp) return false

  const idleTimeoutMinutes =
    realm === 'citizen'
      ? authConfig.idleTimeout.citizenMinutes
      : authConfig.idleTimeout.enterpriseMinutes
  const maxIdleMs = idleTimeoutMinutes * 60 * 1000
  return Date.now() - sessionTimestamp > maxIdleMs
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

  // 4. Session Inactivity Tracking & Deterministic Dual-Cookie Realm Resolution
  const sessionCookie = req.cookies.get(authConfig.cookies.session)?.value
  const citizenCookie = req.cookies.get(authConfig.cookies.citizenSession)?.value
  const bothCookiesPresent = Boolean(sessionCookie && citizenCookie)
  const activeRealm: 'citizen' | 'staff' | null = bothCookiesPresent
    ? isCitizenPath(pathname)
      ? 'citizen'
      : 'staff'
    : citizenCookie
    ? 'citizen'
    : sessionCookie
    ? 'staff'
    : null
  const hasActiveSession = activeRealm !== null
  const isCitizen = activeRealm === 'citizen'
  const isStaff = activeRealm === 'staff'

  if (activeRealm && isRealmIdleExpired(req, activeRealm)) {
    console.warn('[proxy] Session expired due to inactivity', {
      realm: activeRealm,
      pathname,
    })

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
    clearAuthCookies(response, req)

    return SecurityHeadersStage.apply(req, applyNavigationHeaders(pathname, response))
  }

  const secondaryRealm: 'citizen' | 'staff' | null = bothCookiesPresent
    ? activeRealm === 'citizen'
      ? 'staff'
      : 'citizen'
    : null
  const secondaryExpired = secondaryRealm ? isRealmIdleExpired(req, secondaryRealm) : false
  if (secondaryExpired && secondaryRealm) {
    console.warn('[proxy] Secondary realm session expired due to inactivity', {
      realm: secondaryRealm,
      pathname,
    })
  }

  // 5. Strict Realm Routing (DEC-3 & DEC-38 Separation)
  // Ensure public assets and API routes (/api/**) are never intercepted by UI page redirects.
  if (!pathname.startsWith('/api/')) {
    // When isCitizen is true (has citizen session active for this route):
    // If pathname === '/' or targets internal dashboard/staff routes, redirect immediately to /citizen
    if (isCitizen && isInternalStaffRoute(pathname)) {
      const redirectRes = NextResponse.redirect(new URL('/citizen', req.url))
      return SecurityHeadersStage.apply(req, applyNavigationHeaders(pathname, redirectRes))
    }

    // When an enterprise staff user is active and requests /citizen or /citizen/:path*
    // (except unauthenticated public assets and public citizen manual), redirect to /
    if (
      isStaff &&
      !pathname.startsWith('/citizen/manual') &&
      (pathname === '/citizen' || pathname.startsWith('/citizen/'))
    ) {
      const redirectRes = NextResponse.redirect(new URL('/', req.url))
      return SecurityHeadersStage.apply(req, applyNavigationHeaders(pathname, redirectRes))
    }
  }

  // 6. Rate Limiting on sensitive routes & APIs
  const rateLimitTier = edgeRateLimiter.getTierForPath(pathname, {
    hasEnterpriseSession: isStaff,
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

  if (secondaryExpired && secondaryRealm) {
    clearRealmCookies(response, secondaryRealm, req)
  }

  // Sliding window: refresh activity timestamp for active sessions (never on logout routes or cleared cookies)
  const isLogoutRoute = LOGOUT_PATHS.has(pathname)
  const activeSessionCookieName = isCitizen
    ? authConfig.cookies.citizenSession
    : authConfig.cookies.session
  const activeTimestampCookieName = isCitizen
    ? authConfig.cookies.citizenSessionTimestamp
    : authConfig.cookies.sessionTimestamp
  const hasClearedActiveCookie =
    response.cookies.get(activeSessionCookieName)?.value === '' ||
    response.cookies.get(activeTimestampCookieName)?.value === ''

  if (hasActiveSession && !isLogoutRoute && !hasClearedActiveCookie) {
    response.cookies.set({
      name: activeTimestampCookieName,
      value: Date.now().toString(),
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: isCookieSecure(req),
    })
  }

  // 8. Apply Navigation Cache/Vary Guards & Security Headers
  return SecurityHeadersStage.apply(req, applyNavigationHeaders(pathname, response))
}

// Backward-compatible alias if needed during transition
export const middleware = proxy

export const config = {
  matcher: [
    '/api/:path*',
    '/((?!_next/static|_next/image|favicon\\.ico|api|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
  ],
}
