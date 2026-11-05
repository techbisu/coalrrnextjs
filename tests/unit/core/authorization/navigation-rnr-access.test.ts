import { describe, it, expect } from 'vitest'
import { NAV_ITEMS } from '@/lib/constants/navigation'
import { hasPermission } from '@/core/authorization/utils/auth-user-guards'
import {
  roleDefinitions,
  baseViewPerms,
  unitOperatorPerms,
  areaReviewerPerms,
  hqApproverPerms,
} from '../../../../prisma/seed/role.seed'

describe('M07 R&R Asset Proposal Navigation & RBAC Guard', () => {
  const filterVisibleNav = (user: { tenant_id?: string; permissions?: string[]; roles?: string[] }) => {
    return NAV_ITEMS.filter((item) => {
      if (!(item.portals as readonly string[]).includes(user.tenant_id ?? 'public')) return false
      if (item.requiredPermission && !hasPermission(user, item.requiredPermission)) return false
      return true
    })
  }

  it('configures rnr-asset (M07) with canonical requiredPermission rnr.view', () => {
    const rnrItem = NAV_ITEMS.find((item) => item.key === 'rnr-asset')
    expect(rnrItem).toBeDefined()
    expect(rnrItem?.module).toBe('M07')
    expect(rnrItem?.requiredPermission).toBe('rnr.view')
  })

  it('verifies baseViewPerms bundle contains rnr.view', () => {
    expect(baseViewPerms).toContain('rnr.view')
  })

  it('verifies unitOperatorPerms bundle contains rnr.view, rnr.create, and rnr.assemble', () => {
    expect(unitOperatorPerms).toContain('rnr.view')
    expect(unitOperatorPerms).toContain('rnr.create')
    expect(unitOperatorPerms).toContain('rnr.assemble')
  })

  it('verifies areaReviewerPerms bundle contains rnr.view and rnr.area_vet', () => {
    expect(areaReviewerPerms).toContain('rnr.view')
    expect(areaReviewerPerms).toContain('rnr.area_vet')
  })

  it('verifies hqApproverPerms bundle contains rnr.view, rnr.create, rnr.hq_vet, and rnr.award.publish', () => {
    expect(hqApproverPerms).toContain('rnr.view')
    expect(hqApproverPerms).toContain('rnr.create')
    expect(hqApproverPerms).toContain('rnr.hq_vet')
    expect(hqApproverPerms).toContain('rnr.award.publish')
  })

  it('allows Unit Officer role with seeded permissions to see M07 in sidebar', () => {
    const unitOfficerDef = roleDefinitions['Unit Officer']
    expect(unitOfficerDef).toBeDefined()
    expect(unitOfficerDef.permissions).toContain('rnr.view')
    expect(unitOfficerDef.permissions).toContain('rnr.create')
    expect(unitOfficerDef.permissions).toContain('rnr.assemble')

    const unitOfficerUser = {
      tenant_id: 'ecl',
      roles: ['Unit Officer'],
      permissions: unitOfficerDef.permissions,
    }

    const visible = filterVisibleNav(unitOfficerUser)
    const m7Item = visible.find((item) => item.key === 'rnr-asset')

    expect(m7Item).toBeDefined()
    expect(m7Item?.key).toBe('rnr-asset')
    expect(m7Item?.module).toBe('M07')
  })

  it('allows operational unit roles (Surveyor, Land Clerk, Colliery Manager, Project Agent) to see M07 with seeded permissions', () => {
    const unitRoles = ['Surveyor', 'Land Clerk', 'Colliery Manager', 'Project Agent']

    for (const role of unitRoles) {
      const def = roleDefinitions[role]
      expect(def).toBeDefined()
      expect(def.permissions).toContain('rnr.view')
      expect(def.permissions).toContain('rnr.create')
      expect(def.permissions).toContain('rnr.assemble')

      const user = {
        tenant_id: 'ecl',
        roles: [role],
        permissions: def.permissions,
      }

      const visible = filterVisibleNav(user)
      const m7Item = visible.find((item) => item.key === 'rnr-asset')
      expect(m7Item).toBeDefined()
    }
  })

  it('allows Area roles (Area Land Officer, Area GM, Area Officer) to see M07 with seeded permissions', () => {
    const areaRoles = ['Area Land Officer', 'Area General Manager', 'Area Officer']

    for (const role of areaRoles) {
      const def = roleDefinitions[role]
      expect(def).toBeDefined()
      expect(def.permissions).toContain('rnr.view')
      expect(def.permissions).toContain('rnr.area_vet')

      const user = {
        tenant_id: 'ecl',
        roles: [role],
        permissions: def.permissions,
      }

      const visible = filterVisibleNav(user)
      const m7Item = visible.find((item) => item.key === 'rnr-asset')
      expect(m7Item).toBeDefined()
    }
  })

  it('allows HQ roles (Land Officer LRE, GM LRE, GM Planning) to see M07 with seeded permissions', () => {
    const hqRoles = ['Land Officer LRE', 'GM LRE', 'GM Planning']

    for (const role of hqRoles) {
      const def = roleDefinitions[role]
      expect(def).toBeDefined()
      expect(def.permissions).toContain('rnr.view')
      expect(def.permissions).toContain('rnr.hq_vet')
      expect(def.permissions).toContain('rnr.award.publish')

      const user = {
        tenant_id: 'ecl',
        roles: [role],
        permissions: def.permissions,
      }

      const visible = filterVisibleNav(user)
      const m7Item = visible.find((item) => item.key === 'rnr-asset')
      expect(m7Item).toBeDefined()
    }
  })

  it('hides M07 for users without rnr.view and without wildcard', () => {
    const citizenDef = roleDefinitions['Citizen']
    expect(citizenDef.permissions).not.toContain('rnr.view')

    const restrictedUser = {
      tenant_id: 'ecl',
      roles: ['Citizen'],
      permissions: citizenDef.permissions,
    }

    const visible = filterVisibleNav(restrictedUser)
    const m7Item = visible.find((item) => item.key === 'rnr-asset')
    expect(m7Item).toBeUndefined()
  })

  it('allows Super Administrator with wildcard (*) to see M07', () => {
    const superAdmin = {
      tenant_id: 'ecl',
      roles: ['Super Administrator'],
      permissions: ['*'],
    }

    const visible = filterVisibleNav(superAdmin)
    const m7Item = visible.find((item) => item.key === 'rnr-asset')
    expect(m7Item).toBeDefined()
  })

  it('blocks public portal users even if they have rnr.view permission', () => {
    const publicUserWithPerm = {
      tenant_id: 'public',
      roles: ['Citizen'],
      permissions: ['rnr.view'],
    }

    const visible = filterVisibleNav(publicUserWithPerm)
    const m7Item = visible.find((item) => item.key === 'rnr-asset')
    expect(m7Item).toBeUndefined()
  })
})

