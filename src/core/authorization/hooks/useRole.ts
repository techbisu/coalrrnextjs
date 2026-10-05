'use client'

import { useAuth } from '@/core/authorization/providers/AuthProvider'
import {
  hasRole as checkHasRole,
  hasAnyRole as checkHasAnyRole,
  hasAllRoles as checkHasAllRoles,
} from '@/core/authorization/utils/auth-user-guards'

export function useRole() {
  const { user } = useAuth()

  const hasRole = (role: string) => {
    return checkHasRole(user, role)
  }

  const hasAnyRole = (roles: string[]) => {
    return checkHasAnyRole(user, roles)
  }

  const hasAllRoles = (roles: string[]) => {
    return checkHasAllRoles(user, roles)
  }

  return {
    hasRole,
    hasAnyRole,
    hasAllRoles,
    roles: user?.roles || [],
  }
}
