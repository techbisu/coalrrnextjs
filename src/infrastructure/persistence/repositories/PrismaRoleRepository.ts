import { db } from '@/lib/db'
import { IRole } from '@/core/authorization/types'
import { IRoleRepository } from '@/core/authorization/interfaces/IRoleRepository'
import { PermissionCache } from '@/core/authorization/cache/PermissionCache'

export class PrismaRoleRepository implements IRoleRepository {
  async findById(id: string): Promise<any | null> {
    return db.role.findUnique({ where: { role_id: id }, include: { role_has_permission: { include: { permission: true } } } })
  }

  async findByName(name: string, guard_name: string = 'web'): Promise<IRole | null> {
    return db.role.findUnique({ where: { name_guard_name: { name, guard_name } } })
  }

  async findAll(): Promise<any[]> {
    return db.role.findMany({
      orderBy: [{ is_system: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { model_has_role: true, role_has_permission: true } } }
    })
  }

  async create(data: Omit<IRole, 'role_id' | 'id' | 'entry_ts' | 'updt_ts' | 'is_system'>): Promise<IRole> {
    const { randomUUID } = require('crypto');
    return db.role.create({ data: { ...data, role_id: randomUUID(), updt_ts: new Date() } })
  }

  async update(id: string, data: Partial<Omit<IRole, 'role_id' | 'id' | 'entry_ts' | 'updt_ts' | 'is_system'>>): Promise<IRole> {
    return db.role.update({ where: { role_id: id }, data: { ...data, updt_ts: new Date() } })
  }

  async delete(id: string): Promise<IRole> {
    return db.role.delete({ where: { role_id: id } })
  }

  async findByUser(user_id: string): Promise<IRole[]> {
    const userRoles = await db.model_has_role.findMany({
      where: { model_id: user_id?.toString(), model_type: 'user' },
      include: { role: true }
    })
    return userRoles.map(ur => ur.role)
  }

  async getUsersByRoleId(role_id: string): Promise<string[]> {
    const users = await db.model_has_role.findMany({ where: { role_id } })
    return users.map(u => u.model_id)
  }

  async assignToUser(user_id: string, role_id: string): Promise<void> {
    const stringUserId = user_id?.toString();
    await db.model_has_role.upsert({
      where: { role_id_model_type_model_id: { role_id, model_type: 'user', model_id: stringUserId } },
      create: { role_id, model_type: 'user', model_id: stringUserId, updt_ts: new Date() },
      update: { updt_ts: new Date() }
    })
    await PermissionCache.invalidate(user_id)
  }

  async syncUserRoles(user_id: string, roleIds: string[]): Promise<void> {
    const stringUserId = user_id?.toString()
    await db.model_has_role.deleteMany({ where: { model_id: stringUserId, model_type: 'user' } })
    if (roleIds.length > 0) {
      const now = new Date()
      await db.model_has_role.createMany({
        data: roleIds.map(role_id => ({ role_id, model_type: 'user', model_id: stringUserId, updt_ts: now }))
      })
    }
    await PermissionCache.invalidate(user_id)
  }

  async syncPermissions(role_id: string, permissionIds: string[]): Promise<void> {
    const role = await db.role.findFirst({
      where: {
        OR: [{ role_id: role_id }, { name: role_id }]
      }
    })

    if (!role) {
      console.warn(`Role "${role_id}" not found. Skipping permission sync.`)
      return
    }

    const targetRoleId = role.role_id

    await db.role_has_permission.deleteMany({ where: { role_id: targetRoleId } })
    if (permissionIds.length > 0) {
      const now = new Date()
      const validPermissions = await db.permission.findMany({
        where: { permission_id: { in: permissionIds } },
        select: { permission_id: true }
      })
      const validPermIds = validPermissions.map(p => p.permission_id)

      if (validPermIds.length > 0) {
        await db.role_has_permission.createMany({
          data: validPermIds.map(permission_id => ({ role_id: targetRoleId, permission_id, updt_ts: now }))
        })
      }
    }
    // Clear ALL caches because role permissions affect all users with this role
    await PermissionCache.invalidateAll()
  }

  async findRolesByNames(names: string[]): Promise<IRole[]> {
    return db.role.findMany({ where: { name: { in: names } } })
  }

  async getPermissionsByRoleId(role_id: string): Promise<any[]> {
    const rolePermissions = await db.role_has_permission.findMany({
      where: { role_id },
      include: { permission: true },
    })
    return rolePermissions.map(rp => rp.permission)
  }
}
