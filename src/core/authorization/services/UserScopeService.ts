import { ScopeLevel } from '@/lib/generated/prisma/client';
import { hasPermission, hasAnyRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards';
import { TIER_PERMISSION_CODES, ROLE_NAMES } from '@/core/config/rbac.config';

export type EffectiveScope =
  | { level: 'HQ'; label?: string }
  | { level: 'AREA'; areaIds: string[]; areaName?: string; areaNames?: Record<string, string> }
  | { level: 'UNIT'; unitsByArea: Record<string, string[]>; areaName?: string; unitName?: string; areaNames?: Record<string, string>; unitNames?: Record<string, string> }
  | { level: 'DENY' };

export interface UserScopeDetails {
  scope_level: 'HQ' | 'AREA' | 'UNIT' | 'BOARD' | 'SYSTEM' | 'DENY';
  area_cd?: string | null;
  area_name?: string | null;
  mine_cd?: string | null;
  unit_name?: string | null;
  display_text: string;
  badge_label: string;
  sub_label?: string | null;
  is_super_admin?: boolean;
  is_board?: boolean;
}

export interface ScopeInputItem {
  scope_level: ScopeLevel | string;
  area_cd: string | null;
  mine_cd: string | null;
  effective_to?: Date | string | null;
  area?: { area_cd?: string; area_en?: string } | null;
  mine?: { mine_cd?: string; mine_en?: string; area_cd?: string | null } | null;
}

export class UserScopeService {
  private static setNested(obj: any, path: string, value: any) {
    const parts = path.split('.');
    let current = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!current[parts[i]]) current[parts[i]] = {};
      current = current[parts[i]];
    }
    current[parts[parts.length - 1]] = value;
    return obj;
  }

  /**
   * Generates a Prisma where clause for the organization scope.
   */
  static scopeToWhere(scope: EffectiveScope, areaField = 'area_cd', mineField = 'mine_cd') {
    if (scope.level === 'DENY') return this.setNested({}, areaField, { in: [] });
    if (scope.level === 'HQ') return {};
    
    if (scope.level === 'AREA') {
      return this.setNested({}, areaField, { in: scope.areaIds });
    }
    
    // UNIT level
    return {
      OR: Object.entries(scope.unitsByArea).map(([areaId, mineIds]) => {
        const cond = {};
        this.setNested(cond, areaField, areaId);
        this.setNested(cond, mineField, { in: mineIds });
        return cond;
      }),
    };
  }

  /**
   * Generates a Prisma where clause that includes scope visibility and personal visibility (creator/approver).
   */
  static visibilityWhere(
    scope: EffectiveScope, 
    userId: string, 
    areaField = 'area_cd', 
    mineField = 'mine_cd',
    creatorField = 'entry_by',
    approverField?: string
  ) {
    if (scope.level === 'DENY') return { [areaField]: { in: [] } };
    const orConditions: any[] = [
      this.scopeToWhere(scope, areaField, mineField)
    ];

    if (creatorField) {
      orConditions.push(this.setNested({}, creatorField, userId));
    }

    if (approverField) {
      orConditions.push(this.setNested({}, approverField, userId));
    }

    return { OR: orConditions };
  }

  /**
   * Converts a list of user_org_scope rows into the EffectiveScope format.
   * Filters out expired rows (effective_to in the past), respects HQ privilege,
   * aggregates all distinct areas for AREA level, and all distinct mines across areas for UNIT level.
   * Also extracts human-readable area and unit names if present.
   */
  static buildEffectiveScope(
    scopes: ScopeInputItem[]
  ): EffectiveScope {
    if (!scopes || scopes.length === 0) return { level: 'DENY' };

    const now = Date.now();
    const activeScopes = scopes.filter(s => {
      if (!s.effective_to) return true;
      const exp = new Date(s.effective_to).getTime();
      return isNaN(exp) || exp > now;
    });

    if (activeScopes.length === 0) return { level: 'DENY' };

    // Any active HQ scope elevates to HQ
    if (activeScopes.some(s => s.scope_level === 'HQ')) {
      return { level: 'HQ' };
    }

    const areaScopes = activeScopes.filter(s => s.scope_level === 'AREA' && s.area_cd);
    const unitScopes = activeScopes.filter(s => s.scope_level === 'UNIT' && s.area_cd);

    // Build area name and unit name mappings
    const areaNames: Record<string, string> = {};
    const unitNames: Record<string, string> = {};

    for (const s of activeScopes) {
      if (s.area_cd) {
        const key = s.area_cd.trim();
        if (s.area?.area_en) {
          areaNames[key] = s.area.area_en;
        } else if (!areaNames[key]) {
          areaNames[key] = key;
        }
      }
      if (s.mine_cd) {
        const key = s.mine_cd.trim();
        if (s.mine?.mine_en) {
          unitNames[key] = s.mine.mine_en;
        } else if (!unitNames[key]) {
          unitNames[key] = key;
        }
      }
    }

    if (areaScopes.length > 0 && unitScopes.length === 0) {
      const areaIds = Array.from(new Set(areaScopes.map(s => s.area_cd!.trim())));
      const primaryAreaId = areaIds[0];
      const areaName = areaNames[primaryAreaId] || primaryAreaId;
      return {
        level: 'AREA',
        areaIds,
        areaName,
        areaNames,
      };
    }

    if (unitScopes.length > 0) {
      const unitsByArea: Record<string, string[]> = {};
      for (const s of unitScopes) {
        if (!s.area_cd) continue;
        const areaKey = s.area_cd.trim();
        if (!unitsByArea[areaKey]) {
          unitsByArea[areaKey] = [];
        }
        if (s.mine_cd) {
          const mineKey = s.mine_cd.trim();
          if (!unitsByArea[areaKey].includes(mineKey)) {
            unitsByArea[areaKey].push(mineKey);
          }
        }
      }

      // If user also has AREA scopes, AREA level covers all mines in those areas
      if (areaScopes.length > 0) {
        const areaIds = Array.from(new Set(areaScopes.map(s => s.area_cd!.trim())));
        const primaryAreaId = areaIds[0];
        const areaName = areaNames[primaryAreaId] || primaryAreaId;
        return {
          level: 'AREA',
          areaIds,
          areaName,
          areaNames,
        };
      }

      const primaryAreaKey = Object.keys(unitsByArea)[0] || '';
      const primaryUnitKey = unitsByArea[primaryAreaKey]?.[0] || '';
      const areaName = areaNames[primaryAreaKey] || primaryAreaKey;
      const unitName = unitNames[primaryUnitKey] || primaryUnitKey;

      return {
        level: 'UNIT',
        unitsByArea,
        areaName,
        unitName,
        areaNames,
        unitNames,
      };
    }

    if (areaScopes.length > 0) {
      const areaIds = Array.from(new Set(areaScopes.map(s => s.area_cd!.trim())));
      const primaryAreaId = areaIds[0];
      const areaName = areaNames[primaryAreaId] || primaryAreaId;
      return {
        level: 'AREA',
        areaIds,
        areaName,
        areaNames,
      };
    }

    return { level: 'DENY' };
  }

  /**
   * Resolves display details for the auth user's operational scope.
   * Adheres strictly to canonical role & tier hierarchy guards (no inline string comparisons).
   */
  static resolveScopeDetails(user: {
    roles?: string[] | null;
    permissions?: string[] | null;
    scope?: any;
  } | null | undefined): UserScopeDetails {
    if (!user) {
      return {
        scope_level: 'DENY',
        display_text: 'Unknown Scope',
        badge_label: 'No Scope',
      };
    }

    // 1. Privileged / Super Administrator: Corporate HQ with wildcard privilege
    if (isPrivileged(user)) {
      return {
        scope_level: 'SYSTEM',
        display_text: 'Corporate HQ',
        badge_label: 'Corporate HQ',
        sub_label: 'Super Admin',
        is_super_admin: true,
      };
    }

    const scope = user.scope;

    // 2. Check explicit organizational scope assigned in user_org_scope
    if (scope && scope.level === 'UNIT') {
      const areaName = scope.areaName || 'Area';
      const unitName = scope.unitName || 'Unit';
      const displayText = `${areaName} • ${unitName}`;
      return {
        scope_level: 'UNIT',
        area_cd: Object.keys(scope.unitsByArea || {})[0] || null,
        area_name: areaName,
        mine_cd: Object.values(scope.unitsByArea || {})[0]?.[0] || null,
        unit_name: unitName,
        display_text: displayText,
        badge_label: displayText,
        sub_label: areaName,
      };
    }

    if (scope && scope.level === 'AREA') {
      const areaName = scope.areaName || scope.areaIds?.[0] || 'Area Office';
      return {
        scope_level: 'AREA',
        area_cd: scope.areaIds?.[0] || null,
        area_name: areaName,
        display_text: areaName,
        badge_label: areaName,
        sub_label: 'Area Office',
      };
    }

    if (scope && scope.level === 'HQ') {
      return {
        scope_level: 'HQ',
        display_text: 'Headquarters (HQ)',
        badge_label: 'ECL Corporate HQ',
        sub_label: 'HQ Office',
      };
    }

    // 3. Fallbacks based on canonical tier permissions and roles (via auth-user-guards)
    if (hasPermission(user, TIER_PERMISSION_CODES.BOARD) || hasAnyRole(user, ['Board', 'CMD', 'Director'])) {
      return {
        scope_level: 'BOARD',
        display_text: 'Board Office',
        badge_label: 'Board Office',
        sub_label: 'Board of Directors',
        is_board: true,
      };
    }

    if (hasPermission(user, TIER_PERMISSION_CODES.HQ) || hasAnyRole(user, ['GM LRE', 'Director Technical', 'HQ Office'])) {
      return {
        scope_level: 'HQ',
        display_text: 'Headquarters (HQ)',
        badge_label: 'ECL Corporate HQ',
        sub_label: 'HQ Office',
      };
    }

    if (hasPermission(user, TIER_PERMISSION_CODES.AREA) || hasAnyRole(user, ['Area General Manager', 'Area Land Officer', 'Area Office', ROLE_NAMES.AREA_GM, ROLE_NAMES.LAND_OFFICER_LRE])) {
      return {
        scope_level: 'AREA',
        display_text: 'Area Office',
        badge_label: 'Area Office',
        sub_label: 'Area Office',
      };
    }

    if (hasPermission(user, TIER_PERMISSION_CODES.UNIT) || hasAnyRole(user, ['Unit Officer', 'Colliery Manager', 'Project Officer', 'Surveyor', 'Land Clerk', ROLE_NAMES.UNIT_OFFICER])) {
      return {
        scope_level: 'UNIT',
        display_text: 'Unit Office',
        badge_label: 'Unit Office',
        sub_label: 'Unit Office',
      };
    }

    return {
      scope_level: 'DENY',
      display_text: 'Corporate HQ',
      badge_label: 'ECL Internal',
      sub_label: 'HQ Office',
    };
  }
}

