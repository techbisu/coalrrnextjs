import { describe, it, expect } from 'vitest'
import { NAV_ITEMS } from '@/lib/constants/navigation'
import { hasPermission } from '@/core/authorization/utils/auth-user-guards'

describe('M06 PAF Census Navigation & RBAC Guard', () => {
  const filterVisibleNav = (user: { tenant_id?: string; permissions?: string[]; roles?: string[] }) => {
    return NAV_ITEMS.filter((item) => {
      if (!(item.portals as readonly string[]).includes(user.tenant_id ?? 'public')) return false
      if (item.requiredPermission && !hasPermission(user, item.requiredPermission)) return false
      return true
    })
  }

  it('configures paf-census (M06) with canonical requiredPermission paf.view', () => {
    const pafItem = NAV_ITEMS.find((item) => item.key === 'paf-census')
    expect(pafItem).toBeDefined()
    expect(pafItem?.module).toBe('M06')
    expect(pafItem?.requiredPermission).toBe('paf.view')
    // Ensure the dead string 'census.view' is never used
    expect(pafItem?.requiredPermission).not.toBe('census.view')
  })

  it('allows Unit Officer users with paf.view to see M06 in sidebar', () => {
    const unitOfficerUser = {
      tenant_id: 'ecl',
      roles: ['Unit Officer'],
      permissions: ['paf.view', 'project.view', 'proposal.view', 'dashboard.view'],
    }

    const visible = filterVisibleNav(unitOfficerUser)
    const m6Item = visible.find((item) => item.key === 'paf-census')

    expect(m6Item).toBeDefined()
    expect(m6Item?.key).toBe('paf-census')
    expect(m6Item?.module).toBe('M06')
  })

  it('allows operational unit roles (Surveyor, Land Clerk, Colliery Manager) with paf.view to see M06', () => {
    const unitRoles = ['Surveyor', 'Land Clerk', 'Colliery Manager', 'Project Agent']

    for (const role of unitRoles) {
      const user = {
        tenant_id: 'ecl',
        roles: [role],
        permissions: ['paf.view', 'project.view', 'proposal.view'],
      }

      const visible = filterVisibleNav(user)
      const m6Item = visible.find((item) => item.key === 'paf-census')
      expect(m6Item).toBeDefined()
    }
  })

  it('hides M06 for users without paf.view and without wildcard', () => {
    const restrictedUser = {
      tenant_id: 'ecl',
      roles: ['Citizen'],
      permissions: ['pool.view.own', 'citizen.formA.submit'],
    }

    const visible = filterVisibleNav(restrictedUser)
    const m6Item = visible.find((item) => item.key === 'paf-census')
    expect(m6Item).toBeUndefined()
  })

  it('allows Super Administrator with wildcard (*) to see M06', () => {
    const superAdmin = {
      tenant_id: 'ecl',
      roles: ['Super Administrator'],
      permissions: ['*'],
    }

    const visible = filterVisibleNav(superAdmin)
    const m6Item = visible.find((item) => item.key === 'paf-census')
    expect(m6Item).toBeDefined()
  })

  it('blocks public portal users even if they have paf.view permission', () => {
    const publicUserWithPerm = {
      tenant_id: 'public',
      roles: ['Citizen'],
      permissions: ['paf.view'],
    }

    const visible = filterVisibleNav(publicUserWithPerm)
    const m6Item = visible.find((item) => item.key === 'paf-census')
    expect(m6Item).toBeUndefined()
  })
})
