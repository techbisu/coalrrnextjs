import { IAdminUserRepository } from '../../domain/repositories/IAdminUserRepository'
import { AdminUser, AdminUserProps } from '../../domain/entities/AdminUser'
import { db } from '@/lib/db'
import bcrypt from 'bcrypt'

export class PrismaAdminUserRepository implements IAdminUserRepository {
  private mapToDomain(record: any): AdminUser {
    let roleStr: string | undefined
    if (record.userRoles && Array.isArray(record.userRoles) && record.userRoles.length > 0) {
      roleStr = record.userRoles.map((ur: any) => ur.role?.display_name || ur.role?.name).join(', ')
    }

    return AdminUser.reconstitute({
      id: record.user_id,
      tenantId: record.tenant_id,
      tenantName: record.tenant?.tenantName || null,
      name: record.name,
      email: record.email,
      mobile: record.mobile,
      designation: record.designation,
      passwordHash: record.password_hash,
      aadhaarHash: record.aadhaar_hash,
      verifiedAt: record.verified_at,
      isActive: record.is_active,
      isOnline: record.auth_session ? record.auth_session.length > 0 : false,
      entryBy: record.entry_by,
      updtBy: record.updt_by,
      entryTs: record.entry_ts,
      updtTs: record.updt_ts,
      role: roleStr,
      otpEnabled: record.otp_enabled ?? false,
      employeeId: record.employee_id || null,
      username: record.username || null,
      scope: record.user_org_scopes?.[0] ? {
        scopeLevel: record.user_org_scopes[0].scope_level,
        areaCd: record.user_org_scopes[0].area_cd,
        mineCd: record.user_org_scopes[0].mine_cd,
      } : undefined
    })
  }

  async findAll(): Promise<AdminUser[]> {
    const users = await db.user.findMany({ 
      orderBy: { entry_ts: 'desc' },
      include: {
        auth_session: {
          where: { expires_at: { gt: new Date() } },
          select: { auth_session_id: true }
        },
        tenant: true,
        user_org_scopes: {
          where: { effective_to: null },
          take: 1
        }
      }
    })

    const roles = await db.model_has_role.findMany({
      where: { model_id: { in: users.map(u => u.user_id.toString()) }, model_type: 'user' },
      include: { role: true }
    })

    return users.map(u => {
      const userRoles = roles.filter(r => r.model_id === u.user_id.toString())
      return this.mapToDomain({ ...u, userRoles })
    })
  }

  async findPaginated(params: { page: number, limit: number, search?: string, status?: 'verified' | 'unverified' }): Promise<{ data: AdminUser[], total: number, unverifiedCount: number }> {
    const { page, limit, search, status } = params;
    const skip = (page - 1) * limit;

    const where: any = {};
    
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { mobile: { contains: search, mode: 'insensitive' } },
        { employee_id: { contains: search, mode: 'insensitive' } },
        { username: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (status === 'verified') {
      where.verified_at = { not: null };
    } else if (status === 'unverified') {
      where.verified_at = null;
    }

    const [users, total, unverifiedCount] = await Promise.all([
      db.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { entry_ts: 'desc' },
        include: {
          auth_session: {
            where: { expires_at: { gt: new Date() } },
            select: { auth_session_id: true }
          },
          tenant: true,
          user_org_scopes: {
            where: { effective_to: null },
            take: 1
          }
        }
      }),
      db.user.count({ where }),
      db.user.count({ where: { verified_at: null } })
    ]);

    const roles = await db.model_has_role.findMany({
      where: { model_id: { in: users.map(u => u.user_id.toString()) }, model_type: 'user' },
      include: { role: true }
    })

