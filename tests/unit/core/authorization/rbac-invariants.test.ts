import { describe, it, expect } from 'vitest'
import {
  WILDCARD_PERMISSION,
  TIER_PERMISSION_CODES,
  TIER_CLOSURE,
  SINGLE_GUARD_NAME,
  ROLE_NAMES,
} from '@/core/config/rbac.config'
import { isPrivileged } from '@/core/authorization/privilege'
import { RoleHierarchyResolver } from '@/core/authorization/services/RoleHierarchyResolver'
import { ROLE_TIER_GRANTS } from '../../../../prisma/seed/role.seed'

/**
 * RBAC unification invariants (Phases 1–2).
 * A2  — privilege is wildcard-only (never a role-name heuristic)
 * A7  — hierarchy tiers are permissions granted as a transitive closure
 * A8  — required_role routing: tier codes, exact office codes, visible '*' override
 * A9  — role.name is the identity key; display_name must never decide privilege
 * A11 — single-guard invariant (identity = (name, guard_name))
 */

describe('privilege (A2 — wildcard-only)', () => {
  it('grants privilege iff the subject holds the wildcard permission', () => {
    expect(isPrivileged({ permissions: [WILDCARD_PERMISSION] })).toBe(true)
    expect(isPrivileged({ permissions: ['payroll.view'] })).toBe(false)
    expect(isPrivileged({ permissions: [] })).toBe(false)
    expect(isPrivileged({})).toBe(false)
    expect(isPrivileged(null)).toBe(false)
    expect(isPrivileged(undefined)).toBe(false)
  })

  it('NEVER grants privilege by role name — the substring bug class is dead', () => {
    // Every historical substring trigger must grant nothing on its own.
    const hostileRoleNames = [
      'Sub Administrator',
      'Sub-Administrator (read-only)',
      'Deputy Super Intendent',
      'Administrative Assistant',
      'Cell Manager',
      'GM Something Else',
      'Officer Without Grants',
      ROLE_NAMES.SUPER_ADMINISTRATOR, // even the super admin NAME grants nothing…
    ]
    for (const name of hostileRoleNames) {
      expect(isPrivileged({ roles: [name], permissions: [] })).toBe(false)
    }
  })

  it('super admin is privileged only because the seed grants it "*" (config contract)', () => {
    // The seed grants ROLE_NAMES.SUPER_ADMINISTRATOR the wildcard; this pins the
    // constant so a rename in the seed cannot silently orphan the grant.
    expect(typeof ROLE_NAMES.SUPER_ADMINISTRATOR).toBe('string')
    expect(ROLE_NAMES.SUPER_ADMINISTRATOR.length).toBeGreaterThan(0)
    expect(ROLE_NAMES.SUPER_ADMINISTRATOR).toBe('SUPER_ADMINISTRATOR')
  })
})

