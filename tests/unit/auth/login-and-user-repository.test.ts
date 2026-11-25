// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PrismaAdminUserRepository } from '@/modules/admin/users/infrastructure/persistence/PrismaAdminUserRepository'
import { adminUserRepository } from '@/infrastructure/di/Container'
import { db } from '@/lib/db'
import { POST } from '@/app/api/auth/login/route'
import { POST as citizenLoginPOST } from '@/app/api/citizen/auth/login/route'
import * as citizenAuthLib from '@/lib/citizen-auth'
import * as otpLib from '@/lib/otp'
import { NextRequest } from 'next/server'
import bcrypt from 'bcrypt'

describe('PrismaAdminUserRepository & POST /api/auth/login', () => {
  let repo: PrismaAdminUserRepository

  beforeEach(() => {
    vi.clearAllMocks()
    repo = new PrismaAdminUserRepository()
  })

  it('findByEmail executes with user_org_scopes include and maps scope fields correctly', async () => {
    const mockUserRecord = {
      user_id: 42,
      tenant_id: 'coalrr-ecl',
      tenant: { tenantName: 'ECL Central' },
      name: 'Bisu Sharma',
      email: 'bisu@ecl.gov.in',
      mobile: '9876543210',
      designation: 'Area General Manager',
      password_hash: 'hashed-password-123',
      aadhaar_hash: 'hash-aadhaar',
      verified_at: new Date('2026-01-01'),
      is_active: true,
      auth_session: [],
      entry_by: 'system',
      updt_by: 'system',
      entry_ts: new Date('2026-01-01'),
      updt_ts: new Date('2026-01-01'),
      otp_enabled: false,
      user_org_scopes: [
        {
          id: 'scope-1',
          scope_level: 'AREA',
          area_cd: '4101',
          mine_cd: null,
          effective_to: null,
        },
      ],
    }

    vi.spyOn(db.user, 'findFirst').mockResolvedValue(mockUserRecord as any)
    vi.spyOn(db.model_has_role, 'findMany').mockResolvedValue([
      {
        model_id: '42',
        model_type: 'user',
        role: { name: 'AreaGM', display_name: 'Area General Manager' },
      } as any,
    ])

    const user = await repo.findByEmail('bisu@ecl.gov.in')

    expect(user).not.toBeNull()
    expect(user?.id).toBe(42)
    expect(user?.email).toBe('bisu@ecl.gov.in')
    expect(user?.name).toBe('Bisu Sharma')
    expect(user?.role).toBe('Area General Manager')
    expect(user?.scope).toEqual({
      scopeLevel: 'AREA',
      areaCd: '4101',
      mineCd: null,
    })

    expect(db.user.findFirst).toHaveBeenCalledWith({
      where: {
        OR: [
          { email: 'bisu@ecl.gov.in' },
          { username: 'bisu@ecl.gov.in' },
        ],
      },
      include: expect.objectContaining({
        auth_session: expect.any(Object),
        tenant: true,
        user_org_scopes: {
          where: { effective_to: null },
          take: 1,
        },
      }),
    })
  })

  it('findById executes with user_org_scopes include correctly', async () => {
    const mockUserRecord = {
      user_id: 10,
      tenant_id: 'coalrr-ecl',
      tenant: { tenantName: 'ECL Central' },
      name: 'Colliery Manager',
      email: 'manager@ecl.gov.in',
      mobile: '9876543211',
      designation: 'Colliery Manager',
      password_hash: 'hash',
      verified_at: new Date('2026-01-01'),
      is_active: true,
      auth_session: [],
      entry_by: 'system',
      updt_by: 'system',
      entry_ts: new Date('2026-01-01'),
      updt_ts: new Date('2026-01-01'),
      otp_enabled: false,
      user_org_scopes: [
        {
          id: 'scope-2',
          scope_level: 'UNIT',
          area_cd: '4101',
          mine_cd: '4103',
          effective_to: null,
        },
      ],
    }

    vi.spyOn(db.user, 'findUnique').mockResolvedValue(mockUserRecord as any)
    vi.spyOn(db.model_has_role, 'findMany').mockResolvedValue([])

    const user = await repo.findById(10)

    expect(user).not.toBeNull()
    expect(user?.id).toBe(10)
    expect(user?.scope).toEqual({
      scopeLevel: 'UNIT',
      areaCd: '4101',
      mineCd: '4103',
    })
  })

  it('POST /api/auth/login validates ECL portal login without Prisma include errors', async () => {
    const passwordHash = await bcrypt.hash('Secret123!', 10)
    const mockUser = {
      id: 42,
      name: 'Bisu Sharma',
      email: 'bisu@ecl.gov.in',
      passwordHash,
      otpEnabled: false,
      isActive: true,
      verifiedAt: new Date('2026-01-01'),
    }

    vi.spyOn(adminUserRepository, 'findByEmail').mockResolvedValue(mockUser as any)
    vi.spyOn(adminUserRepository, 'updatePasswordHash').mockResolvedValue()
    vi.spyOn(db.sys_config, 'findUnique').mockResolvedValue({
      id: 'cfg-1',
      category: 'AUTHENTICATION',
      key: 'global_otp_enabled',
      value: 'false',
      type: 'boolean',
    } as any)
    vi.spyOn(db.auth_session, 'create').mockResolvedValue({
      auth_session_id: 'sess-1',
      token: 'mock-token',
      user_id: 42,
      expires_at: new Date(Date.now() + 86400000),
    } as any)
    vi.spyOn(db.user, 'findUnique').mockResolvedValue({
      user_id: 42,
      name: 'Bisu Sharma',
      tenant_id: 'coalrr-ecl',
      email: 'bisu@ecl.gov.in',
      mobile: '9876543210',
      designation: 'Area General Manager',
    } as any)
    vi.spyOn(db.model_has_role, 'findMany').mockResolvedValue([])
    vi.spyOn(db.role_has_permission, 'findMany').mockResolvedValue([])
    vi.spyOn(db.model_has_permission, 'findMany').mockResolvedValue([])
    vi.spyOn(db.user_org_scope, 'findMany').mockResolvedValue([])

    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        portal: 'ecl',
        email: 'bisu@ecl.gov.in',
        password: 'Secret123!',
      }),
    })

    const res = await POST(req)
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.user.name).toBe('Bisu Sharma')
    expect(body.user.email).toBe('bisu@ecl.gov.in')
  })

  it('POST /api/auth/login bypasses OTP for ECL login when global OTP is disabled even if user.otpEnabled is true', async () => {
    const passwordHash = await bcrypt.hash('Secret123!', 10)
    const mockUserWithOtp = {
      id: 42,
      name: 'Bisu Sharma',
      email: 'bisu@ecl.gov.in',
      passwordHash,
      otpEnabled: true, // User has OTP enabled, but global OTP is disabled
      isActive: true,
      verifiedAt: new Date('2026-01-01'),
    }

    vi.spyOn(adminUserRepository, 'findByEmail').mockResolvedValue(mockUserWithOtp as any)
    vi.spyOn(adminUserRepository, 'updatePasswordHash').mockResolvedValue()
    vi.spyOn(db.sys_config, 'findUnique').mockResolvedValue({
      id: 'cfg-1',
      category: 'AUTHENTICATION',
      key: 'global_otp_enabled',
      value: 'false',
      type: 'boolean',
    } as any)
    vi.spyOn(db.auth_session, 'create').mockResolvedValue({
      auth_session_id: 'sess-1',
      token: 'mock-token',
      user_id: 42,
      expires_at: new Date(Date.now() + 86400000),
    } as any)
    vi.spyOn(db.user, 'findUnique').mockResolvedValue({
      user_id: 42,
      name: 'Bisu Sharma',
      tenant_id: 'coalrr-ecl',
      email: 'bisu@ecl.gov.in',
      mobile: '9876543210',
      designation: 'Area General Manager',
    } as any)
    vi.spyOn(db.model_has_role, 'findMany').mockResolvedValue([])
    vi.spyOn(db.role_has_permission, 'findMany').mockResolvedValue([])
    vi.spyOn(db.model_has_permission, 'findMany').mockResolvedValue([])
    vi.spyOn(db.user_org_scope, 'findMany').mockResolvedValue([])

    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        portal: 'ecl',
        email: 'bisu@ecl.gov.in',
        password: 'Secret123!',
      }),
    })

    const res = await POST(req)
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.requireOtp).toBe(false)
    expect(body.user.name).toBe('Bisu Sharma')
  })

  it('POST /api/auth/login generates OTP for ECL login when global OTP is enabled and user.otpEnabled is true', async () => {
    const passwordHash = await bcrypt.hash('Secret123!', 10)
    const mockUserWithOtp = {
      id: 42,
      name: 'Bisu Sharma',
      email: 'bisu@ecl.gov.in',
      passwordHash,
      otpEnabled: true,
      isActive: true,
      verifiedAt: new Date('2026-01-01'),
    }

    vi.spyOn(adminUserRepository, 'findByEmail').mockResolvedValue(mockUserWithOtp as any)
    vi.spyOn(adminUserRepository, 'updatePasswordHash').mockResolvedValue()
    vi.spyOn(db.sys_config, 'findUnique').mockResolvedValue({
      id: 'cfg-1',
      category: 'AUTHENTICATION',
      key: 'global_otp_enabled',
      value: 'true',
      type: 'boolean',
    } as any)
    vi.spyOn(otpLib, 'generateAndSendOTP').mockResolvedValue({
      sessionId: 'sess-ecl-otp-123',
      devOtp: '654321',
    })

    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        portal: 'ecl',
        email: 'bisu@ecl.gov.in',
        password: 'Secret123!',
      }),
    })

    const res = await POST(req)
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.requireOtp).toBe(true)
    expect(body.sessionId).toBe('sess-ecl-otp-123')
  })

  it('POST /api/citizen/auth/login bypasses OTP and logs in directly when global OTP is disabled', async () => {
    vi.spyOn(citizenAuthLib, 'findCitizenByMobile').mockResolvedValue({
      id: 'cit-account-42',
      full_name: 'Rajesh Kumar',
      pan_hash: 'pan-hash-123',
      pan_last4: '1234',
      status: 'ACTIVE',
      kyc_status: 'VERIFIED',
    } as any)

    vi.spyOn(db.sys_config, 'findUnique').mockResolvedValue({
      id: 'cfg-1',
      category: 'AUTHENTICATION',
      key: 'global_otp_enabled',
      value: 'false',
      type: 'boolean',
    } as any)

    vi.spyOn(citizenAuthLib, 'createCitizenSessionToken').mockResolvedValue({
      token: 'cit-tok-abc',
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
    expect(body.citizen.name).toBe('Rajesh Kumar')
    expect(res.cookies.get('coalrr_citizen_session')?.value).toBe('cit-tok-abc')
  })

  it('POST /api/citizen/auth/login sends OTP when global OTP is enabled', async () => {
    vi.spyOn(citizenAuthLib, 'findCitizenByMobile').mockResolvedValue({
      id: 'cit-account-42',
      full_name: 'Rajesh Kumar',
      status: 'ACTIVE',
    } as any)

    vi.spyOn(db.sys_config, 'findUnique').mockResolvedValue({
      id: 'cfg-1',
      category: 'AUTHENTICATION',
      key: 'global_otp_enabled',
      value: 'true',
      type: 'boolean',
    } as any)

    vi.spyOn(otpLib, 'generateAndSendOTP').mockResolvedValue({
      sessionId: 'sess-cit-otp-789',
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
    expect(body.success).toBe(true)
    expect(body.sessionId).toBe('sess-cit-otp-789')
  })
})
