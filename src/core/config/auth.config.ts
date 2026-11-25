import { env } from './env'
import { securityConfig } from './security.config'

// Startup guard: Test OTP exposure is allowed for testing (even in production) unless explicitly disabled
const hasTestOtpExposureSet =
  process.env.ALLOW_TEST_OTP_EXPOSURE === 'true' ||
  process.env.ALLOW_TEST_OTP_EXPOSURE === '1'

export const authConfig = {
  /**
   * Evaluates whether OTP is enabled globally.
   * Checks runtime process.env flags, validated env config, and optional database sys_config value.
   * If DISABLE_OTP=true, NEXT_PUBLIC_DISABLE_OTP=true, OTP_DISABLED=true, GLOBAL_OTP_ENABLED=false,
   * or DB key global_otp_enabled is 'false', OTP is treated as globally disabled.
   */
  isOtpGloballyEnabled(dbConfigValue?: string | null): boolean {
    // 1. Check DB configuration override if provided
    if (typeof dbConfigValue === 'string') {
      const dbLower = dbConfigValue.trim().toLowerCase()
      if (dbLower === 'false' || dbLower === '0' || dbLower === 'disabled' || dbLower === 'off' || dbLower === 'no') {
        return false
      }
    }

    // 2. Check process.env flags directly (handles runtime container env injection without full restart if modified)
    const disableOtpRaw = (process.env.DISABLE_OTP || process.env.NEXT_PUBLIC_DISABLE_OTP || process.env.OTP_DISABLED || '')
      .trim()
      .toLowerCase()
    if (disableOtpRaw === 'true' || disableOtpRaw === '1' || disableOtpRaw === 'yes' || disableOtpRaw === 'on') {
      return false
    }

    const globalOtpEnabledRaw = (process.env.GLOBAL_OTP_ENABLED || process.env.NEXT_PUBLIC_GLOBAL_OTP_ENABLED || '')
      .trim()
      .toLowerCase()
    if (globalOtpEnabledRaw === 'false' || globalOtpEnabledRaw === '0' || globalOtpEnabledRaw === 'off' || globalOtpEnabledRaw === 'no') {
      return false
    }

    // 3. Check parsed env layer
    if (env.DISABLE_OTP === true || env.NEXT_PUBLIC_DISABLE_OTP === true || env.GLOBAL_OTP_ENABLED === false) {
      return false
    }

    return true
  },

  get globalOtpEnabled(): boolean {
    return this.isOtpGloballyEnabled()
  },

  /**
   * Whether to expose generated OTPs in API responses and logs for test/QA automation.
   * Enabled for testing across all environments (including production local testing),
   * unless explicitly disabled via ALLOW_TEST_OTP_EXPOSURE=false.
   */
  get allowTestOtpExposure(): boolean {
    const isExplicitlyFalse =
      process.env.ALLOW_TEST_OTP_EXPOSURE === 'false' ||
      process.env.ALLOW_TEST_OTP_EXPOSURE === '0'
    if (isExplicitlyFalse) {
      return false
    }

    const isExplicitlyTrue =
      process.env.ALLOW_TEST_OTP_EXPOSURE === 'true' ||
      process.env.ALLOW_TEST_OTP_EXPOSURE === '1'
    if (isExplicitlyTrue) {
      return true
    }

    return Boolean(env.ALLOW_TEST_OTP_EXPOSURE ?? true)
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
