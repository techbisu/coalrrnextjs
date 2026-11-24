/**
 * Canonical Designation to Scope Configuration (COALRR Platform).
 *
 * Enforces ADR DEC-56:
 * Operational interactive logins at Corporate HQ are strictly limited to
 * Land & Revenue / Land & Estate (L&RE) Department officers and General Manager (GM L&RE).
 * Functional Directors (Director Personnel, Director Technical, Director Finance),
 * CMD, and Corporate Board are strictly OFFLINE and must NOT appear in the
 * interactive designation list; their approvals are recorded exclusively via
 * Evidentiary Milestones (manual_milestone).
 */

export type ScopeLevel = 'UNIT' | 'AREA' | 'HQ';

export const SCOPE_LEVELS: readonly ScopeLevel[] = ['UNIT', 'AREA', 'HQ'] as const;

/**
 * Designated positions operating at the Colliery / Unit level.
 * Requires both area_cd and mine_cd.
 */
export const UNIT_DESIGNATIONS = [
  'Surveyor',
  'Unit Surveyor',
  'Colliery Manager',
  'Project Agent',
  'Land Clerk',
  'Revenue Inspector',
  'Dealing Assistant (Unit)',
  'Unit Personnel Officer',
  'Unit DEO',
] as const;

/**
 * Designated positions operating at the Area HQ level.
 * Requires area_cd; mine_cd must be null.
 */
export const AREA_DESIGNATIONS = [
  'Area Land Officer',
  'Area Land Cell Member',
  'Area General Manager',
  'Area Personnel Manager',
  'Area Finance Manager',
  'Area Revenue Officer',
  'Area Survey Officer',
  'Area Project Officer',
] as const;

/**
 * Designated positions operating at Corporate HQ level.
 * Restricted strictly to L&RE Department and GM (L&RE) per ADR DEC-56.
 * area_cd and mine_cd must both be null.
 */
export const HQ_DESIGNATIONS = [
  'Land Officer (L&RE)',
  'General Manager (L&RE)',
  'Assistant Manager (L&RE)',
  'Manager (L&RE)',
  'Senior Manager (L&RE)',
  'Chief Manager (L&RE)',
] as const;

export type UnitDesignation = (typeof UNIT_DESIGNATIONS)[number];
export type AreaDesignation = (typeof AREA_DESIGNATIONS)[number];
export type HqDesignation = (typeof HQ_DESIGNATIONS)[number];
export type Designation = UnitDesignation | AreaDesignation | HqDesignation;

export const DESIGNATIONS_BY_SCOPE: Record<ScopeLevel, readonly string[]> = {
  UNIT: UNIT_DESIGNATIONS,
  AREA: AREA_DESIGNATIONS,
  HQ: HQ_DESIGNATIONS,
};

/**
 * Static lookup map from Designation string to canonical ScopeLevel.
 */
export const DESIGNATION_SCOPE_MAP: Record<string, ScopeLevel> = {
  // UNIT designations
  'Surveyor': 'UNIT',
  'Unit Surveyor': 'UNIT',
  'Colliery Manager': 'UNIT',
  'Project Agent': 'UNIT',
  'Land Clerk': 'UNIT',
  'Revenue Inspector': 'UNIT',
  'Dealing Assistant (Unit)': 'UNIT',
  'Unit Personnel Officer': 'UNIT',
  'Unit DEO': 'UNIT',

  // AREA designations
  'Area Land Officer': 'AREA',
  'Area Land Cell Member': 'AREA',
  'Area General Manager': 'AREA',
  'Area Personnel Manager': 'AREA',
  'Area Finance Manager': 'AREA',
  'Area Revenue Officer': 'AREA',
  'Area Survey Officer': 'AREA',
  'Area Project Officer': 'AREA',

  // HQ designations (ADR DEC-56: strictly L&RE Department & GM L&RE)
  'Land Officer (L&RE)': 'HQ',
  'General Manager (L&RE)': 'HQ',
  'Assistant Manager (L&RE)': 'HQ',
  'Manager (L&RE)': 'HQ',
  'Senior Manager (L&RE)': 'HQ',
  'Chief Manager (L&RE)': 'HQ',
};

/**
 * Infers the organization ScopeLevel from a user's designation.
 * Performs trimmed exact lookup with case-insensitive fallback.
 * Returns null if the designation is unrecognized.
 */
export function inferScopeFromDesignation(designation: string): ScopeLevel | null {
  if (!designation) return null;
  const trimmed = designation.trim();
  if (DESIGNATION_SCOPE_MAP[trimmed]) {
    return DESIGNATION_SCOPE_MAP[trimmed];
  }

  const lower = trimmed.toLowerCase();
  for (const [key, scope] of Object.entries(DESIGNATION_SCOPE_MAP)) {
    if (key.toLowerCase() === lower) {
      return scope;
    }
  }

  return null;
}

/**
 * Validates organizational scope assignment rules:
 * - HQ: cannot have area_cd or mine_cd.
 * - AREA: must have area_cd, cannot have mine_cd.
 * - UNIT: must have both area_cd and mine_cd.
 */
export function validateScopeRequirements(
  scope: ScopeLevel,
  areaCd?: string | null,
  mineCd?: string | null
): { valid: boolean; error?: string } {
  const trimmedArea = areaCd?.trim() || null;
  const trimmedMine = mineCd?.trim() || null;

  switch (scope) {
    case 'HQ':
      if (trimmedArea || trimmedMine) {
        return {
          valid: false,
          error: 'Corporate HQ scope does not accept Area or Unit/Mine assignment.',
        };
      }
      return { valid: true };

    case 'AREA':
      if (!trimmedArea) {
        return {
          valid: false,
          error: 'Area scope requires an Area code (area_cd).',
        };
      }
      if (trimmedMine) {
        return {
          valid: false,
          error: 'Area scope covers the entire area and cannot be restricted to a specific Unit/Mine.',
        };
      }
      return { valid: true };

    case 'UNIT':
      if (!trimmedArea) {
        return {
          valid: false,
          error: 'Unit scope requires an Area code (area_cd).',
        };
      }
      if (!trimmedMine) {
        return {
          valid: false,
          error: 'Unit scope requires a Colliery/Mine code (mine_cd).',
        };
      }
      return { valid: true };

    default:
      return {
        valid: false,
        error: `Unknown scope level: ${scope}`,
      };
  }
}
