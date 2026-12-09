/**
 * Security configuration — inactivity timeouts, session update debounce, framing headers.
 * All values are env-overridable; never hardcode durations or origins inline.
 *
 * Config: added to security.config.ts (S2 plan).
 */
import { env } from './env'

export type FramingMode = 'strict' | 'document' | 'documentViewer'

export interface FramingPolicy {
  readonly xFrameOptions?: 'DENY' | 'SAMEORIGIN'
  readonly frameAncestors: string
  readonly frameSrc: string
  readonly objectSrc: string
}

const DEV_DEFAULT_FRAME_ANCESTORS = [
  "'self'",
  'http://localhost:3000',
  'http://localhost:3030',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3030',
] as const

function normalizeCspSourceToken(token: string): string {
  const trimmed = token.trim()
  const unquoted = trimmed.toLowerCase().replace(/^'+|'+$/g, '')
  if (unquoted === 'self') return "'self'"
  if (unquoted === 'none') return "'none'"
  return trimmed
}

function resolveFrameAncestorsPolicy(
  mode: FramingMode,
  rawEnvValue: string | undefined,
  nodeEnv: string
): { frameAncestors: string; xFrameOptions?: 'DENY' | 'SAMEORIGIN' } {
  const trimmed = rawEnvValue?.trim()

  if (trimmed) {
    const tokens = trimmed
      .split(/[\s,]+/)
      .map(normalizeCspSourceToken)
      .filter(Boolean)

    if (tokens.length > 0) {
      if (tokens.every((t) => t === "'none'")) {
        return mode === 'strict'
          ? { frameAncestors: "'none'", xFrameOptions: 'DENY' }
          : { frameAncestors: "'self'", xFrameOptions: 'SAMEORIGIN' }
      }

      const nonNoneTokens = tokens.filter((t) => t !== "'none'")
      const deduped = Array.from(
        new Set(nonNoneTokens.includes("'self'") ? nonNoneTokens : ["'self'", ...nonNoneTokens])
      )
      const hasExternalOrigins = deduped.some((t) => t !== "'self'")

      return {
        frameAncestors: deduped.join(' '),
        xFrameOptions: hasExternalOrigins ? undefined : 'SAMEORIGIN',
      }
    }
  }

  if (nodeEnv === 'development') {
    return {
      frameAncestors: DEV_DEFAULT_FRAME_ANCESTORS.join(' '),
      xFrameOptions: undefined,
    }
  }

  if (mode === 'strict') {
    return { frameAncestors: "'none'", xFrameOptions: 'DENY' }
  }
  return { frameAncestors: "'self'", xFrameOptions: 'SAMEORIGIN' }
}

function buildFramingPolicy(mode: FramingMode): FramingPolicy {
  const { frameAncestors, xFrameOptions } = resolveFrameAncestorsPolicy(
    mode,
    env.CSP_FRAME_ANCESTORS,
    env.NODE_ENV
  )

  if (mode === 'documentViewer') {
    return {
      xFrameOptions,
      frameAncestors,
      frameSrc: "'self' blob:",
      objectSrc: "'self' blob:",
    }
  }

  if (mode === 'document') {
    return {
      xFrameOptions,
      frameAncestors,
      frameSrc: "'self'",
      objectSrc: "'self'",
    }
  }

  return {
    xFrameOptions,
    frameAncestors,
    frameSrc: "'self'",
    objectSrc: "'none'",
  }
}
/**
 * Sandbox attribute tokens for untrusted arbitrary HTML preview iframes.
 * Enforces least-privilege while allowing script execution and popup links.
 */
export const UNTRUSTED_HTML_IFRAME_SANDBOX = 'allow-scripts allow-same-origin allow-popups' as const

/**
 * Default sandbox attribute values for document/PDF preview iframes.
 * NOTE: Modern Chromium browsers (Chrome/Edge) strictly disable plugins (including the built-in
 * PDF viewer plugin) within any sandboxed browsing context (`<iframe sandbox="...">`).
 * When a PDF is loaded into a sandboxed iframe, Chrome blocks it with:
 * "This page has been blocked by Chrome" or ERR_BLOCKED_BY_CLIENT / ERR_BLOCKED_BY_RESPONSE.
 * Therefore, PDF preview iframes must NOT specify a sandbox attribute (omitted or undefined in React JSX),
 * relying on SAMEORIGIN framing headers, strict CSP frame-ancestors, and nosniff for clickjacking and injection protection.
 */
export const DOCUMENT_PREVIEW_IFRAME_SANDBOX: string | undefined = undefined

