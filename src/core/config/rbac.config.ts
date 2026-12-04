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

/** Canonical role names (role.name values — identity keys in UPPER_SNAKE_CASE, not labels). */
export const ROLE_NAMES = {
  // Unit Tier (tier.unit_office)
  LAND_CLERK: 'LAND_CLERK',
  UNIT_SURVEYOR: 'UNIT_SURVEYOR',
  COLLIERY_MANAGER: 'COLLIERY_MANAGER',
  PROJECT_AGENT: 'PROJECT_AGENT',
  UNIT_DEO: 'UNIT_DEO',
  // Area Tier (tier.area_office)
  AREA_LAND_OFFICER: 'AREA_LAND_OFFICER',
  AREA_LAND_CELL_MEMBER: 'AREA_LAND_CELL_MEMBER',
  AREA_FINANCE_MANAGER: 'AREA_FINANCE_MANAGER',
  AREA_GENERAL_MANAGER: 'AREA_GENERAL_MANAGER',
  // HQ L&RE Tier (tier.hq_office)
  LAND_OFFICER_LRE: 'LAND_OFFICER_LRE',
  GM_LRE: 'GM_LRE',
  // System & External
  SUPER_ADMINISTRATOR: 'SUPER_ADMINISTRATOR',
  CITIZEN: 'CITIZEN',
} as const

export type RoleName = (typeof ROLE_NAMES)[keyof typeof ROLE_NAMES]

/** Canonical human display labels for the 13 system roles (role.display_name values). */
export const ROLE_DISPLAY_NAMES: Record<RoleName, string> = {
  [ROLE_NAMES.LAND_CLERK]: 'Land Clerk / Revenue Inspector',
  [ROLE_NAMES.UNIT_SURVEYOR]: 'Unit Surveyor',
  [ROLE_NAMES.COLLIERY_MANAGER]: 'Colliery / Project Manager',
  [ROLE_NAMES.PROJECT_AGENT]: 'Project / Colliery Agent',
  [ROLE_NAMES.UNIT_DEO]: 'Data Entry Operator (DEO)',
  [ROLE_NAMES.AREA_LAND_OFFICER]: 'Area Land Dealing Officer (ALDO)',
  [ROLE_NAMES.AREA_LAND_CELL_MEMBER]: 'Area Land Cell Committee Member',
  [ROLE_NAMES.AREA_FINANCE_MANAGER]: 'Area Finance Manager (AFM)',
  [ROLE_NAMES.AREA_GENERAL_MANAGER]: 'Area General Manager (AGM)',
  [ROLE_NAMES.LAND_OFFICER_LRE]: 'Land Officer (L&RE HQ)',
  [ROLE_NAMES.GM_LRE]: 'General Manager (Land & Revenue HQ)',
  [ROLE_NAMES.SUPER_ADMINISTRATOR]: 'System Super Administrator',
  [ROLE_NAMES.CITIZEN]: 'Citizen / Landowner Nominee',
}

/**
 * Hierarchy tier permission codes (seeded as permission rows, granted per
 * role as a transitive closure by prisma/seed/role.seed.ts).
 *
 *   tier.unit_office  — unit/colliery scope
 *   tier.area_office  — includes unit_office
 *   tier.hq_office    — includes area_office + unit_office
 */
export const TIER_PERMISSION_CODES = {
  UNIT_OFFICE: 'tier.unit_office',
  AREA_OFFICE: 'tier.area_office',
  HQ_OFFICE: 'tier.hq_office',
} as const

export type TierPermissionCode =
  (typeof TIER_PERMISSION_CODES)[keyof typeof TIER_PERMISSION_CODES]

/** Transitive closure for each operational tier (unit_office ⊂ area_office ⊂ hq_office). */
export const TIER_CLOSURE: Record<keyof typeof TIER_PERMISSION_CODES, TierPermissionCode[]> = {
  UNIT_OFFICE: [TIER_PERMISSION_CODES.UNIT_OFFICE],
  AREA_OFFICE: [TIER_PERMISSION_CODES.UNIT_OFFICE, TIER_PERMISSION_CODES.AREA_OFFICE],
  HQ_OFFICE: [
    TIER_PERMISSION_CODES.UNIT_OFFICE,
    TIER_PERMISSION_CODES.AREA_OFFICE,
    TIER_PERMISSION_CODES.HQ_OFFICE,
  ],
}

/** The single authorized guard for the application (SINGLE-GUARD INVARIANT). */
export const SINGLE_GUARD_NAME = 'web'
