// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { eclRegistrationSchema } from '@/shared/schemas/ecl-registration.schema'
import { RegistrationContactTokenService } from '@/modules/admin/users/application/services/RegistrationContactTokenService'
import { POST } from '@/app/api/auth/login/route'
import { adminUserRepository } from '@/infrastructure/di/Container'
import { db } from '@/lib/db'
import { NextRequest } from 'next/server'
import bcrypt from 'bcrypt'

describe('ECL Employee Registration & Verification Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. Zod Validation (eclRegistrationSchema)', () => {
    const validUnitData = {
      name: 'Ramesh Kumar',
      employee_id: 'ECL12345',
      designation: 'Surveyor',
      email: 'ramesh.kumar@easterncoal.gov.in',
      email_otp_token: 'mock-valid-email-token',
      mobile: '9876543210',
      mobile_otp_token: 'mock-valid-mobile-token',
      username: 'ramesh_kumar',
      password: 'Password@123',
      confirm_password: 'Password@123',
      area_cd: '4101',
      mine_cd: '4103',
      captcha_id: 'captcha-uuid-1',
      captcha_solution: 'A1B2',
    }

    it('validates a complete, valid UNIT scope registration input', () => {
      const parsed = eclRegistrationSchema.safeParse(validUnitData)
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.name).toBe('Ramesh Kumar')
        expect(parsed.data.employee_id).toBe('ECL12345')
        expect(parsed.data.designation).toBe('Surveyor')
      }
    })

    it('validates a valid AREA scope registration input (area_cd present, mine_cd null)', () => {
      const areaData = {
        ...validUnitData,
        designation: 'Area Land Officer',
        mine_cd: null,
      }
      const parsed = eclRegistrationSchema.safeParse(areaData)
      expect(parsed.success).toBe(true)
    })

    it('validates a valid HQ scope registration input (area_cd null, mine_cd null)', () => {
      const hqData = {
        ...validUnitData,
        designation: 'Land Officer (L&RE)',
        area_cd: null,
        mine_cd: null,
      }
      const parsed = eclRegistrationSchema.safeParse(hqData)
      expect(parsed.success).toBe(true)
    })

    it('rejects mismatched passwords', () => {
      const mismatched = {
        ...validUnitData,
        confirm_password: 'DifferentPassword@123',
      }
      const parsed = eclRegistrationSchema.safeParse(mismatched)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        const issues = parsed.error.issues
        const hasMismatchError = issues.some(
          (i) => i.path.includes('confirm_password') && i.message === 'validation.password_mismatch'
        )
        expect(hasMismatchError).toBe(true)
      }
    })

    it('rejects invalid or unauthorized designation (e.g. offline apex director per DEC-56)', () => {
      const invalidDesignation = {
        ...validUnitData,
        designation: 'Director Technical',
      }
      const parsed = eclRegistrationSchema.safeParse(invalidDesignation)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        const hasDesignationError = parsed.error.issues.some((i) => i.path.includes('designation'))
        expect(hasDesignationError).toBe(true)
      }
    })

    it('rejects UNIT scope designation when mine_cd is missing', () => {
      const missingMine = {
        ...validUnitData,
        designation: 'Surveyor',
        area_cd: '4101',
        mine_cd: null,
      }
      const parsed = eclRegistrationSchema.safeParse(missingMine)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        const hasScopeError = parsed.error.issues.some(
          (i) => i.message === 'validation.invalid_scope_assignment'
        )
        expect(hasScopeError).toBe(true)
      }
    })

    it('rejects weak password lacking special characters or uppercase', () => {
      const weakPassword = {
        ...validUnitData,
        password: 'password123',
        confirm_password: 'password123',
      }
      const parsed = eclRegistrationSchema.safeParse(weakPassword)
      expect(parsed.success).toBe(false)
    })

    it('rejects invalid username with forbidden characters', () => {
      const badUsername = {
        ...validUnitData,
        username: 'user@name!',
      }
      const parsed = eclRegistrationSchema.safeParse(badUsername)
      expect(parsed.success).toBe(false)
    })
  })

  describe('2. RegistrationContactTokenService', () => {
    it('generates and successfully verifies a valid contact token for email and mobile', () => {
      const email = 'officer@easterncoal.gov.in'
      const emailToken = RegistrationContactTokenService.generateToken(email, 'email')
      expect(emailToken).toBeDefined()
      expect(typeof emailToken).toBe('string')

      const isEmailValid = RegistrationContactTokenService.verifyToken(emailToken, email, 'email')
      expect(isEmailValid).toBe(true)

      const mobile = '9876543210'
      const mobileToken = RegistrationContactTokenService.generateToken(mobile, 'mobile')
      const isMobileValid = RegistrationContactTokenService.verifyToken(mobileToken, mobile, 'mobile')
      expect(isMobileValid).toBe(true)
    })

    it('rejects expired tokens older than 30 minutes', () => {
      const contact = 'officer@easterncoal.gov.in'
      const thirtyOneMinutesAgo = Date.now() - 31 * 60 * 1000
      const expiredToken = RegistrationContactTokenService.generateToken(
        contact,
        'email',
        thirtyOneMinutesAgo
      )

      const isValid = RegistrationContactTokenService.verifyToken(expiredToken, contact, 'email')
      expect(isValid).toBe(false)
    })

    it('rejects tokens when verified against a mismatched contact', () => {
      const token = RegistrationContactTokenService.generateToken('user1@ecl.gov.in', 'email')
      const isValid = RegistrationContactTokenService.verifyToken(token, 'user2@ecl.gov.in', 'email')
      expect(isValid).toBe(false)
    })

    it('rejects tokens when verified against a mismatched type', () => {
      const token = RegistrationContactTokenService.generateToken('9876543210', 'mobile')
      const isValid = RegistrationContactTokenService.verifyToken(token, '9876543210', 'email')
      expect(isValid).toBe(false)
    })

    it('rejects tampered or malformed tokens', () => {
      expect(RegistrationContactTokenService.verifyToken('invalid.token', 'test@ecl.gov.in', 'email')).toBe(false)
      expect(RegistrationContactTokenService.verifyToken('', 'test@ecl.gov.in', 'email')).toBe(false)
    })
  })

  describe('3. Login Rejection for Unverified / Inactive Users', () => {
    it('rejects login when verifiedAt is null (pending admin review)', async () => {
      const passwordHash = await bcrypt.hash('Secret123!', 10)
      const mockUnverifiedUser = {
        id: 101,
        name: 'Pending Officer',
        email: 'pending@easterncoal.gov.in',
        passwordHash,
        otpEnabled: false,
        isActive: true,
        verifiedAt: null, // Pending verification
      }

      vi.spyOn(adminUserRepository, 'findByEmail').mockResolvedValue(mockUnverifiedUser as any)

      const req = new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          portal: 'ecl',
          email: 'pending@easterncoal.gov.in',
          password: 'Secret123!',
        }),
      })

      const res = await POST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('pending administrative review')
    })

    it('rejects login when isActive is false', async () => {
      const passwordHash = await bcrypt.hash('Secret123!', 10)
      const mockInactiveUser = {
        id: 102,
        name: 'Inactive Officer',
        email: 'inactive@easterncoal.gov.in',
        passwordHash,
        otpEnabled: false,
        isActive: false, // Inactive
        verifiedAt: new Date('2026-01-01'),
      }

      vi.spyOn(adminUserRepository, 'findByEmail').mockResolvedValue(mockInactiveUser as any)

      const req = new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          portal: 'ecl',
          email: 'inactive@easterncoal.gov.in',
          password: 'Secret123!',
        }),
      })

      const res = await POST(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('pending administrative review')
    })

    it('accepts login with username instead of email for active and verified user', async () => {
      const passwordHash = await bcrypt.hash('Secret123!', 10)
      const mockActiveUser = {
        id: 103,
        name: 'Active Officer',
        email: 'active@easterncoal.gov.in',
        username: 'active_officer',
        passwordHash,
        otpEnabled: false,
        isActive: true,
        verifiedAt: new Date('2026-01-01'),
      }

      vi.spyOn(adminUserRepository, 'findByEmail').mockResolvedValue(mockActiveUser as any)
      vi.spyOn(adminUserRepository, 'updatePasswordHash').mockResolvedValue()
      vi.spyOn(db.sys_config, 'findUnique').mockResolvedValue({
        id: 'cfg-1',
        key: 'global_otp_enabled',
        value: 'false',
      } as any)
      vi.spyOn(db.auth_session, 'create').mockResolvedValue({
        auth_session_id: 'sess-active-1',
        token: 'mock-token',
        user_id: 103,
        expires_at: new Date(Date.now() + 86400000),
      } as any)
      vi.spyOn(db.user, 'findUnique').mockResolvedValue({
        user_id: 103,
        name: 'Active Officer',
        tenant_id: 'default',
        email: 'active@easterncoal.gov.in',
        mobile: '9876543210',
        designation: 'Land Officer',
      } as any)
      vi.spyOn(db.model_has_role, 'findMany').mockResolvedValue([])
      vi.spyOn(db.role_has_permission, 'findMany').mockResolvedValue([])
      vi.spyOn(db.model_has_permission, 'findMany').mockResolvedValue([])
      vi.spyOn(db.user_org_scope, 'findMany').mockResolvedValue([])

      const req = new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          portal: 'ecl',
          email: 'active_officer', // Using username instead of email
          password: 'Secret123!',
        }),
      })

      const res = await POST(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.user.name).toBe('Active Officer')
    })
  })
})
