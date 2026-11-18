import { describe, it, expect } from 'vitest'
import { env } from '@/core/config/env'
import { getFileTokenSecret } from '@/core/authorization/utils/signed-token'
import { nowEpoch } from '@/shared/utils/epoch'

describe('Environment Configuration & Epoch Standardization', () => {
  it('validates and exports core env properties through single source of truth', () => {
    expect(env).toBeDefined()
    expect(['development', 'test', 'production']).toContain(env.NODE_ENV)
    expect(typeof env.ENABLE_DEV_ENDPOINTS).toBe('boolean')
    expect(typeof env.ALLOW_TEST_OTP_EXPOSURE).toBe('boolean')
    // Optional secrets default to undefined if not set in environment
    expect(env.CRON_SECRET === undefined || typeof env.CRON_SECRET === 'string').toBe(true)
    expect(env.FILE_TOKEN_SECRET === undefined || typeof env.FILE_TOKEN_SECRET === 'string').toBe(true)
  })

  it('getFileTokenSecret resolves secret from env or fallback string with minimum 32 chars', () => {
    const secret = getFileTokenSecret()
    expect(typeof secret).toBe('string')
    expect(secret.length).toBeGreaterThanOrEqual(32)
  })

  it('nowEpoch returns canonical seconds-based bigint timestamp (not milliseconds)', () => {
    const ts = nowEpoch()
    expect(typeof ts).toBe('bigint')

    const tsNumber = Number(ts)
    const msNow = Date.now()
    const secondsNow = Math.floor(msNow / 1000)

    // Timestamp must be within 2 seconds of current time in seconds
    expect(Math.abs(tsNumber - secondsNow)).toBeLessThanOrEqual(2)

    // Prove it is NOT milliseconds: seconds is ~1.7e9, milliseconds is ~1.7e12
    expect(tsNumber).toBeLessThan(1e11)
  })
})
