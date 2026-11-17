import { describe, it, expect } from 'vitest'
import { RoleHierarchyResolver } from '@/core/authorization/services/RoleHierarchyResolver'
import { TIER_PERMISSION_CODES, WILDCARD_PERMISSION } from '@/core/config/rbac.config'

describe('Workflow Role Matching & Spine RBAC Normalization', () => {
  const edgeRequiredRoles = ['Surveyor', 'LandClerk', 'Admin']

  it('allows Land Clerk to satisfy [Surveyor, LandClerk, Admin] despite whitespace difference', () => {
    // Database and session store 'Land Clerk', whereas workflow edge specifies 'LandClerk'
    const userRoles = ['Land Clerk']
    const userPerms = [TIER_PERMISSION_CODES.UNIT]

    const matches = RoleHierarchyResolver.satisfiesAnyRole(userRoles, edgeRequiredRoles, userPerms)
    expect(matches).toBe(true)
  })

  it('allows Super Administrator to satisfy [Surveyor, LandClerk, Admin] via wildcard permission', () => {
    const userRoles = ['Super Administrator']
    const userPerms = [WILDCARD_PERMISSION]

    const matches = RoleHierarchyResolver.satisfiesAnyRole(userRoles, edgeRequiredRoles, userPerms)
    expect(matches).toBe(true)
  })

  it('allows Super Administrator to satisfy [Surveyor, LandClerk, Admin] via admin role equivalence even without perms', () => {
    const userRoles = ['Super Administrator']
    const userPerms: string[] = []

    const matches = RoleHierarchyResolver.satisfiesAnyRole(userRoles, edgeRequiredRoles, userPerms)
    expect(matches).toBe(true)
  })

  it('allows Surveyor to satisfy [Surveyor, LandClerk, Admin]', () => {
    const userRoles = ['Surveyor']
    const userPerms = [TIER_PERMISSION_CODES.UNIT]

    const matches = RoleHierarchyResolver.satisfiesAnyRole(userRoles, edgeRequiredRoles, userPerms)
    expect(matches).toBe(true)
  })

  it('blocks unauthorized roles (e.g. Colliery Manager or Clerk) from [Surveyor, LandClerk, Admin]', () => {
    const collieryManager = ['Colliery Manager']
    const clerk = ['Clerk']
    const citizen = ['Citizen']

    expect(RoleHierarchyResolver.satisfiesAnyRole(collieryManager, edgeRequiredRoles, [TIER_PERMISSION_CODES.UNIT])).toBe(false)
    expect(RoleHierarchyResolver.satisfiesAnyRole(clerk, edgeRequiredRoles, [])).toBe(false)
    expect(RoleHierarchyResolver.satisfiesAnyRole(citizen, edgeRequiredRoles, [])).toBe(false)
  })

  it('resolves tier permissions codes (e.g. tier.unit_office) specified in requiredRoles', () => {
    const tierRequired = ['tier.unit_office', 'RevenueOfficer', 'Admin']
    const userWithTierPerm = []
    const perms = [TIER_PERMISSION_CODES.UNIT]

    expect(RoleHierarchyResolver.satisfiesAnyRole(userWithTierPerm, tierRequired, perms)).toBe(true)
    expect(RoleHierarchyResolver.satisfiesAnyRole(userWithTierPerm, tierRequired, [TIER_PERMISSION_CODES.AREA])).toBe(false)
  })

  it('matches PascalCase aliases with spaced canonical role names (e.g. CollieryManager, AreaLandOfficer)', () => {
    expect(RoleHierarchyResolver.matches('Colliery Manager', 'CollieryManager')).toBe(true)
    expect(RoleHierarchyResolver.matches('Area Land Officer', 'AreaLandOfficer')).toBe(true)
    expect(RoleHierarchyResolver.matches('Area General Manager', 'AreaGeneralManager')).toBe(true)
    expect(RoleHierarchyResolver.matches('Area Finance Manager', 'AreaFinanceManager')).toBe(true)
    expect(RoleHierarchyResolver.matches('GM LRE', 'GMLre')).toBe(true)
  })

  it('matches UnitOffice, AreaOffice, and HQOffice requirements to respective role holders', () => {
    expect(RoleHierarchyResolver.matches('Colliery Manager', 'UnitOffice')).toBe(true)
    expect(RoleHierarchyResolver.matches('Project Agent', 'UnitOffice')).toBe(true)
    expect(RoleHierarchyResolver.matches('Surveyor', 'UnitOffice')).toBe(true)
    expect(RoleHierarchyResolver.satisfiesAnyRole(['Colliery Manager'], ['UnitOffice'], [TIER_PERMISSION_CODES.UNIT])).toBe(true)
    expect(RoleHierarchyResolver.satisfiesAnyRole(['Colliery Manager'], ['UnitOffice'], [])).toBe(true)

    expect(RoleHierarchyResolver.matches('Area Land Officer', 'AreaOffice')).toBe(true)
    expect(RoleHierarchyResolver.matches('Area General Manager', 'AreaOffice')).toBe(true)
    expect(RoleHierarchyResolver.satisfiesAnyRole(['Area Land Officer'], ['AreaOffice'], [TIER_PERMISSION_CODES.AREA])).toBe(true)

    expect(RoleHierarchyResolver.matches('GM LRE', 'HQOffice')).toBe(true)
    expect(RoleHierarchyResolver.satisfiesAnyRole(['GM LRE'], ['HQOffice'], [TIER_PERMISSION_CODES.HQ])).toBe(true)
  })
})
