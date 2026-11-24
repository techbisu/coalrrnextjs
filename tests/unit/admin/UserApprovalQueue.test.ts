// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock dependencies before importing actions
vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorize: vi.fn().mockResolvedValue(true),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue({
    id: '99',
    user_id: 99,
    name: 'Super Admin Officer',
    email: 'admin@easterncoal.gov.in',
    roles: ['Super Administrator'],
    permissions: ['*'],
  }),
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/authorization/cache/PermissionCache', () => ({
  PermissionCache: {
    invalidate: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    role: {
      findMany: vi.fn(),
    },
    model_has_role: {
      findMany: vi.fn(),
      upsert: vi.fn(),
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(async (callback) => {
      return callback({
        user: {
          update: vi.fn().mockResolvedValue({ user_id: 101, is_active: true }),
        },
        model_has_role: {
          upsert: vi.fn().mockResolvedValue({ role_id: 'role-1', model_id: '101' }),
        },
      })
    }),
  },
}))

import {
  approveUserRegistrationAction,
  rejectUserRegistrationAction,
} from '@/modules/admin/users/presentation/actions'
import { db } from '@/lib/db'
import { Audit } from '@/core/audit/services/AuditService'
import { PermissionCache } from '@/core/authorization/cache/PermissionCache'
import { authorize } from '@/core/authorization/middleware/authorize'
import { PrismaAdminUserRepository } from '@/modules/admin/users/infrastructure/persistence/PrismaAdminUserRepository'
import { GetAdminUsersUseCase } from '@/modules/admin/users/application/use-cases/GetAdminUsersUseCase'
import { AdminUser } from '@/modules/admin/users/domain/entities/AdminUser'
import { inferScopeFromDesignation } from '@/core/config/user-scope.config'

