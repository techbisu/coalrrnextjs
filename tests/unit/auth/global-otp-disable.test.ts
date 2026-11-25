import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { authConfig } from '@/core/config/auth.config'
import { POST as eclLoginPOST } from '@/app/api/auth/login/route'
import { POST as citizenLoginPOST } from '@/app/api/citizen/auth/login/route'
import { adminUserRepository, systemConfigRepository } from '@/infrastructure/di/Container'
import * as citizenAuthLib from '@/lib/citizen-auth'
import * as otpLib from '@/lib/otp'
import { db } from '@/lib/db'
import bcrypt from 'bcrypt'

describe('Global OTP Disable Invariant & Login Flows', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
  })

  describe('authConfig.isOtpGloballyEnabled evaluation', () => {
    it('returns false when DISABLE_OTP is set to true', () => {
      process.env.DISABLE_OTP = 'true'
      expect(authConfig.isOtpGloballyEnabled()).toBe(false)
    })

    it('returns false when DISABLE_OTP is set to 1', () => {
      process.env.DISABLE_OTP = '1'
      expect(authConfig.isOtpGloballyEnabled()).toBe(false)
    })

    it('returns false when NEXT_PUBLIC_DISABLE_OTP is set to true', () => {
      process.env.NEXT_PUBLIC_DISABLE_OTP = 'true'
      expect(authConfig.isOtpGloballyEnabled()).toBe(false)
    })

    it('returns false when GLOBAL_OTP_ENABLED is set to false', () => {
      process.env.GLOBAL_OTP_ENABLED = 'false'
      expect(authConfig.isOtpGloballyEnabled()).toBe(false)
    })

    it('returns false when DB sys_config has global_otp_enabled="false"', () => {
      delete process.env.DISABLE_OTP
      delete process.env.NEXT_PUBLIC_DISABLE_OTP
      delete process.env.GLOBAL_OTP_ENABLED
      expect(authConfig.isOtpGloballyEnabled('false')).toBe(false)
      expect(authConfig.isOtpGloballyEnabled('0')).toBe(false)
      expect(authConfig.isOtpGloballyEnabled('disabled')).toBe(false)
    })

    it('returns true when no disable flags are set and DB says true', () => {
      delete process.env.DISABLE_OTP
      delete process.env.NEXT_PUBLIC_DISABLE_OTP
      delete process.env.GLOBAL_OTP_ENABLED
      expect(authConfig.isOtpGloballyEnabled('true')).toBe(true)
    })
  })

  describe('POST /api/auth/login (ECL Staff Login)', () => {
    it('bypasses OTP and issues session immediately when OTP is globally disabled even if user.otpEnabled is true', async () => {
      process.env.DISABLE_OTP = 'true'

      const passwordHash = await bcrypt.hash('Password123!', 10)
      const mockOfficer = {
        id: 77,
        name: 'Nodal Officer ECL',
        email: 'officer@coalrr.gov.in',
        passwordHash,
        otpEnabled: true, // User has OTP enabled, but global toggle must override
        isActive: true,
        verifiedAt: new Date('2026-01-01'),
      }

      vi.spyOn(adminUserRepository, 'findByEmail').mockResolvedValue(mockOfficer as any)
      vi.spyOn(adminUserRepository, 'updatePasswordHash').mockResolvedValue()
      vi.spyOn(systemConfigRepository, 'findByKey').mockResolvedValue({
        id: 'cfg-1',
        key: 'global_otp_enabled',
        value: 'false',
      } as any)
      vi.spyOn(db.auth_session, 'create').mockResolvedValue({} as any)
      vi.spyOn(db.user, 'findUnique').mockResolvedValue({
        user_id: 77,
        name: 'Nodal Officer ECL',
        tenant_id: 'coalrr-ecl',
        email: 'officer@coalrr.gov.in',
        mobile: '9876543210',
        designation: 'Nodal Officer',
      } as any)
      vi.spyOn(db.model_has_role, 'findMany').mockResolvedValue([])
      vi.spyOn(db.role_has_permission, 'findMany').mockResolvedValue([])
      vi.spyOn(db.model_has_permission, 'findMany').mockResolvedValue([])
      vi.spyOn(db.user_org_scope, 'findMany').mockResolvedValue([])

      const req = new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          portal: 'ecl',
          email: 'officer@coalrr.gov.in',
          password: 'Password123!',
        }),
      })

      const res = await eclLoginPOST(req)
      const body = await res.json()

      expect(res.status).toBe(200)
      expect(body.requireOtp).toBe(false)
      expect(body.user.name).toBe('Nodal Officer ECL')
      expect(body.user.id).toBe('77')
    })

    it('requires OTP when OTP is globally enabled and user has otpEnabled=true', async () => {
      delete process.env.DISABLE_OTP
      process.env.GLOBAL_OTP_ENABLED = 'true'

      const passwordHash = await bcrypt.hash('Password123!', 10)
      const mockOfficer = {
        id: 77,
        name: 'Nodal Officer ECL',
        email: 'officer@coalrr.gov.in',
        passwordHash,
        otpEnabled: true,
        isActive: true,
        verifiedAt: new Date('2026-01-01'),
      }

      vi.spyOn(adminUserRepository, 'findByEmail').mockResolvedValue(mockOfficer as any)
      vi.spyOn(adminUserRepository, 'updatePasswordHash').mockResolvedValue()
      vi.spyOn(systemConfigRepository, 'findByKey').mockResolvedValue({
        id: 'cfg-1',
        key: 'global_otp_enabled',
        value: 'true',
      } as any)
      vi.spyOn(otpLib, 'generateAndSendOTP').mockResolvedValue({
        sessionId: 'otp-session-77',
        devOtp: '654321',
      })

      const req = new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          portal: 'ecl',
          email: 'officer@coalrr.gov.in',
          password: 'Password123!',
        }),
      })

      const res = await eclLoginPOST(req)
      const body = await res.json()

      expect(res.status).toBe(200)
      expect(body.requireOtp).toBe(true)
      expect(body.sessionId).toBe('otp-session-77')
    })
  })

  describe('POST /api/citizen/auth/login (Citizen Portal Login)', () => {
    it('bypasses OTP and issues citizen session cookies immediately when OTP is globally disabled', async () => {
      process.env.DISABLE_OTP = 'true'

      const mockCitizen = {
        id: 'cit-uuid-1',
        full_name: 'Rameshwar Mahato',
        mobile: '9876543210',
      }

      vi.spyOn(citizenAuthLib, 'findCitizenByMobile').mockResolvedValue(mockCitizen as any)
      vi.spyOn(systemConfigRepository, 'findByKey').mockResolvedValue({
        id: 'cfg-1',
        key: 'global_otp_enabled',
        value: 'false',
      } as any)
      vi.spyOn(citizenAuthLib, 'createCitizenSessionToken').mockResolvedValue({
        token: 'mock-citizen-token',
        expires_at: new Date(Date.now() + 86400000),
        cookieName: 'coalrr_citizen_session',
        timestampCookieName: 'coalrr_citizen_session_ts',
        cookieOpts: {
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          expires: new Date(Date.now() + 86400000),
          secure: false,
        },
      })

      const req = new NextRequest('http://localhost:3000/api/citizen/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          mobile: '9876543210',
          mode: 'login',
        }),
      })

      const res = await citizenLoginPOST(req)
      const body = await res.json()

      expect(res.status).toBe(200)
      expect(body.requireOtp).toBe(false)
      expect(body.success).toBe(true)
      expect(body.citizen.name).toBe('Rameshwar Mahato')
      expect(res.cookies.get('coalrr_citizen_session')?.value).toBe('mock-citizen-token')
    })

    it('requires OTP when OTP is globally enabled', async () => {
      delete process.env.DISABLE_OTP
      process.env.GLOBAL_OTP_ENABLED = 'true'

      const mockCitizen = {
        id: 'cit-uuid-1',
        full_name: 'Rameshwar Mahato',
        mobile: '9876543210',
      }

      vi.spyOn(citizenAuthLib, 'findCitizenByMobile').mockResolvedValue(mockCitizen as any)
      vi.spyOn(systemConfigRepository, 'findByKey').mockResolvedValue({
        id: 'cfg-1',
        key: 'global_otp_enabled',
        value: 'true',
      } as any)
      vi.spyOn(otpLib, 'generateAndSendOTP').mockResolvedValue({
        sessionId: 'cit-otp-session-1',
        devOtp: '112233',
      })

      const req = new NextRequest('http://localhost:3000/api/citizen/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          mobile: '9876543210',
          mode: 'login',
        }),
      })

      const res = await citizenLoginPOST(req)
      const body = await res.json()

      expect(res.status).toBe(200)
      expect(body.requireOtp).toBe(true)
      expect(body.sessionId).toBe('cit-otp-session-1')
    })
  })
})