export const securityConfig = {
  inactivityTimeout: {
    /**
     * Enterprise (employee) users — tighter timeout for corporate compliance.
     * Default 30 minutes. Override with AUTH_TIMEOUT_ENTERPRISE_MIN.
     */
    enterpriseMinutes: Number(process.env.AUTH_TIMEOUT_ENTERPRISE_MIN ?? 30),

    /**
     * Citizen users — longer session for external portal UX.
     * Default 60 minutes. Override with AUTH_TIMEOUT_CITIZEN_MIN.
     */
    citizenMinutes: Number(process.env.AUTH_TIMEOUT_CITIZEN_MIN ?? 60),
  },

  /**
   * Permission cache — in-process cache of user roles/permissions consumed by
   * AuthorizationService. Direct DB grant writes (seeds, manual SQL migrations)
   * bypass app-level invalidation, so the TTL bounds how long a stale grant/
   * revoke can be served without a restart. Default 60 seconds.
   * Override with PERMISSION_CACHE_TTL_S. Admin invalidation endpoint:
   * POST /api/authorization/cache (scope: 'user' | 'all').
   */
  permissionCache: {
    ttlSeconds: Number(process.env.PERMISSION_CACHE_TTL_S ?? 60),
  },

  /**
   * Minimum gap between DB writes that update last_activity_at.
   * Prevents a write on every request; uses fire-and-forget after this gap.
   * Default 60 seconds.
   */
  sessionActivityDebounceMs: Number(process.env.SESSION_DEBOUNCE_MS ?? 60_000),

  /**
   * Security headers — applied by SecurityHeadersStage.
   */
  headers: {
    /**
     * Allowed hosts for HostValidationStage.
     * Space-separated, e.g. "example.com staging.example.com".
     * In dev, we allow all (undefined = skip check).
     */
    allowedHosts: process.env.ALLOWED_HOSTS?.split(' ').filter(Boolean) ?? [],

    /**
     * HSTS max-age in seconds. Default 1 year.
     */
    hstsMaxAgeSeconds: Number(process.env.HSTS_MAX_AGE ?? 31_536_000),

    /**
     * Specific viewer routes requiring 'blob:' in frame-src (e.g. client-side blob URL previewers).
     * Strictly restricted to minimize XSS impact surface from arbitrary blob URLs.
     */
    blobViewerRoutes: [
      '/documents/viewer',
    ] as const,

    /**
     * Document routes and preview/embed endpoints that allow same-origin framing without blob:.
     */
    documentRoutes: [
      '/documents',
      '/document-workspace',
    ] as const,

    /**
     * Document viewer route prefixes and exact paths requiring same-origin iframe embedding
     * (e.g. PDF/DOCX previewers, document viewer pages).
     * Kept for backward compatibility. Use blobViewerRoutes or documentRoutes instead.
     */
    documentViewerRoutes: [
      '/documents',
      '/documents/viewer',
      '/document-workspace',
    ] as const,

    /**
     * Default allowed frame ancestors in development when CSP_FRAME_ANCESTORS is unset.
     */
    devDefaultFrameAncestors: DEV_DEFAULT_FRAME_ANCESTORS,

    /**
     * Framing policy directives per route type for clickjacking mitigation.
     * Driven by CSP_FRAME_ANCESTORS (via env.ts) and NODE_ENV.
     */
    framing: {
      get strict(): FramingPolicy {
        return buildFramingPolicy('strict')
      },
      get document(): FramingPolicy {
        return buildFramingPolicy('document')
      },
      get documentViewer(): FramingPolicy {
        return buildFramingPolicy('documentViewer')
      },
    },

    /**
     * Iframe sandbox controls for document and PDF previewers.
     * Undefined by default to permit native Chromium PDF plugin rendering.
     */
    iframeSandbox: DOCUMENT_PREVIEW_IFRAME_SANDBOX,
  },

  /**
   * Maximum number of buckets retained in the in-memory EdgeRateLimiter store
   * before pruning expired/oldest entries to prevent unbounded memory growth.
   */
  edgeRateLimiterMaxEntries: Number(process.env.RL_EDGE_MAX_ENTRIES ?? 10_000),

  /**
   * Rate limiter tiers — consumed by upgraded RateLimiter.
   * windowMs and maxRequests per tier.
   */
  rateLimiter: {
    unauthenticated: {
      windowMs: Number(process.env.RL_UNAUTH_WINDOW_MS ?? 60_000),
      maxRequests: Number(process.env.RL_UNAUTH_MAX ?? (process.env.NODE_ENV === 'development' ? 500 : 60)),
    },
    citizen: {
      windowMs: Number(process.env.RL_CITIZEN_WINDOW_MS ?? 60_000),
      maxRequests: Number(process.env.RL_CITIZEN_MAX ?? (process.env.NODE_ENV === 'development' ? 1000 : 120)),
    },
    enterprise: {
      windowMs: Number(process.env.RL_ENTERPRISE_WINDOW_MS ?? 60_000),
      maxRequests: Number(process.env.RL_ENTERPRISE_MAX ?? (process.env.NODE_ENV === 'development' ? 2000 : 300)),
    },
    auth: {
      windowMs: Number(process.env.RL_AUTH_WINDOW_MS ?? 60_000),
      maxRequests: Number(process.env.RL_AUTH_MAX ?? (process.env.NODE_ENV === 'development' ? 30 : 5)),
    },
    upload: {
      windowMs: Number(process.env.RL_UPLOAD_WINDOW_MS ?? 60_000),
      maxRequests: Number(process.env.RL_UPLOAD_MAX ?? (process.env.NODE_ENV === 'development' ? 100 : 20)),
    },
  },
} as const
