import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/auth/verify-otp/route'
import * as otpLib from '@/lib/otp'
import { adminUserRepository, userOrgScopeRepositoryExport } from '@/infrastructure/di/Container'
import { db } from '@/lib/db'

describe('POST /api/auth/verify-otp with real createSession', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('runs real createSession during employee OTP verification', async () => {
    vi.spyOn(otpLib, 'verifyOTP').mockResolvedValue({
      success: true,
      session: {
        id: 'session-123',
        user_id: 1,
        contact_value: 'user@example.com',
        is_used: true,
      },
    })

    vi.spyOn(adminUserRepository, 'findById').mockResolvedValue({
      id: 1,
      name: 'Test Officer',
      tenantId: 'default',
      email: 'officer@example.com',
      designation: 'Nodal Officer',
    } as any)

    vi.spyOn(db.auth_session, 'create').mockResolvedValue({} as any)
    vi.spyOn(db.user, 'findUnique').mockResolvedValue({
      user_id: 1,
      name: 'Test Officer',
      tenant_id: 'default',
      email: 'officer@example.com',
      mobile: '9876543210',
      designation: 'Nodal Officer',
    } as any)

    vi.spyOn(db.model_has_role, 'findMany').mockResolvedValue([])
    vi.spyOn(db.role_has_permission, 'findMany').mockResolvedValue([])
    vi.spyOn(db.model_has_permission, 'findMany').mockResolvedValue([])
    vi.spyOn(db.user_org_scope, 'findMany').mockResolvedValue([])

    const req = new NextRequest('http://localhost:3000/api/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 'session-123', otp: '123456' }),
    })

    const res = await POST(req)
    const json = await res.json()
    console.log('Response status:', res.status, 'Body:', json)
    expect(res.status).toBe(200)
    expect(json.user.name).toBe('Test Officer')
  })

  it('falls back safely when getActiveScopesByUserId is not defined on repository', async () => {
    vi.spyOn(otpLib, 'verifyOTP').mockResolvedValue({
      success: true,
      session: {
        id: 'session-456',
        user_id: 1,
        contact_value: 'user@example.com',
        is_used: true,
      },
    })

    vi.spyOn(adminUserRepository, 'findById').mockResolvedValue({
      id: 1,
      name: 'Test Officer',
      tenantId: 'default',
      email: 'officer@example.com',
      designation: 'Nodal Officer',
    } as any)

    vi.spyOn(db.auth_session, 'create').mockResolvedValue({} as any)
    vi.spyOn(db.user, 'findUnique').mockResolvedValue({
      user_id: 1,
      name: 'Test Officer',
      tenant_id: 'default',
      email: 'officer@example.com',
      mobile: '9876543210',
      designation: 'Nodal Officer',
    } as any)

    vi.spyOn(db.model_has_role, 'findMany').mockResolvedValue([])
    vi.spyOn(db.role_has_permission, 'findMany').mockResolvedValue([])
    vi.spyOn(db.model_has_permission, 'findMany').mockResolvedValue([])

    // Simulate stale repository without getActiveScopesByUserId
    const originalMethod = userOrgScopeRepositoryExport.getActiveScopesByUserId
    try {
      (userOrgScopeRepositoryExport as any).getActiveScopesByUserId = undefined
      vi.spyOn(userOrgScopeRepositoryExport, 'getActiveScopeByUserId').mockResolvedValue({
        id: 'scope-1',
        user_id: 1,
        scope_level: 'HQ',
        area_cd: null,
        mine_cd: null,
        effective_from: new Date(),
        effective_to: null,
        entry_by: '1',
        entry_ts: BigInt(123),
        updt_ts: BigInt(123),
      } as any)

      const req = new NextRequest('http://localhost:3000/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ sessionId: 'session-456', otp: '123456' }),
      })

      const res = await POST(req)
      const json = await res.json()
      expect(res.status).toBe(200)
      expect(json.user.name).toBe('Test Officer')
      expect(userOrgScopeRepositoryExport.getActiveScopeByUserId).toHaveBeenCalledWith('1')
    } finally {
      (userOrgScopeRepositoryExport as any).getActiveScopesByUserId = originalMethod
    }
  })
})
