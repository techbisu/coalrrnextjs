import { describe, it, expect, vi, beforeEach } from 'vitest'
import { generateAndSendOTP, resendOTP } from '@/lib/otp'
import { authConfig } from '@/core/config/auth.config'
import { db } from '@/lib/db'
import { EventBus } from '@/core/notifications/EventBus'
import { Audit } from '@/core/audit/services/AuditService'

describe('OTP Test Exposure Invariant', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
    vi.spyOn(EventBus, 'publish').mockResolvedValue(undefined as any)
    vi.spyOn(Audit, 'logCustomAction').mockResolvedValue(undefined as any)
  })

  it('exposes devOtp when allowTestOtpExposure is enabled', async () => {
    vi.spyOn(authConfig, 'allowTestOtpExposure', 'get').mockReturnValue(true)

    vi.spyOn(db.otp_session, 'create').mockResolvedValue({
      id: 'session-exposed-1',
      user_id: 1,
      contact_value: 'test@example.com',
      purpose: 'AUTH_LOGIN',
      otp_hash: 'mockhash',
      expires_at: new Date(Date.now() + 600000),
      is_used: false,
      attempts: 0,
      send_attempts: 0,
      entry_ts: BigInt(Date.now()),
      updt_ts: new Date(),
    } as any)

    const result = await generateAndSendOTP(1, 'auth', 'test@example.com', 'AUTH_LOGIN')
    expect(result.sessionId).toBe('session-exposed-1')
    expect(result.devOtp).toBeDefined()
    expect(typeof result.devOtp).toBe('string')
    expect(result.devOtp).toHaveLength(6)
  })

  it('does NOT expose devOtp when allowTestOtpExposure is disabled (production default)', async () => {
    vi.spyOn(authConfig, 'allowTestOtpExposure', 'get').mockReturnValue(false)

    vi.spyOn(db.otp_session, 'create').mockResolvedValue({
      id: 'session-hidden-1',
      user_id: 1,
      contact_value: 'test@example.com',
      purpose: 'AUTH_LOGIN',
      otp_hash: 'mockhash',
      expires_at: new Date(Date.now() + 600000),
      is_used: false,
      attempts: 0,
      send_attempts: 0,
      entry_ts: BigInt(Date.now()),
      updt_ts: new Date(),
    } as any)

    const result = await generateAndSendOTP(1, 'auth', 'test@example.com', 'AUTH_LOGIN')
    expect(result.sessionId).toBe('session-hidden-1')
    expect(result.devOtp).toBeUndefined()
  })

  it('resendOTP honors allowTestOtpExposure flag correctly', async () => {
    // 1. When enabled: returns devOtp
    vi.spyOn(authConfig, 'allowTestOtpExposure', 'get').mockReturnValue(true)

    vi.spyOn(db.otp_session, 'findUnique').mockResolvedValue({
      id: 'session-resend-1',
      user_id: 2,
      contact_value: '9876543210',
      purpose: 'CITIZEN_LOGIN',
      is_used: false,
      attempts: 0,
      send_attempts: 0,
      expires_at: new Date(Date.now() + 600000),
    } as any)

    vi.spyOn(db.otp_session, 'update').mockResolvedValue({
      id: 'session-resend-1',
      send_attempts: 1,
      expires_at: new Date(Date.now() + 600000),
    } as any)

    const exposedResend = await resendOTP('session-resend-1')
    expect(exposedResend.success).toBe(true)
    expect(exposedResend.devOtp).toBeDefined()
    expect(typeof exposedResend.devOtp).toBe('string')

    // 2. When disabled: omits devOtp
    vi.spyOn(authConfig, 'allowTestOtpExposure', 'get').mockReturnValue(false)
    const hiddenResend = await resendOTP('session-resend-1')
    expect(hiddenResend.success).toBe(true)
    expect(hiddenResend.devOtp).toBeUndefined()
  })

  it('allows allowTestOtpExposure in production when ALLOW_TEST_OTP_EXPOSURE=true for local testing', () => {
    const originalNodeEnv = process.env.NODE_ENV
    const originalFlag = process.env.ALLOW_TEST_OTP_EXPOSURE
    try {
      ;(process.env as any).NODE_ENV = 'production'
      process.env.ALLOW_TEST_OTP_EXPOSURE = 'true'
      expect(authConfig.allowTestOtpExposure).toBe(true)
    } finally {
      ;(process.env as any).NODE_ENV = originalNodeEnv
      if (originalFlag !== undefined) {
        process.env.ALLOW_TEST_OTP_EXPOSURE = originalFlag
      } else {
        delete process.env.ALLOW_TEST_OTP_EXPOSURE
      }
    }
  })

  it('guarantees allowTestOtpExposure is false in production when explicitly set to false', () => {
    const originalNodeEnv = process.env.NODE_ENV
    const originalFlag = process.env.ALLOW_TEST_OTP_EXPOSURE
    try {
      ;(process.env as any).NODE_ENV = 'production'
      process.env.ALLOW_TEST_OTP_EXPOSURE = 'false'
      expect(authConfig.allowTestOtpExposure).toBe(false)
    } finally {
      ;(process.env as any).NODE_ENV = originalNodeEnv
      if (originalFlag !== undefined) {
        process.env.ALLOW_TEST_OTP_EXPOSURE = originalFlag
      } else {
        delete process.env.ALLOW_TEST_OTP_EXPOSURE
      }
    }
  })
})
