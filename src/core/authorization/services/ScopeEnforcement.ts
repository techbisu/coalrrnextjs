import 'server-only';

import { UserScopeService, type EffectiveScope } from './UserScopeService';
import { db } from '@/lib/db';
import { isPrivileged } from '@/core/authorization/privilege';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';
import type { AuthUser } from '@/lib/auth';

/**
 * Parse cross_colliery_cds from Array, JSON string, or comma-delimited string.
 */
function parseCrossCollieryCodes(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((x) => (typeof x === 'string' ? x.trim() : String(x).trim()))
      .filter((x) => x.length > 0);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed
            .map((x) => (typeof x === 'string' ? x.trim() : String(x).trim()))
            .filter((x) => x.length > 0);
        }
      } catch {
        // Fall back to comma-separated
      }
    }
    if (trimmed.includes(',')) {
      return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    }
    return [trimmed];
  }
  return [];
}

/**
 * ScopeEnforcement — org-scope filtering for module routes (RBAC Phase 4).
 *
 * Two enforcement modes (A3 split):
 *  - LIST endpoints  → `scopedWhere()` INSIDE the repository query (no N+1,
 *    no post-filtering) so pagination/aggregation stay correct.
 *  - DETAIL/ACTION   → `assertEntityInScope()` returns `false` for entities
 *    outside the caller's scope; routes convert that into a 404-class denial
 *    or 403 Forbidden.
 *
 * HQ scope sees everything (empty where). A missing or expired scope denies
 * access; permission gates do not turn an absent organizational assignment
 * into unrestricted visibility.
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
    if (!scope) return { [areaField]: { in: [] } };
    return UserScopeService.scopeToWhere(scope, areaField, mineField);
  }

  /**
   * Detail/action gate: true iff the entity is within the caller's scope.
   * `entity` must carry (possibly nested via field paths) the area/mine keys,
   * and optionally cross_colliery_cds for proposals spanning adjacent mines.
   */
  static assertEntityInScope(
    scope: EffectiveScope | null | undefined,
    entity: Record<string, unknown> | null | undefined,
    areaField = 'area_cd',
    mineField = 'mine_cd',
    crossCollieryField = 'cross_colliery_cds'
  ): boolean {
    if (!scope) return false;
    if ((scope as any).all === true || scope.level === 'HQ') return true;
    if (!entity) return false;

    const areaValue =
      pickPath(entity, areaField) ??
      pickPath(entity, 'areaCd') ??
      pickPath(entity, 'area_cd') ??
      pickPath(entity, 'area_office');
    const mineValue =
      pickPath(entity, mineField) ??
      pickPath(entity, 'mineCd') ??
      pickPath(entity, 'mine_cd') ??
      pickPath(entity, 'collieryCode');
    const rawCross =
      pickPath(entity, crossCollieryField) ??
      pickPath(entity, 'crossCollieryCds') ??
      pickPath(entity, 'cross_colliery_cds') ??
      pickPath(entity, 'adjacent_collieries_raw') ??
      pickPath(entity, 'adjacentCollieries');
    const crossMineCds = parseCrossCollieryCodes(rawCross);

    if (scope.level === 'AREA') {
      return areaValue != null && scope.areaIds.includes(String(areaValue));
    }

    if (scope.level === 'UNIT') {
      // 1. Primary mine check under caller's assigned areas
      const areaMatches = areaValue != null && scope.unitsByArea[String(areaValue)] != null;
      if (areaMatches) {
        const mineIds = scope.unitsByArea[String(areaValue)];
        if (mineIds.length === 0) return true; // area-wide unit assignment
        if (mineValue != null && mineIds.includes(String(mineValue))) return true;
      }

      // 2. Cross colliery check: if any adjacent mine belongs to caller's assigned units
      if (crossMineCds.length > 0) {
        for (const [_, mineIds] of Object.entries(scope.unitsByArea)) {
          if (crossMineCds.some((cd) => mineIds.includes(cd))) {
            return true;
          }
        }
      }
      return false;
    }

    return false;
  }

  /**
   * Async proposal-aware scope gate.
   * If sync check passes, resolves immediately.
   * For AREA scope, if primary area_cd does not match, queries db.mine to determine
   * if any colliery in `cross_colliery_cds` (or `mine_cd`) falls under caller's areas.
   */
  static async assertProposalScopeAsync(
    scope: EffectiveScope | null | undefined,
    entity: Record<string, unknown> | null | undefined,
    areaField = 'area_cd',
    mineField = 'mine_cd',
    crossCollieryField = 'cross_colliery_cds'
  ): Promise<boolean> {
    if (!scope) return false;
    if ((scope as any).all === true || scope.level === 'HQ') return true;
    if (!entity) return false;

    // Fast-path: sync check passes
    if (this.assertEntityInScope(scope, entity, areaField, mineField, crossCollieryField)) {
      return true;
    }

    const areaValue =
      pickPath(entity, areaField) ??
      pickPath(entity, 'areaCd') ??
      pickPath(entity, 'area_cd') ??
      pickPath(entity, 'area_office');
    const mineValue =
      pickPath(entity, mineField) ??
      pickPath(entity, 'mineCd') ??
      pickPath(entity, 'mine_cd') ??
      pickPath(entity, 'collieryCode');
    const rawCross =
      pickPath(entity, crossCollieryField) ??
      pickPath(entity, 'crossCollieryCds') ??
      pickPath(entity, 'cross_colliery_cds') ??
      pickPath(entity, 'adjacent_collieries_raw') ??
      pickPath(entity, 'adjacentCollieries');
    const crossMineCds = parseCrossCollieryCodes(rawCross);

    // If AREA scope, check if cross-colliery mines or primary mine belong to caller's area(s)
    if (scope.level === 'AREA') {
      const candidateMines = [...crossMineCds];
      if (mineValue != null && typeof mineValue === 'string') {
        candidateMines.push(mineValue);
      }
      if (candidateMines.length > 0) {
        try {
          const match = await db.mine.findFirst({
            where: {
              mine_cd: { in: candidateMines },
              area_cd: { in: scope.areaIds },
              is_active: true,
            },
            select: { mine_cd: true },
          });
          if (match) return true;
        } catch {
          // If DB query fails, fall back to false
        }
      }
    }

    // If UNIT scope with area-wide assignment, check if cross mines belong to that area
    if (scope.level === 'UNIT') {
      const areaWideAreas = Object.entries(scope.unitsByArea)
        .filter(([_, mines]) => mines.length === 0)
        .map(([area]) => area);
      if (areaWideAreas.length > 0 && crossMineCds.length > 0) {
        try {
          const match = await db.mine.findFirst({
            where: {
              mine_cd: { in: crossMineCds },
              area_cd: { in: areaWideAreas },
              is_active: true,
            },
            select: { mine_cd: true },
          });
          if (match) return true;
        } catch {
          // Fall back to false
        }
      }
    }

    return false;
  }

  /**
   * Detail / Access gate for Land Acquisition Proposals.
   * Returns true if:
   * 1. User is Super Admin / Privileged (holds '*' wildcard permission)
   * 2. User scope covers the proposal (primary area/mine or cross_colliery_cds)
   * 3. User is the creator / initiator (entry_by matches user id/name/email)
   * 4. User is current claim holder on the active workflow process
   * 5. User is an active participant with actions recorded in workflow history
   */
  static async canAccessProposal(
    user: AuthUser,
    proposalId: string,
    proposalData?: Record<string, unknown> | null
  ): Promise<boolean> {
    if (!user) return false;

    // 1. Super Admin / Privileged bypass (BR: holding '*' wildcard permission)
    if (isPrivileged(user) || (user.scope as any)?.all === true) {
      return true;
    }

    // 2. Resolve proposal entity
    let entity = proposalData;
    if (!entity || (!entity.area_cd && !(entity as any).areaCd)) {
      try {
        const row = await db.acq_proposal.findUnique({
          where: { proposal_id: proposalId },
          select: {
            area_cd: true,
            mine_cd: true,
            cross_colliery_cds: true,
            entry_by: true,
          },
        });
        if (row) {
          entity = { ...entity, ...row };
        }
      } catch {
        // Query error
      }
    }

    if (!entity) {
      return false;
    }

    // 3. Creator check: initiator always has access to their own proposal
    const entryBy = entity.entry_by ?? (entity as any).proposed_by;
    if (
      entryBy &&
      (String(entryBy) === String(user.id) ||
        (user.name && String(entryBy).toLowerCase() === user.name.toLowerCase()) ||
        (user.email && String(entryBy).toLowerCase() === user.email.toLowerCase()))
    ) {
      return true;
    }

    // 4. Claim holder check: user currently holds active claim on this workflow process
    const userIdNum = Number(user.id);
    if (!isNaN(userIdNum)) {
      try {
        const activeClaim = await db.process.findFirst({
          where: {
            entity_type: {
              in: [CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, 'acq_proposal', 'proposal'],
            },
            entity_id: proposalId,
            claimed_by: userIdNum,
          },
          select: { id: true },
        });
        if (activeClaim) return true;

        // 5. Active participant check: user has participated in workflow action history
        const action = await db.workflow_action.findFirst({
          where: {
            actor_id: userIdNum,
            process: {
              entity_id: proposalId,
              entity_type: {
                in: [CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, 'acq_proposal', 'proposal'],
              },
            },
          },
          select: { id: true },
        });
        if (action) return true;
      } catch {
        // Non-critical if process table lookup fails
      }
    }

    // 6. Geographic scope assertion against area_cd, mine_cd, and cross_colliery_cds
    return await this.assertProposalScopeAsync(user.scope, entity);
  }

  /**
   * Workflow transition execution gate for Land Acquisition Proposals.
   * Asserts that `user.scope` permits acting on this entity (or user is super admin).
   */
  static async canExecuteProposalWorkflow(
    user: AuthUser,
    proposalId: string,
    proposalData?: Record<string, unknown> | null
  ): Promise<boolean> {
    if (!user) return false;

    // 1. Super Admin / Privileged bypass
    if (isPrivileged(user) || (user.scope as any)?.all === true) {
      return true;
    }

    // 2. Resolve proposal entity if not supplied
    let entity = proposalData;
    if (!entity || (!entity.area_cd && !(entity as any).areaCd)) {
      try {
        entity = await db.acq_proposal.findUnique({
          where: { proposal_id: proposalId },
          select: {
            area_cd: true,
            mine_cd: true,
            cross_colliery_cds: true,
          },
        });
      } catch {
        // Query error
      }
    }

    if (!entity) {
      return false;
    }

    // 3. Assert organizational scope permits acting on this entity
    return await this.assertProposalScopeAsync(user.scope, entity);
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