describe('RoleHierarchyResolver (A7 tiers + A8 exact routing)', () => {
  const perms = (p: string[]) => p

  it("'all' routes everyone; empty requirement routes everyone", () => {
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.LAND_CLERK, 'all')).toBe(true)
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.LAND_CLERK, '')).toBe(true)
    expect(RoleHierarchyResolver.matches('', 'all')).toBe(true)
  })

  it("required '*' is a VISIBLE privilege override (permission-based)", () => {
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.LAND_CLERK, WILDCARD_PERMISSION, perms([WILDCARD_PERMISSION]))).toBe(true)
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.LAND_CLERK, WILDCARD_PERMISSION, perms(['payroll.view']))).toBe(false)
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.LAND_CLERK, WILDCARD_PERMISSION, perms([]))).toBe(false)
  })

  it('tier requirements resolve by HOLDING the tier.* permission (A7)', () => {
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.GM_LRE, 'unit_office', perms([TIER_PERMISSION_CODES.UNIT_OFFICE, TIER_PERMISSION_CODES.AREA_OFFICE, TIER_PERMISSION_CODES.HQ_OFFICE]))).toBe(true)
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.GM_LRE, 'area_office', perms([TIER_PERMISSION_CODES.UNIT_OFFICE, TIER_PERMISSION_CODES.AREA_OFFICE, TIER_PERMISSION_CODES.HQ_OFFICE]))).toBe(true)
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.GM_LRE, 'hq_office', perms([TIER_PERMISSION_CODES.UNIT_OFFICE, TIER_PERMISSION_CODES.AREA_OFFICE, TIER_PERMISSION_CODES.HQ_OFFICE]))).toBe(true)
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.LAND_CLERK, 'unit_office', perms([TIER_PERMISSION_CODES.UNIT_OFFICE]))).toBe(true)
    // Closure discipline: unit grant does NOT satisfy area/hq.
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.LAND_CLERK, 'area_office', perms([TIER_PERMISSION_CODES.UNIT_OFFICE]))).toBe(false)
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.AREA_LAND_OFFICER, 'hq_office', perms([TIER_PERMISSION_CODES.UNIT_OFFICE, TIER_PERMISSION_CODES.AREA_OFFICE]))).toBe(false)
    // No permissions provided → fail closed.
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.GM_LRE, 'unit_office')).toBe(false)
    // Names alone never satisfy tier requirements (A9).
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.AREA_GENERAL_MANAGER, 'hq_office', perms([]))).toBe(false)
  })

  it('office-routing codes match EXACT normalized role.name only (A8)', () => {
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.GM_LRE, 'gm_lre', perms([]))).toBe(true)
    expect(RoleHierarchyResolver.matches('gm lre', 'GM_LRE', perms([]))).toBe(true) // normalization both sides
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.LAND_OFFICER_LRE, 'LAND_OFFICER_LRE', perms([]))).toBe(true)
    // Distinct L&RE HQ roles must never cross-match
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE, perms([]))).toBe(false)
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, perms([]))).toBe(false)
    // The old bug: any name containing "gm" matched every gm_* requirement.
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.AREA_GENERAL_MANAGER, 'gm_lre', perms([]))).toBe(false)
    // Offline roles never match operational roles or non-existent board tier
    expect(RoleHierarchyResolver.matches('Director', 'board', perms([]))).toBe(false)
    expect(RoleHierarchyResolver.matches('Director', ROLE_NAMES.GM_LRE, perms([]))).toBe(false)
    expect(RoleHierarchyResolver.matches(ROLE_NAMES.GM_LRE, 'board', perms([TIER_PERMISSION_CODES.HQ_OFFICE]))).toBe(false)
    // Legacy Unit Officer is NOT equal to UNIT_SURVEYOR via raw office-routing exact match unless normalized
    expect(RoleHierarchyResolver.matches('Unit Officer', 'surveyor', perms([]))).toBe(false)
  })

  it('admin/super substrings grant NOTHING (the class this work exists to kill)', () => {
    expect(RoleHierarchyResolver.matches('Sub Administrator', 'board', perms([]))).toBe(false)
    expect(RoleHierarchyResolver.matches('Superintending Engineer', 'gm_lre', perms([]))).toBe(false)
    expect(RoleHierarchyResolver.matches('Administrative Officer', 'area_office', perms([]))).toBe(false)
  })
})

describe('tier closure consistency (A7 — seed ↔ config)', () => {
  it('every seeded role maps to a defined tier', () => {
    for (const [roleName, tier] of Object.entries(ROLE_TIER_GRANTS)) {
      expect(TIER_CLOSURE[tier!], `role ${roleName} has undefined tier ${tier}`).toBeDefined()
    }
  })

  it('closure is strictly transitive: unit_office ⊂ area_office ⊂ hq_office (no board tier)', () => {
    const unit = TIER_CLOSURE.UNIT_OFFICE
    const area = TIER_CLOSURE.AREA_OFFICE
    const hq = TIER_CLOSURE.HQ_OFFICE

    for (const t of unit) expect(area).toContain(t)
    for (const t of area) expect(hq).toContain(t)

    expect(hq.length).toBe(3)
    expect(area.length).toBe(2)
    expect(unit.length).toBe(1)
  })

  it('tier codes follow the tier.<name> convention without tier.board', () => {
    expect(TIER_PERMISSION_CODES.UNIT_OFFICE).toBe('tier.unit_office')
    expect(TIER_PERMISSION_CODES.AREA_OFFICE).toBe('tier.area_office')
    expect(TIER_PERMISSION_CODES.HQ_OFFICE).toBe('tier.hq_office')
    expect((TIER_PERMISSION_CODES as Record<string, string>).BOARD).toBeUndefined()
  })

  it('HQ closure includes every operational tier — GM_LRE / SUPER_ADMINISTRATOR pass all operational tier requirements', () => {
    const hqPerms = TIER_CLOSURE.HQ_OFFICE
    for (const required of ['unit_office', 'area_office', 'hq_office']) {
      expect(
        RoleHierarchyResolver.matches(ROLE_NAMES.GM_LRE, required, hqPerms),
        `GM_LRE must satisfy ${required}`
      ).toBe(true)
    }
  })
})

describe('A11 — single-guard invariant (config contract)', () => {
  it('pins the single authorized guard name', () => {
    expect(SINGLE_GUARD_NAME).toBe('web')
  })
})
