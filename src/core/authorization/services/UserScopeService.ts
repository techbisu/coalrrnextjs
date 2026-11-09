import { ScopeLevel } from '@/lib/generated/prisma/client';

export type EffectiveScope =
  | { level: 'HQ' }
  | { level: 'AREA'; areaIds: string[] }
  | { level: 'UNIT'; unitsByArea: Record<string, string[]> }
  | { level: 'DENY' };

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
   */
  static buildEffectiveScope(
    scopes: { scope_level: ScopeLevel; area_cd: string | null; mine_cd: string | null; effective_to?: Date | string | null }[]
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

    if (areaScopes.length > 0 && unitScopes.length === 0) {
      const areaIds = Array.from(new Set(areaScopes.map(s => s.area_cd!.trim())));
      return { level: 'AREA', areaIds };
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
        return { level: 'AREA', areaIds };
      }

      return { level: 'UNIT', unitsByArea };
    }

    if (areaScopes.length > 0) {
      const areaIds = Array.from(new Set(areaScopes.map(s => s.area_cd!.trim())));
      return { level: 'AREA', areaIds };
    }

    return { level: 'DENY' };
  }
}
