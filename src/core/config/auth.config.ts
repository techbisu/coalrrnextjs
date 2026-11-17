import { env } from './env'
import { securityConfig } from './security.config'

export const authConfig = {
  globalOtpEnabled: env.GLOBAL_OTP_ENABLED ?? true,

  /**
   * Whether to expose generated OTPs in API responses and logs for test/QA automation.
   * - In development (NODE_ENV === 'development'), always enabled.
   * - In production/staging, enabled when ALLOW_TEST_OTP_EXPOSURE=true in environment.
   */
  allowTestOtpExposure: Boolean(env.ALLOW_TEST_OTP_EXPOSURE || env.NODE_ENV === 'development'),

  /**
   * Session inactivity timeout configuration in minutes.
   * Derived from securityConfig.inactivityTimeout with env fallback.
   */
  idleTimeout: {
    enterpriseMinutes: securityConfig.inactivityTimeout.enterpriseMinutes, // default 30
    citizenMinutes: securityConfig.inactivityTimeout.citizenMinutes, // default 60
    defaultMinutes: Number(process.env.AUTH_IDLE_TIMEOUT_MIN ?? 30),
  },

  /**
   * Canonical session cookie identifiers.
   */
  cookies: {
    session: 'coalrr_session',
    citizenSession: 'coalrr_citizen_session',
    sessionTimestamp: 'coalrr_session_ts',
    citizenSessionTimestamp: 'coalrr_citizen_session_ts',
  },
} as const
