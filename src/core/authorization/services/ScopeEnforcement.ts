import 'server-only';

import { UserScopeService, type EffectiveScope } from './UserScopeService';

/**
 * ScopeEnforcement — org-scope filtering for module routes (RBAC Phase 4).
 *
 * Two enforcement modes (A3 split):
 *  - LIST endpoints  → `scopedWhere()` INSIDE the repository query (no N+1,
 *    no post-filtering) so pagination/aggregation stay correct.
 *  - DETAIL/ACTION   → `assertEntityInScope()` returns `false` for entities
 *    outside the caller's scope; routes convert that into a 404-class denial
 *    (resource "not found" from the caller's perspective — never a 403 that
 *    confirms existence).
 *
 * HQ scope sees everything (empty where). A missing scope defaults to HQ —
 * scope rows are organization assignments; permission gates remain the
 * primary control, scope is a visibility restriction on top.
 */
export class ScopeEnforcement {
  /**
   * Prisma `where` fragment restricting an entity table to the caller's scope.
   * Pass through to the repository's findMany/findAll call.
   */
  static scopedWhere(
    scope: EffectiveScope | null | undefined,
    areaField = 'area_cd',
    mineField = 'mine_cd'
  ): Record<string, unknown> {
    if (!scope) return {};
    return UserScopeService.scopeToWhere(scope, areaField, mineField);
  }

  /**
   * Detail/action gate: true iff the entity is within the caller's scope.
   * `entity` must carry (possibly nested via field paths) the area/mine keys.
   */
  static assertEntityInScope(
    scope: EffectiveScope | null | undefined,
    entity: Record<string, unknown> | null | undefined,
    areaField = 'area_cd',
    mineField = 'mine_cd'
  ): boolean {
    if (!scope || scope.level === 'HQ') return true;
    if (!entity) return false;

    const areaValue = pickPath(entity, areaField);
    const mineValue = pickPath(entity, mineField);

    if (scope.level === 'AREA') {
      return areaValue != null && scope.areaIds.includes(String(areaValue));
    }

    // UNIT level: mine must belong to one of the caller's assigned areas.
    const areaMatches = areaValue != null && scope.unitsByArea[String(areaValue)] != null;
    if (!areaMatches) return false;
    const mineIds = scope.unitsByArea[String(areaValue)];
    if (mineIds.length === 0) return true; // area-wide unit assignment
    return mineValue != null && mineIds.includes(String(mineValue));
  }
}

/** Resolve a dotted path ('plot.mouza.area_cd') against a plain object. */
function pickPath(obj: Record<string, unknown>, path: string): unknown {
  let cur: unknown = obj;
  for (const seg of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

export type { EffectiveScope };
