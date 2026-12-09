import { describe, it, expect } from 'vitest'
import { NAV_ITEMS } from '@/lib/constants/navigation'
import { hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { ROLE_NAMES } from '@/core/config/rbac.config'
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

  it('allows UNIT_SURVEYOR role with seeded permissions to see M07 in sidebar', () => {
    const unitSurveyorDef = roleDefinitions[ROLE_NAMES.UNIT_SURVEYOR]
    expect(unitSurveyorDef).toBeDefined()
    expect(unitSurveyorDef.permissions).toContain('rnr.view')
    expect(unitSurveyorDef.permissions).toContain('rnr.create')
    expect(unitSurveyorDef.permissions).toContain('rnr.assemble')

    const unitSurveyorUser = {
      tenant_id: 'ecl',
      roles: [ROLE_NAMES.UNIT_SURVEYOR],
      permissions: unitSurveyorDef.permissions,
    }

    const visible = filterVisibleNav(unitSurveyorUser)
    const m7Item = visible.find((item) => item.key === 'rnr-asset')

    expect(m7Item).toBeDefined()
    expect(m7Item?.key).toBe('rnr-asset')
    expect(m7Item?.module).toBe('M07')
  })

  it('allows operational unit roles (UNIT_SURVEYOR, LAND_CLERK, COLLIERY_MANAGER, PROJECT_AGENT) to see M07 with seeded permissions', () => {
    const unitRoles = [
      ROLE_NAMES.UNIT_SURVEYOR,
      ROLE_NAMES.LAND_CLERK,
      ROLE_NAMES.COLLIERY_MANAGER,
      ROLE_NAMES.PROJECT_AGENT,
    ]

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

  it('allows Area roles (AREA_LAND_OFFICER, AREA_GENERAL_MANAGER) to see M07 with seeded permissions', () => {
    const areaRoles = [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER]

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

  it('allows HQ L&RE roles (LAND_OFFICER_LRE, GM_LRE) to see M07 with seeded permissions', () => {
    const hqRoles = [ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE]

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
    const citizenDef = roleDefinitions[ROLE_NAMES.CITIZEN]
    expect(citizenDef.permissions).not.toContain('rnr.view')

    const restrictedUser = {
      tenant_id: 'ecl',
      roles: [ROLE_NAMES.CITIZEN],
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

  it('grants colony.* permissions across operational tiers in role.seed.ts', () => {
    expect(baseViewPerms).toContain('colony.view')
    expect(unitOperatorPerms).toEqual(
      expect.arrayContaining(['colony.view', 'colony.create', 'colony.plot.demarcate', 'colony.allotment.initiate'])
    )
    expect(areaReviewerPerms).toEqual(
      expect.arrayContaining(['colony.view', 'colony.allotment.initiate', 'colony.plot.demarcate'])
    )
    expect(roleDefinitions[ROLE_NAMES.AREA_GENERAL_MANAGER].permissions).toContain('colony.allotment.sanction')
    expect(hqApproverPerms).toEqual(
      expect.arrayContaining([
        'colony.view',
        'colony.create',
        'colony.allotment.initiate',
        'colony.allotment.sanction',
        'colony.plot.demarcate',
      ])
    )
  })

  it('allows operational roles to see resettlement-colony (M10) in sidebar while hiding it from Citizen', () => {
    const operationalRoles = [
      ROLE_NAMES.UNIT_SURVEYOR,
      ROLE_NAMES.UNIT_DEO,
      ROLE_NAMES.AREA_LAND_OFFICER,
      ROLE_NAMES.AREA_GENERAL_MANAGER,
      ROLE_NAMES.LAND_OFFICER_LRE,
      ROLE_NAMES.GM_LRE,
    ]
    for (const role of operationalRoles) {
      const def = roleDefinitions[role]
      const visible = filterVisibleNav({
        tenant_id: 'ecl',
        roles: [role],
        permissions: def.permissions,
      })
      expect(visible.find((item) => item.key === 'resettlement-colony'), `${role} must see resettlement-colony`).toBeDefined()
    }

    const citizenDef = roleDefinitions[ROLE_NAMES.CITIZEN]
    const citizenVisible = filterVisibleNav({
      tenant_id: 'ecl',
      roles: [ROLE_NAMES.CITIZEN],
      permissions: citizenDef.permissions,
    })
    expect(citizenVisible.find((item) => item.key === 'resettlement-colony')).toBeUndefined()
  })
})

