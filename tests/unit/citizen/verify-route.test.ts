import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/citizen/auth/verify/route'
import * as otpLib from '@/lib/otp'
import { db } from '@/lib/db'
import { Container } from '@/core/di/Container'
import { isCookieSecure, applySessionCookies } from '@/lib/citizen-auth'
import { NextResponse } from 'next/server'

describe('POST /api/citizen/auth/verify route test', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('runs CASE 1: OTP verification without PAN for existing citizen and sets session cookies', async () => {
    vi.spyOn(db.otp_session, 'findFirst').mockResolvedValue({
      id: 'otp-sess-1',
      contact_value: '9876543210',
      is_used: false,
      purpose: 'CITIZEN_LOGIN',
      expires_at: new Date(Date.now() + 60000),
      updt_ts: new Date(),
      entry_ts: new Date(),
    } as any)

    vi.spyOn(otpLib, 'verifyOTP').mockResolvedValue({
      success: true,
      session: {
        id: 'otp-sess-1',
        contact_value: '9876543210',
      },
    })

    const mockAccount = {
      id: 'a0000000-0000-4000-8000-000000000001',
      pan_hash: 'abc',
      pan_number_enc: null,
      full_name: 'Test Citizen',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
    }

    vi.spyOn(Container.citizenRepository, 'findAccountByMobile').mockResolvedValue(mockAccount as any)
    vi.spyOn(Container.citizenRepository, 'recordConsent').mockResolvedValue({} as any)
    vi.spyOn(Container.citizenRepository, 'createSession').mockResolvedValue({} as any)

    const req = new NextRequest('http://localhost:3050/api/citizen/auth/verify', {
      method: 'POST',
      body: JSON.stringify({
        mobile_no: '9876543210',
        otp: '123456',
        dpdp_consent: true,
      }),
    })

    const res = await POST(req)
    const json = await res.json()
    expect(res.status).toBe(200)
    expect(json.success).toBe(true)
    expect(json.citizen.id).toBe(mockAccount.id)

    // Verify cookies are set on the response
    const setCookie = res.headers.get('set-cookie') || ''
    expect(setCookie).toContain('coalrr_citizen_session')
    expect(setCookie).toContain('coalrr_citizen_session_ts')
  })

  it('runs CASE 2: KYC registration with PAN', async () => {
    vi.spyOn(db.otp_session, 'findUnique').mockResolvedValue({
      id: 'otp-sess-2',
      contact_value: '9876543210',
      is_used: false,
      purpose: 'CITIZEN_REGISTER',
      expires_at: new Date(Date.now() + 60000),
      updt_ts: new Date(),
      entry_ts: new Date(),
    } as any)

    vi.spyOn(otpLib, 'verifyOTP').mockResolvedValue({
      success: true,
      session: {
        id: 'otp-sess-2',
        contact_value: '9876543210',
      },
    })

    const mockAccount = {
      id: 'a0000000-0000-4000-8000-000000000002',
      pan_hash: 'abc',
      full_name: 'New Citizen',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
    }

    vi.spyOn(Container.citizenRepository, 'findAccountByPanHash').mockResolvedValue(null)
    vi.spyOn(Container.citizenRepository, 'findLandOwnerByPanHash').mockResolvedValue(null)
    vi.spyOn(Container.citizenRepository, 'upsertAccount').mockResolvedValue(mockAccount as any)
    vi.spyOn(Container.citizenRepository, 'recordConsent').mockResolvedValue({} as any)
    vi.spyOn(Container.citizenRepository, 'createSession').mockResolvedValue({} as any)

    const req = new NextRequest('http://localhost:3050/api/citizen/auth/verify', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: 'otp-sess-2',
        otp: '123456',
        pan: 'ABCDE1234F',
        full_name: 'New Citizen',
        dpdp_consent: true,
      }),
    })

    const res = await POST(req)
    const json = await res.json()
    expect(res.status).toBe(200)
    expect(json.success).toBe(true)
    expect(json.citizen.pan_last4).toBe('234F')
  })

  it('returns 400 when body is missing or invalid', async () => {
    const req = new NextRequest('http://localhost:3050/api/citizen/auth/verify', {
      method: 'POST',
      body: JSON.stringify({}),
    })

    const res = await POST(req)
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toBeDefined()
  })

  it('returns 400 when session is expired or not found', async () => {
    vi.spyOn(db.otp_session, 'findUnique').mockResolvedValue(null)

    const req = new NextRequest('http://localhost:3050/api/citizen/auth/verify', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: 'nonexistent-session',
        otp: '123456',
        dpdp_consent: true,
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toContain('Invalid or expired OTP session')
  })

  it('returns 400 when PAN format is invalid during KYC binding', async () => {
    vi.spyOn(db.otp_session, 'findUnique').mockResolvedValue({
      id: 'otp-sess-invalid-pan',
      contact_value: '9876543210',
      is_used: false,
      purpose: 'CITIZEN_REGISTER',
      expires_at: new Date(Date.now() + 60000),
      updt_ts: new Date(),
      entry_ts: new Date(),
    } as any)

    vi.spyOn(otpLib, 'verifyOTP').mockResolvedValue({
      success: true,
      session: {
        id: 'otp-sess-invalid-pan',
        contact_value: '9876543210',
      },
    })

    const req = new NextRequest('http://localhost:3050/api/citizen/auth/verify', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: 'otp-sess-invalid-pan',
        otp: '123456',
        pan: 'INVALID_PAN',
        dpdp_consent: true,
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(400)
  })
})

