import { describe, it, expect } from 'vitest'
import { RoleHierarchyResolver } from '@/core/authorization/services/RoleHierarchyResolver'
import { ROLE_NAMES, TIER_PERMISSION_CODES, WILDCARD_PERMISSION } from '@/core/config/rbac.config'

describe('Workflow Role Matching & Spine RBAC Normalization', () => {
  const edgeRequiredRoles = [ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.SUPER_ADMINISTRATOR]

  it('allows Land Clerk to satisfy [UNIT_SURVEYOR, LAND_CLERK, SUPER_ADMINISTRATOR] despite whitespace/case difference', () => {
    const userRoles = ['Land Clerk']
    const userPerms = [TIER_PERMISSION_CODES.UNIT_OFFICE]

    const matches = RoleHierarchyResolver.satisfiesAnyRole(userRoles, edgeRequiredRoles, userPerms)
    expect(matches).toBe(true)
  })

  it('allows SUPER_ADMINISTRATOR to satisfy [UNIT_SURVEYOR, LAND_CLERK, SUPER_ADMINISTRATOR] via wildcard permission', () => {
    const userRoles = [ROLE_NAMES.SUPER_ADMINISTRATOR]
    const userPerms = [WILDCARD_PERMISSION]

    const matches = RoleHierarchyResolver.satisfiesAnyRole(userRoles, edgeRequiredRoles, userPerms)
    expect(matches).toBe(true)
  })

  it('allows SUPER_ADMINISTRATOR to satisfy [UNIT_SURVEYOR, LAND_CLERK, SUPER_ADMINISTRATOR] via admin role equivalence even without perms', () => {
    const userRoles = [ROLE_NAMES.SUPER_ADMINISTRATOR]
    const userPerms: string[] = []

    const matches = RoleHierarchyResolver.satisfiesAnyRole(userRoles, edgeRequiredRoles, userPerms)
    expect(matches).toBe(true)
  })

  it('allows UNIT_SURVEYOR to satisfy [UNIT_SURVEYOR, LAND_CLERK, SUPER_ADMINISTRATOR]', () => {
    const userRoles = [ROLE_NAMES.UNIT_SURVEYOR]
    const userPerms = [TIER_PERMISSION_CODES.UNIT_OFFICE]

    const matches = RoleHierarchyResolver.satisfiesAnyRole(userRoles, edgeRequiredRoles, userPerms)
    expect(matches).toBe(true)
  })

  it('blocks unauthorized roles (e.g. COLLIERY_MANAGER or Clerk) from [UNIT_SURVEYOR, LAND_CLERK, SUPER_ADMINISTRATOR]', () => {
    const collieryManager = [ROLE_NAMES.COLLIERY_MANAGER]
    const clerk = ['Clerk']
    const citizen = [ROLE_NAMES.CITIZEN]

    expect(RoleHierarchyResolver.satisfiesAnyRole(collieryManager, edgeRequiredRoles, [TIER_PERMISSION_CODES.UNIT_OFFICE])).toBe(false)
    expect(RoleHierarchyResolver.satisfiesAnyRole(clerk, edgeRequiredRoles, [])).toBe(false)
    expect(RoleHierarchyResolver.satisfiesAnyRole(citizen, edgeRequiredRoles, [])).toBe(false)
  })

  it('resolves tier permissions codes (e.g. tier.unit_office) specified in requiredRoles', () => {
    const tierRequired = ['tier.unit_office', 'RevenueOfficer', 'Admin']
    const userWithTierPerm: string[] = []
    const perms = [TIER_PERMISSION_CODES.UNIT_OFFICE]

    expect(RoleHierarchyResolver.satisfiesAnyRole(userWithTierPerm, tierRequired, perms)).toBe(true)
    expect(RoleHierarchyResolver.satisfiesAnyRole(userWithTierPerm, tierRequired, [TIER_PERMISSION_CODES.AREA_OFFICE])).toBe(false)
  })

  it('matches PascalCase/spaced variants with canonical UPPER_SNAKE_CASE role names', () => {
    expect(RoleHierarchyResolver.matches('Colliery Manager', ROLE_NAMES.COLLIERY_MANAGER)).toBe(true)
    expect(RoleHierarchyResolver.matches('Area Land Officer', ROLE_NAMES.AREA_LAND_OFFICER)).toBe(true)
    expect(RoleHierarchyResolver.matches('Area General Manager', ROLE_NAMES.AREA_GENERAL_MANAGER)).toBe(true)
    expect(RoleHierarchyResolver.matches('Area Finance Manager', ROLE_NAMES.AREA_FINANCE_MANAGER)).toBe(true)
    expect(RoleHierarchyResolver.matches('GM LRE', ROLE_NAMES.GM_LRE)).toBe(true)
  })

  it('matches UnitOffice, AreaOffice, and HQOffice requirements to respective canonical role holders', () => {
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.COLLIERY_MANAGER, 'UnitOffice')).toBe(true)
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.PROJECT_AGENT, 'UnitOffice')).toBe(true)
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.UNIT_SURVEYOR, 'UnitOffice')).toBe(true)
    expect(RoleHierarchyResolver.satisfiesAnyRole([ROLE_NAMES.COLLIERY_MANAGER], ['UnitOffice'], [TIER_PERMISSION_CODES.UNIT_OFFICE])).toBe(true)
    expect(RoleHierarchyResolver.satisfiesAnyRole([ROLE_NAMES.COLLIERY_MANAGER], ['UnitOffice'], [])).toBe(true)

    expect(RoleHierarchyResolver.matches(ROLE_NAMES.AREA_LAND_OFFICER, 'AreaOffice')).toBe(true)
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.AREA_GENERAL_MANAGER, 'AreaOffice')).toBe(true)
    expect(RoleHierarchyResolver.satisfiesAnyRole([ROLE_NAMES.AREA_LAND_OFFICER], ['AreaOffice'], [TIER_PERMISSION_CODES.AREA_OFFICE])).toBe(true)

    expect(RoleHierarchyResolver.matches(ROLE_NAMES.GM_LRE, 'HQOffice')).toBe(true)
    expect(RoleHierarchyResolver.satisfiesAnyRole([ROLE_NAMES.GM_LRE], ['HQOffice'], [TIER_PERMISSION_CODES.HQ_OFFICE])).toBe(true)
  })
})
