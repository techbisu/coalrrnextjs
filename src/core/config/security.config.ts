/**
 * Security configuration — inactivity timeouts, session update debounce.
 * All values are env-overridable; never hardcode durations inline.
 *
 * Config: added to security.config.ts (S2 plan).
 */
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
  },

  /**
   * Rate limiter tiers — consumed by upgraded RateLimiter.
   * windowMs and maxRequests per tier.
   */
  rateLimiter: {
    unauthenticated: {
      windowMs: Number(process.env.RL_UNAUTH_WINDOW_MS ?? 60_000),
      maxRequests: Number(process.env.RL_UNAUTH_MAX ?? 30),
    },
    citizen: {
      windowMs: Number(process.env.RL_CITIZEN_WINDOW_MS ?? 60_000),
      maxRequests: Number(process.env.RL_CITIZEN_MAX ?? 60),
    },
    enterprise: {
      windowMs: Number(process.env.RL_ENTERPRISE_WINDOW_MS ?? 60_000),
      maxRequests: Number(process.env.RL_ENTERPRISE_MAX ?? 120),
    },
    auth: {
      windowMs: Number(process.env.RL_AUTH_WINDOW_MS ?? 60_000),
      maxRequests: Number(process.env.RL_AUTH_MAX ?? 5),
    },
    upload: {
      windowMs: Number(process.env.RL_UPLOAD_WINDOW_MS ?? 60_000),
      maxRequests: Number(process.env.RL_UPLOAD_MAX ?? 10),
    },
  },
} as const