describe('isCookieSecure() resilience and security policy', () => {
  const origEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...origEnv }
  })

  it('respects COOKIE_SECURE explicit override', () => {
    process.env.COOKIE_SECURE = 'true'
    expect(isCookieSecure()).toBe(true)

    process.env.COOKIE_SECURE = 'false'
    expect(isCookieSecure()).toBe(false)
  })

  it('returns false for explicit http:// URL in development or production', () => {
    delete process.env.COOKIE_SECURE
    process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:3050'
    expect(isCookieSecure()).toBe(false)
  })

  it('handles undefined or empty URL without throwing', () => {
    delete process.env.COOKIE_SECURE
    delete process.env.NEXT_PUBLIC_APP_URL
    delete process.env.APP_URL
    expect(() => isCookieSecure()).not.toThrow()
  })

  it('returns true for production environment with https URL', () => {
    delete process.env.COOKIE_SECURE
    ;(process.env as any).NODE_ENV = 'production'
    delete process.env.ALLOW_HTTP_COOKIES
    process.env.NEXT_PUBLIC_APP_URL = 'https://coalrr.gov.in'
    expect(isCookieSecure()).toBe(true)
  })

  it('respects x-forwarded-proto for ngrok HTTPS vs http://localhost', () => {
    delete process.env.COOKIE_SECURE
    delete process.env.ALLOW_HTTP_COOKIES
    ;(process.env as any).NODE_ENV = 'development'
    process.env.NEXT_PUBLIC_APP_URL = '"http://localhost:3000"'

    expect(isCookieSecure('https')).toBe(true)
    expect(isCookieSecure({ headers: new Headers({ 'x-forwarded-proto': 'https, http' }) })).toBe(true)
    expect(isCookieSecure('http')).toBe(false)

    ;(process.env as any).NODE_ENV = 'production'
    expect(isCookieSecure('http')).toBe(false)
    expect(isCookieSecure()).toBe(false)

    process.env.ALLOW_HTTP_COOKIES = 'false'
    expect(isCookieSecure('https')).toBe(true)
    process.env.ALLOW_HTTP_COOKIES = 'true'
    expect(isCookieSecure('https')).toBe(false)
  })
})

describe('applySessionCookies() helper contract', () => {
  it('applies HttpOnly session token and HttpOnly timestamp cookie', () => {
    const res = NextResponse.json({ ok: true })
    const sess = {
      token: 'test-token-123',
      cookieName: 'coalrr_citizen_session',
      timestampCookieName: 'coalrr_citizen_session_ts',
      cookieOpts: {
        httpOnly: true as const,
        sameSite: 'lax' as const,
        path: '/' as const,
        expires: new Date(Date.now() + 86400000),
        secure: false,
      },
    }

    const modified = applySessionCookies(res, sess)
    const cookies = modified.cookies.getAll()
    const sessionCookie = cookies.find((c) => c.name === 'coalrr_citizen_session')
    const tsCookie = cookies.find((c) => c.name === 'coalrr_citizen_session_ts')

    expect(sessionCookie).toBeDefined()
    expect(sessionCookie?.value).toBe('test-token-123')
    expect(sessionCookie?.httpOnly).toBe(true)

    expect(tsCookie).toBeDefined()
    expect(tsCookie?.httpOnly).toBe(true)
  })
})
