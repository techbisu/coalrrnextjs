/**
 * Security configuration — inactivity timeouts, session update debounce.
 * All values are env-overridable; never hardcode durations inline.
 *
 * Config: added to security.config.ts (S2 plan).
 */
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
     * Framing policy directives per route type for clickjacking mitigation.
     */
    framing: {
      strict: {
        xFrameOptions: 'DENY',
        frameAncestors: "'none'",
        frameSrc: "'self'",
        objectSrc: "'none'",
      },
      document: {
        xFrameOptions: 'SAMEORIGIN',
        frameAncestors: "'self'",
        frameSrc: "'self'",
        objectSrc: "'self'",
      },
      documentViewer: {
        xFrameOptions: 'SAMEORIGIN',
        frameAncestors: "'self'",
        frameSrc: "'self' blob:",
        objectSrc: "'self' blob:",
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