describe('Admin User Approval Queue Suite (Phase 4)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. approveUserRegistrationAction', () => {
    it('successfully approves unverified user and assigns selected roles', async () => {
      // Mock existing unverified user
      vi.mocked(db.user.findUnique).mockResolvedValueOnce({
        user_id: 101,
        name: 'Amitabh Sen',
        email: 'amitabh.sen@easterncoal.gov.in',
        mobile: '9830012345',
        employee_id: 'ECL990011',
        username: 'amitabh_sen',
        designation: 'Surveyor',
        is_active: false,
        verified_at: null,
      } as any)

      // Mock matching roles
      vi.mocked(db.role.findMany).mockResolvedValueOnce([
        {
          role_id: 'role-surveyor-uuid',
          name: 'Surveyor',
          display_name: 'Colliery Surveyor',
          guard_name: 'web',
          is_system: false,
          entry_ts: new Date(),
          updt_ts: new Date(),
          entry_by: 'system',
          updt_by: 'system',
        },
        {
          role_id: 'role-unit-officer-uuid',
          name: 'Unit Officer',
          display_name: 'Unit Officer',
          guard_name: 'web',
          is_system: false,
          entry_ts: new Date(),
          updt_ts: new Date(),
          entry_by: 'system',
          updt_by: 'system',
        },
      ] as any)

      const res = await approveUserRegistrationAction('101', ['Surveyor', 'Unit Officer'])

      expect(res.success).toBe(true)
      expect(res.error).toBeUndefined()
      expect(authorize).toHaveBeenCalledWith('admin.users.update')
      expect(db.$transaction).toHaveBeenCalled()
      expect(PermissionCache.invalidate).toHaveBeenCalledWith('101')
      expect(Audit.logCustomAction).toHaveBeenCalledWith(
        expect.objectContaining({
          activity: 'Approve ECL Employee Registration',
          userId: '99',
          metadata: expect.objectContaining({
            target_user_id: 101,
            employee_id: 'ECL990011',
            username: 'amitabh_sen',
            assigned_roles: ['Surveyor', 'Unit Officer'],
          }),
        })
      )
    })

    it('returns error when user is not found', async () => {
      vi.mocked(db.user.findUnique).mockResolvedValueOnce(null)

      const res = await approveUserRegistrationAction('999', ['Surveyor'])
      expect(res.success).toBeUndefined()
      expect(res.error).toBe('User not found')
    })

    it('returns error when user ID is invalid', async () => {
      const res = await approveUserRegistrationAction('not-a-number', ['Surveyor'])
      expect(res.success).toBeUndefined()
      expect(res.error).toBe('Invalid user ID')
    })
  })

  describe('2. rejectUserRegistrationAction', () => {
    it('successfully rejects user registration and logs reason in audit trail', async () => {
      vi.mocked(db.user.findUnique).mockResolvedValueOnce({
        user_id: 202,
        name: 'Suspect Candidate',
        email: 'suspect@fake-mail.com',
        employee_id: 'ECL000000',
        username: 'fake_candidate',
        is_active: false,
        verified_at: null,
      } as any)

      vi.mocked(db.user.update).mockResolvedValueOnce({
        user_id: 202,
        is_active: false,
      } as any)

      const rejectionReason = 'Candidate EIS number not found in ECL personnel records.'
      const res = await rejectUserRegistrationAction('202', rejectionReason)

      expect(res.success).toBe(true)
      expect(res.error).toBeUndefined()
      expect(db.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { user_id: 202 },
          data: expect.objectContaining({ is_active: false }),
        })
      )
      expect(Audit.logCustomAction).toHaveBeenCalledWith(
        expect.objectContaining({
          activity: 'Reject ECL Employee Registration',
          userId: '99',
          metadata: expect.objectContaining({
            target_user_id: 202,
            employee_id: 'ECL000000',
            username: 'fake_candidate',
            rejection_reason: rejectionReason,
          }),
        })
      )
    })

    it('returns error when rejected user is not found', async () => {
      vi.mocked(db.user.findUnique).mockResolvedValueOnce(null)

      const res = await rejectUserRegistrationAction('404', 'Candidate does not exist')
      expect(res.success).toBeUndefined()
      expect(res.error).toBe('User not found')
    })
  })

  describe('3. AdminUser Entity & PrismaAdminUserRepository Population', () => {
    it('reconstitutes AdminUser entity with employeeId and username', () => {
      const entity = AdminUser.reconstitute({
        id: 301,
        tenantId: null,
        tenantName: null,
        name: 'Pradip Roy',
        email: 'pradip.roy@easterncoal.gov.in',
        mobile: '9831122334',
        designation: 'Colliery Manager',
        passwordHash: null,
        aadhaarHash: null,
        verifiedAt: null,
        isActive: false,
        entryTs: new Date(),
        updtTs: new Date(),
        employeeId: 'ECL554433',
        username: 'pradip_roy',
        scope: {
          scopeLevel: 'UNIT',
          areaCd: '4101',
          mineCd: '4105',
        },
      })

      expect(entity.employeeId).toBe('ECL554433')
      expect(entity.username).toBe('pradip_roy')
      expect(entity.verifiedAt).toBeNull()
      expect(entity.scope?.scopeLevel).toBe('UNIT')
      expect(entity.toPersistence().employee_id).toBe('ECL554433')
      expect(entity.toPersistence().username).toBe('pradip_roy')
    })

    it('maps employee_id and username in PrismaAdminUserRepository findPaginated', async () => {
      const mockRawUsers = [
        {
          user_id: 401,
          name: 'Bidhan Chandra',
          email: 'bidhan.chandra@easterncoal.gov.in',
          mobile: '9832001122',
          employee_id: 'ECL778899',
          username: 'bidhan_c',
          designation: 'Area Land Officer',
          is_active: false,
          verified_at: null,
          entry_ts: new Date(),
          updt_ts: new Date(),
          user_org_scopes: [{ scope_level: 'AREA', area_cd: '4101', mine_cd: null }],
        },
      ]

      vi.mocked(db.user.findMany).mockResolvedValueOnce(mockRawUsers as any)
      vi.mocked(db.user.count)
        .mockResolvedValueOnce(1) // total
        .mockResolvedValueOnce(1) // unverifiedCount
      vi.mocked(db.model_has_role.findMany).mockResolvedValueOnce([])

      const repo = new PrismaAdminUserRepository()
      const result = await repo.findPaginated({
        page: 1,
        limit: 10,
        status: 'unverified',
        search: 'ECL778899',
      })

      expect(result.data).toHaveLength(1)
      expect(result.data[0].employeeId).toBe('ECL778899')
      expect(result.data[0].username).toBe('bidhan_c')
      expect(result.total).toBe(1)
      expect(result.unverifiedCount).toBe(1)

      // Verify Prisma query filtered by unverified and included employee_id / username in search OR
      expect(db.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            verified_at: null,
            OR: expect.arrayContaining([
              { employee_id: { contains: 'ECL778899', mode: 'insensitive' } },
              { username: { contains: 'ECL778899', mode: 'insensitive' } },
            ]),
          }),
        })
      )
    })
  })

  describe('4. GetAdminUsersUseCase DTO projection', () => {
    it('populates employee_id and username in presentation DTOs', async () => {
      const mockRepo: any = {
        findPaginated: vi.fn().mockResolvedValue({
          data: [
            AdminUser.reconstitute({
              id: 501,
              tenantId: null,
              tenantName: null,
              name: 'Sushil Das',
              email: 'sushil.das@easterncoal.gov.in',
              mobile: '9833445566',
              designation: 'Land Officer (L&RE)',
              passwordHash: null,
              aadhaarHash: null,
              verifiedAt: null,
              isActive: false,
              entryTs: new Date(),
              updtTs: new Date(),
              employeeId: 'ECL112233',
              username: 'sushil_lre',
              scope: { scopeLevel: 'HQ' },
            }),
          ],
          total: 1,
          unverifiedCount: 1,
        }),
      }

      const useCase = new GetAdminUsersUseCase(mockRepo)
      const res = await useCase.execute({ status: 'unverified' })

      expect(res.isSuccess).toBe(true)
      if (res.isSuccess) {
        expect(res.value.data[0].employee_id).toBe('ECL112233')
        expect(res.value.data[0].username).toBe('sushil_lre')
        expect(res.value.data[0].verified_at).toBeNull()
        expect(res.value.data[0].scope?.scopeLevel).toBe('HQ')
        expect(res.value.unverifiedCount).toBe(1)
      }
    })
  })

  describe('5. Scope & Designation Inference Compliance (ADR DEC-56)', () => {
    it('infers scope level correctly for unverified applicant designations', () => {
      expect(inferScopeFromDesignation('Surveyor')).toBe('UNIT')
      expect(inferScopeFromDesignation('Colliery Manager')).toBe('UNIT')
      expect(inferScopeFromDesignation('Area Land Officer')).toBe('AREA')
      expect(inferScopeFromDesignation('Area General Manager')).toBe('AREA')
      expect(inferScopeFromDesignation('Land Officer (L&RE)')).toBe('HQ')
      expect(inferScopeFromDesignation('General Manager (L&RE)')).toBe('HQ')
    })
  })
})
