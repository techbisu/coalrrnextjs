'use server'

import { revalidatePath } from 'next/cache'
import {
  createAdminRoleUseCase,
  updateAdminRoleUseCase,
  deleteAdminRoleUseCase,
  createAdminPermissionUseCase,
  updateAdminPermissionUseCase,
  deleteAdminPermissionUseCase
} from '@/infrastructure/di/Container'
import { getCurrentUser } from '@/lib/auth'
import { authorize } from '@/core/authorization/middleware/authorize'
import { roleSchema, updateRoleSchema } from '@/core/validation/schemas/role.schema'
import { permissionSchema, updatePermissionSchema } from '@/core/validation/schemas/permission.schema'

// --- Roles ---

export async function createRoleAction(data: { name: string, display_name: string, guard_name?: string, description?: string, is_system?: boolean }): Promise<{ data?: any, error?: string }> {
  try {
    await authorize('admin.roles.create')
    const user = await getCurrentUser()
    const parsed = roleSchema.safeParse(data)
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message || 'Validation failed' }
    }
    const validData = parsed.data

    const result = await createAdminRoleUseCase.execute(validData, { user: user! })
    if (result.isSuccess) {
      revalidatePath('/admin/roles')
      return { data: result.value }
    }
    return { error: String(result.error) }
  } catch (error: any) {
    return { error: error.message }
  }
}

export async function updateRoleAction(id: string, data: { name?: string, display_name?: string, description?: string }): Promise<{ data?: any, error?: string }> {
  try {
    await authorize('admin.roles.update')
    const user = await getCurrentUser()
    const parsed = updateRoleSchema.safeParse(data)
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message || 'Validation failed' }
    }
    const validData = parsed.data

    const result = await updateAdminRoleUseCase.execute({ id, ...validData }, { user: user! })
    if (result.isSuccess) {
      revalidatePath('/admin/roles')
      return { data: result.value }
    }
    return { error: String(result.error) }
  } catch (error: any) {
    return { error: error.message }
  }
}

export async function deleteRoleAction(id: string): Promise<{ success?: boolean, error?: string }> {
  try {
    await authorize('admin.roles.delete')
    const user = await getCurrentUser()

    const result = await deleteAdminRoleUseCase.execute(id, { user: user! })
    if (result.isSuccess) {
      revalidatePath('/admin/roles')
      return { success: true }
    }
    return { error: String(result.error) }
  } catch (error: any) {
    return { error: error.message }
  }
}

// --- Permissions ---

export async function createPermissionAction(data: { name: string, display_name: string, guard_name?: string, module?: string, group?: string, description?: string }): Promise<{ data?: any, error?: string }> {
  try {
    await authorize('admin.permissions.create')
    const user = await getCurrentUser()
    const parsed = permissionSchema.safeParse(data)
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message || 'Validation failed' }
    }
    const validData = parsed.data

    const result = await createAdminPermissionUseCase.execute(validData, { user: user! })
    if (result.isSuccess) {
      revalidatePath('/admin/roles')
      return { data: result.value }
    }
    return { error: String(result.error) }
  } catch (error: any) {
    return { error: error.message }
  }
}

export async function updatePermissionAction(id: string, data: { name?: string, display_name?: string, module?: string, group?: string, description?: string }): Promise<{ data?: any, error?: string }> {
  try {
    await authorize('admin.permissions.update')
    const user = await getCurrentUser()
    const parsed = updatePermissionSchema.safeParse(data)
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message || 'Validation failed' }
    }
    const validData = parsed.data

    const result = await updateAdminPermissionUseCase.execute({ id, ...validData }, { user: user! })
    if (result.isSuccess) {
      revalidatePath('/admin/roles')
      return { data: result.value }
    }
    return { error: String(result.error) }
  } catch (error: any) {
    return { error: error.message }
  }
}

export async function deletePermissionAction(id: string): Promise<{ success?: boolean, error?: string }> {
  try {
    await authorize('admin.permissions.delete')
    const user = await getCurrentUser()

    const result = await deleteAdminPermissionUseCase.execute(id, { user: user! })
    if (result.isSuccess) {
      revalidatePath('/admin/roles')
      return { success: true }
    }
    return { error: String(result.error) }
  } catch (error: any) {
    return { error: error.message }
  }
}
