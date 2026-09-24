/**
 * RBAC Configuration — Single Source of Truth (COALRR).
 *
 * Identity invariants (see docs/authorization.md):
 *  - Role row identity is the PAIR (name, guard_name) — enforced by
 *    `role_name_guard_name_key` UNIQUE(name, guard_name). Bare-name matching
 *    is sound ONLY under the SINGLE-GUARD INVARIANT: exactly one guard_name
 *    ('web') exists across seed and live DB. Pin by tests/unit/core/authorization/rbac-invariants.test.ts.
 *    IF a second guard is ever introduced, required_role must become
 *    guard-qualified BEFORE relying on name collision never happening.
 *  - role.name is the identity key; role.display_name is a mutable label.
 *    NO privilege decision may compare against display_name.
 *  - Privilege = holding the wildcard permission '*'. Never a role-name check.
 *  - Role hierarchy tiers are PERMISSIONS (tier.*), granted per role by the
 *    seed as a transitive closure — not a code-side registry.
 */

/** Wildcard privilege permission. Grants bypass every permission check. */
export const WILDCARD_PERMISSION = '*'

/** Canonical role names (role.name values — identity keys, not labels). */
export const ROLE_NAMES = {
  SUPER_ADMIN: 'Super Administrator',
  DIRECTOR: 'Director',
  CITIZEN: 'Citizen',
  AREA_GM: 'Area General Manager',
  UNIT_OFFICER: 'Unit Officer',
  LAND_OFFICER_LRE: 'Land Officer LRE',
} as const

/**
 * Hierarchy tier permission codes (seeded as permission rows, granted per
 * role as a transitive closure by prisma/seed/role.seed.ts).
 *
 *   tier.unit_office  — unit/colliery scope
 *   tier.area_office  — includes unit_office
 *   tier.hq_office    — includes area_office + unit_office
 *   tier.board        — includes hq_office + area_office + unit_office
 */
export const TIER_PERMISSION_CODES = {
  UNIT: 'tier.unit_office',
  AREA: 'tier.area_office',
  HQ: 'tier.hq_office',
  BOARD: 'tier.board',
} as const

export type TierPermissionCode =
  (typeof TIER_PERMISSION_CODES)[keyof typeof TIER_PERMISSION_CODES]

/** Transitive closure for each tier (unit ⊂ area ⊂ hq ⊂ board). */
export const TIER_CLOSURE: Record<keyof typeof TIER_PERMISSION_CODES, TierPermissionCode[]> = {
  UNIT: [TIER_PERMISSION_CODES.UNIT],
  AREA: [TIER_PERMISSION_CODES.UNIT, TIER_PERMISSION_CODES.AREA],
  HQ: [TIER_PERMISSION_CODES.UNIT, TIER_PERMISSION_CODES.AREA, TIER_PERMISSION_CODES.HQ],
  BOARD: [
    TIER_PERMISSION_CODES.UNIT,
    TIER_PERMISSION_CODES.AREA,
    TIER_PERMISSION_CODES.HQ,
    TIER_PERMISSION_CODES.BOARD,
  ],
}

/** The single authorized guard for the application (SINGLE-GUARD INVARIANT). */
export const SINGLE_GUARD_NAME = 'web'
