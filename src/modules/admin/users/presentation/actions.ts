'use server'

import { 
  getAdminUsersUseCase, 
  createAdminUserUseCase, 
  updateAdminUserUseCase, 
  deleteAdminUserUseCase 
} from '@/infrastructure/di/Container'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { authorize } from '@/core/authorization/middleware/authorize'
import { userSchema, updateUserSchema } from '@/shared/schemas/user.schema'
import { Audit } from '@/core/audit/services/AuditService'
import { PermissionCache } from '@/core/authorization/cache/PermissionCache'

export async function fetchTenantsAction(): Promise<{ data?: any[], error?: string }> {
  try {
    const tenants = await db.tenant.findMany({
      select: { tenantId: true, tenantName: true },
      orderBy: { tenantName: 'asc' }
    });
    return { data: tenants };
  } catch (error: any) {
    return { error: error.message };
  }
}

export async function fetchUsersAction(): Promise<{ data?: any[], error?: string }> {
  try {
    await authorize('admin.users.view')
    
    const result = await getAdminUsersUseCase.execute()
    if (result.isSuccess) {
      return { data: result.value.data }
    }
    return { error: String(result.error) }
  } catch (error: any) {
    return { error: error.message }
  }
}

export async function createUserAction(data: any): Promise<{ data?: any, error?: string }> {
  try {
    await authorize('admin.users.update')
    const currentUser = await getCurrentUser()
    const parsed = userSchema.safeParse(data)
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message || 'Validation failed' }
    }
    const validData = parsed.data

    const result = await createAdminUserUseCase.execute({
      tenantId: validData.tenant_id,
      name: validData.name,
      email: validData.email || undefined,
      mobile: validData.mobile || undefined,
      designation: validData.designation || undefined,
      action_by: currentUser!.id.toString()
    })

    if (result.isSuccess) {
      return { data: result.value }
    }
    return { error: String(result.error) }
  } catch (error: any) {
    return { error: error.message }
  }
}

export async function updateUserAction(id: string, data: any): Promise<{ data?: any, error?: string }> {
  try {
    await authorize('admin.users.update')
    const currentUser = await getCurrentUser()
    const parsed = updateUserSchema.safeParse(data)
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message || 'Validation failed' }
    }
    const validData = parsed.data

    const result = await updateAdminUserUseCase.execute({
      id,
      ...validData,
      tenantId: validData.tenant_id || undefined,
      action_by: currentUser!.id
    })

    if (result.isSuccess) {
      return { data: result.value }
    }
    return { error: String(result.error) }
  } catch (error: any) {
    return { error: error.message }
  }
}

export async function deleteUserAction(id: string): Promise<{ success?: boolean, error?: string }> {
  try {
    await authorize('admin.users.delete')
    const currentUser = await getCurrentUser()

    const result = await deleteAdminUserUseCase.execute({
      id,
      action_by: currentUser!.id
    })

    if (result.isSuccess) {
      return { success: true }
    }
    return { error: String(result.error) }
  } catch (error: any) {
    return { error: error.message }
  }
}

export async function toggleUserStatusAction(
  userId: string, 
  data: { is_active?: boolean; approve?: boolean }
): Promise<{ success?: boolean, error?: string }> {
  try {
    await authorize('admin.users.update')
    const currentUser = await getCurrentUser()

    const updateData: any = { updt_ts: new Date(), updt_by: currentUser!.id }
    if (data.is_active !== undefined) {
      updateData.is_active = data.is_active
    }
    if (data.approve === true) {
      updateData.verified_at = new Date()
    }
    
    const numericId = parseInt(userId, 10);
    if (isNaN(numericId)) throw new Error("Invalid user ID");
    
    await db.user.update({
      where: { user_id: numericId },
      data: updateData
    })
    
    return { success: true }
  } catch (error: any) {
    return { error: error.message }
  }
}

export async function approveUserRegistrationAction(
  userId: string,
  roleNames: string[]
): Promise<{ success?: boolean; error?: string }> {
  try {
    await authorize('admin.users.update')
    const currentUser = await getCurrentUser()

    const numericId = parseInt(userId, 10)
    if (isNaN(numericId)) throw new Error('Invalid user ID')

    const user = await db.user.findUnique({
      where: { user_id: numericId }
    })
    if (!user) throw new Error('User not found')

    const targetRoles = roleNames.length > 0 ? await db.role.findMany({
      where: {
        OR: [
          { name: { in: roleNames } },
          { role_id: { in: roleNames } }
        ]
      }
    }) : []

    const adminId = currentUser?.id ? String(currentUser.id) : 'system'
    const now = new Date()

    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { user_id: numericId },
        data: {
          is_active: true,
          verified_at: now,
          updt_by: adminId,
          updt_ts: now,
        }
      })

      for (const role of targetRoles) {
        await tx.model_has_role.upsert({
          where: {
            role_id_model_type_model_id: {
              role_id: role.role_id,
              model_type: 'user',
              model_id: String(numericId),
            }
          },
          create: {
            role_id: role.role_id,
            model_type: 'user',
            model_id: String(numericId),
            entry_ts: now,
            updt_ts: now,
            entry_by: adminId,
            updt_by: adminId,
          },
          update: {
            updt_ts: now,
            updt_by: adminId,
          }
        })
      }
    })

    await PermissionCache.invalidate(String(numericId))
    await PermissionCache.invalidate(String(currentUser?.id))

    await Audit.logCustomAction({
      activity: 'Approve ECL Employee Registration',
      userId: adminId,
      metadata: {
        target_user_id: numericId,
        employee_id: user.employee_id,
        username: user.username,
        assigned_roles: targetRoles.map((r) => r.name),
      }
    })

    return { success: true }
  } catch (error: any) {
    return { error: error.message }
  }
}

export async function rejectUserRegistrationAction(
  userId: string,
  reason: string
): Promise<{ success?: boolean; error?: string }> {
  try {
    await authorize('admin.users.update')
    const currentUser = await getCurrentUser()

    const numericId = parseInt(userId, 10)
    if (isNaN(numericId)) throw new Error('Invalid user ID')

    const user = await db.user.findUnique({
      where: { user_id: numericId }
    })
    if (!user) throw new Error('User not found')

    const adminId = currentUser?.id ? String(currentUser.id) : 'system'
    const now = new Date()

    await db.user.update({
      where: { user_id: numericId },
      data: {
        is_active: false,
        updt_by: adminId,
        updt_ts: now,
      }
    })

    await PermissionCache.invalidate(String(currentUser?.id))

    await Audit.logCustomAction({
      activity: 'Reject ECL Employee Registration',
      userId: adminId,
      metadata: {
        target_user_id: numericId,
        employee_id: user.employee_id,
        username: user.username,
        rejection_reason: reason,
      }
    })

    return { success: true }
  } catch (error: any) {
    return { error: error.message }
  }
}
