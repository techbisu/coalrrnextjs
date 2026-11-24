import { env } from './env'
import { securityConfig } from './security.config'

const isProduction = env.NODE_ENV === 'production' || process.env.NODE_ENV === 'production'
const hasTestOtpExposureSet =
  process.env.ALLOW_TEST_OTP_EXPOSURE === 'true' ||
  process.env.ALLOW_TEST_OTP_EXPOSURE === '1'

// Startup guard: Test OTP exposure is strictly forbidden in production
if (isProduction && hasTestOtpExposureSet) {
  throw new Error('FATAL SECURITY INVARIANT VIOLATION: allowTestOtpExposure is strictly forbidden in production.')
}

export const authConfig = {
  globalOtpEnabled: env.GLOBAL_OTP_ENABLED ?? true,

  /**
   * Whether to expose generated OTPs in API responses and logs for test/QA automation.
   * - In production, always strictly false (throws error if attempted to be enabled).
   * - In development (NODE_ENV === 'development'), enabled.
   * - In staging/test, enabled when ALLOW_TEST_OTP_EXPOSURE=true in environment.
   */
  get allowTestOtpExposure(): boolean {
    const prod = process.env.NODE_ENV === 'production' || env.NODE_ENV === 'production'
    const isExplicitlyTrue =
      process.env.ALLOW_TEST_OTP_EXPOSURE === 'true' ||
      process.env.ALLOW_TEST_OTP_EXPOSURE === '1'
    if (prod) {
      if (isExplicitlyTrue) {
        throw new Error('FATAL SECURITY INVARIANT VIOLATION: allowTestOtpExposure is strictly forbidden in production.')
      }
      return false
    }
    const isExplicitlyFalse =
      process.env.ALLOW_TEST_OTP_EXPOSURE === 'false' ||
      process.env.ALLOW_TEST_OTP_EXPOSURE === '0'
    if (isExplicitlyFalse) {
      return false
    }
    return Boolean(env.ALLOW_TEST_OTP_EXPOSURE || env.NODE_ENV === 'development')
  },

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
