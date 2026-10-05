'use client'

import { useAuth } from '@/core/authorization/providers/AuthProvider'
import {
  hasPermission as checkHasPermission,
  hasAnyPermission as checkHasAnyPermission,
  hasAllPermissions as checkHasAllPermissions,
} from '@/core/authorization/utils/auth-user-guards'

export function usePermission() {
  const { user } = useAuth()

  const hasPermission = (permission: string) => {
    return checkHasPermission(user, permission)
  }

  const hasAnyPermission = (permissions: string[]) => {
    return checkHasAnyPermission(user, permissions)
  }

  const hasAllPermissions = (permissions: string[]) => {
    return checkHasAllPermissions(user, permissions)
  }

  return {
    hasPermission,
    hasAnyPermission,
    hasAllPermissions,
    permissions: user?.permissions || [],
  }
}