    return {
      data: users.map(u => {
        const userRoles = roles.filter(r => r.model_id === u.user_id.toString())
        return this.mapToDomain({ ...u, userRoles })
      }),
      total,
      unverifiedCount
    };
  }
  
  async findById(id: string | number): Promise<AdminUser | null> {
    const numericId = typeof id === 'string' ? parseInt(id, 10) : id;
    if (isNaN(numericId)) return null;
    const userRecord = await db.user.findUnique({ 
      where: { user_id: numericId },
      include: {
        auth_session: {
          where: { expires_at: { gt: new Date() } },
          select: { auth_session_id: true }
        },
        tenant: true,
        user_org_scopes: {
          where: { effective_to: null },
          take: 1
        }
      }
    })

    if (!userRecord) return null

    const roles = await db.model_has_role.findMany({
      where: { model_id: userRecord.user_id.toString(), model_type: 'user' },
      include: { role: true }
    })

    return this.mapToDomain({ ...userRecord, userRoles: roles })
  }

  async findByEmail(identifier: string): Promise<AdminUser | null> {
    const userRecord = await db.user.findFirst({ 
      where: {
        OR: [
          { email: identifier },
          { username: identifier }
        ]
      },
      include: {
        auth_session: {
          where: { expires_at: { gt: new Date() } },
          select: { auth_session_id: true }
        },
        tenant: true,
        user_org_scopes: {
          where: { effective_to: null },
          take: 1
        }
      }
    })

    if (!userRecord) return null

    const roles = await db.model_has_role.findMany({
      where: { model_id: userRecord.user_id.toString(), model_type: 'user' },
      include: { role: true }
    })

    return this.mapToDomain({ ...userRecord, userRoles: roles })
  }

  async updatePasswordHash(userId: number, passwordHash: string): Promise<void> {
    await db.user.update({
      where: { user_id: userId },
      data: { password_hash: passwordHash, updt_ts: new Date() }
    })
  }
  
  async create(user: AdminUser): Promise<AdminUser> {
    const persistenceData = user.toPersistence()
    const dbUser = await db.user.create({ data: persistenceData as any })
    return this.mapToDomain(dbUser)
  }
  
  async update(user: AdminUser): Promise<AdminUser> {
    const persistenceData = user.toPersistence()
    const dbUser = await db.user.update({ 
      where: { user_id: persistenceData.user_id }, 
      data: persistenceData as any 
    })
    return this.mapToDomain(dbUser)
  }
  
  async delete(id: string | number): Promise<void> {
    const numericId = typeof id === 'string' ? parseInt(id, 10) : id;
    if (isNaN(numericId)) throw new Error('Invalid user ID');
    await db.user.delete({ where: { user_id: numericId } })
  }

  async getUserDetails(idOrIdentifier: string): Promise<any | null> {
    let user: any = null
    const numId = Number(idOrIdentifier)

    if (!isNaN(numId)) {
      user = await db.user.findUnique({
        where: { user_id: numId },
        select: {
          user_id: true,
          name: true,
          email: true,
          mobile: true,
          designation: true,
          tenant_id: true,
          user_org_scopes: {
            include: {
              area: { select: { area_en: true } },
              mine: { select: { mine_en: true } },
            },
          },
        },
      })
    } else {
      user = await db.user.findFirst({
        where: {
          OR: [
            { email: idOrIdentifier },
            { name: idOrIdentifier },
          ],
        },
        select: {
          user_id: true,
          name: true,
          email: true,
          mobile: true,
          designation: true,
          tenant_id: true,
          user_org_scopes: {
            include: {
              area: { select: { area_en: true } },
              mine: { select: { mine_en: true } },
            },
          },
        },
      })
    }

    if (!user) return null

    const userId = user.user_id ?? user.id

    const scopeRecords = await db.user_org_scope.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      include: {
        area: { select: { area_en: true, area_cd: true } },
        mine: { select: { mine_en: true, mine_cd: true } },
      },
    }).catch(() => [])

    const activeScope = scopeRecords.find((s: any) => !s.effective_to) || scopeRecords[0]

    let areaName: string | undefined = undefined
    let collieryName: string | undefined = undefined

    if (activeScope) {
      if (activeScope.area?.area_en) {
        areaName = activeScope.area.area_en
      } else if (activeScope.area_cd) {
        const areaDbRow = await db.area.findFirst({
          where: { OR: [{ area_cd: activeScope.area_cd }, { area_en: { equals: activeScope.area_cd, mode: 'insensitive' } }] },
          select: { area_en: true },
        }).catch(() => null)
        areaName = areaDbRow?.area_en || activeScope.area_cd
      }

      if (activeScope.scope_level === 'UNIT') {
        if (activeScope.mine?.mine_en) {
          collieryName = activeScope.mine.mine_en
        } else if (activeScope.mine_cd) {
          const mineDbRow = await db.mine.findFirst({
            where: { OR: [{ mine_cd: activeScope.mine_cd }, { mine_en: { equals: activeScope.mine_cd, mode: 'insensitive' } }] },
            select: { mine_en: true },
          }).catch(() => null)
          collieryName = mineDbRow?.mine_en || activeScope.mine_cd
        }

        if (collieryName && collieryName === areaName) {
          collieryName = undefined
        }
      } else if (activeScope.scope_level === 'HQ') {
        areaName = 'HQ / Corporate'
        collieryName = undefined
      } else if (activeScope.scope_level === 'AREA') {
        collieryName = undefined
      }
    }

    const userRoleRows = await db.model_has_role.findMany({
      where: { model_id: userId.toString(), model_type: 'user' },
      include: { role: { select: { name: true, display_name: true } } },
    }).catch(() => [])

    const roleName = userRoleRows[0]?.role?.display_name || userRoleRows[0]?.role?.name || undefined

    return {
      id: userId,
      name: user.name,
      email: user.email || undefined,
      mobile: user.mobile || undefined,
      designation: user.designation || undefined,
      role_name: roleName,
      tenant_id: user.tenant_id || undefined,
      scope_level: activeScope?.scope_level || undefined,
      area_name: areaName,
      colliery_name: collieryName,
    }
  }

  async getUserProfile(userId: number): Promise<{ user: any; scope: any; roles: any[] } | null> {
    const fullUser = await db.user.findUnique({
      where: { user_id: userId },
      select: {
        user_id: true,
        name: true,
        email: true,
        mobile: true,
        designation: true,
        tenant_id: true,
        entry_ts: true,
      }
    })
    if (!fullUser) return null

    const activeScope = await db.user_org_scope.findFirst({
      where: { user_id: userId, effective_to: null },
      include: {
        area: { select: { area_cd: true, area_en: true } },
        mine: { select: { mine_cd: true, mine_en: true } },
      },
      orderBy: { effective_from: 'desc' }
    })

    const assignedRoles = await db.model_has_role.findMany({
      where: { model_id: userId.toString(), model_type: 'user' },
      include: { role: { select: { role_id: true, name: true, display_name: true } } }
    })

    return {
      user: fullUser,
      scope: activeScope,
      roles: assignedRoles.map(r => r.role),
    }
  }

  async updateProfile(userId: number, data: { name: string; designation?: string | null; mobile?: string | null; email?: string | null }): Promise<any> {
    return db.user.update({
      where: { user_id: userId },
      data: {
        name: data.name,
        designation: data.designation || null,
        mobile: data.mobile || null,
        email: data.email || null,
        updt_ts: new Date(),
      },
      select: { user_id: true, name: true, email: true, mobile: true, designation: true }
    })
  }

  async changePassword(userId: number, currentPassword: string, newPassword: string): Promise<{ success: boolean; error?: string }> {
    const dbUser = await db.user.findUnique({
      where: { user_id: userId },
      select: { password_hash: true }
    })
    if (!dbUser || !dbUser.password_hash) {
      return { success: false, error: 'User not found or password not set' }
    }

    const isValid = await bcrypt.compare(currentPassword, dbUser.password_hash)
    if (!isValid) {
      return { success: false, error: 'Current password is incorrect' }
    }

    const newPasswordHash = await bcrypt.hash(newPassword, 12)
    await db.user.update({
      where: { user_id: userId },
      data: { password_hash: newPasswordHash, updt_ts: new Date() }
    })

    return { success: true }
  }
}
