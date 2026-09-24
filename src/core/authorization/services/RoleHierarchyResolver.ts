import 'server-only';

import { isPrivileged } from '@/core/authorization/privilege';
import {
  WILDCARD_PERMISSION,
  TIER_PERMISSION_CODES,
} from '@/core/config/rbac.config';

/**
 * RoleHierarchyResolver
 *
 * Resolves whether a subject satisfies a workflow role requirement.
 *
 * Matching is EXACT — no substring or fuzzy heuristics (RBAC unification):
 *  - `'all'`              → routing sentinel, always true.
 *  - `'*'`                → visible privilege override: true iff the subject
 *                           holds the wildcard permission (the task still shows
 *                           its real assignee — A8).
 *  - Tier codes           → satisfied by HOLDING the corresponding `tier.*`
 *                           permission (tiers are permissions — A7):
 *                           `unit_office`, `area_office`, `hq_office`, `board`
 *                           (+ short forms `unit`, `area`, `hq`).
 *  - Office-routing codes → EXACT equality on normalized `role.name`
 *                           (e.g. `gm_lre` matches role `GM LRE` only).
 *                           This is routing semantics, not authorization (A8).
 *
 * `permissions` is optional for call sites that only have role names; tier and
 * wildcard requirements then fail closed (deny) rather than guess.
 */
export class RoleHierarchyResolver {
  static matches(
    subjectRole: string | null | undefined,
    requiredRole: string | null | undefined,
    permissions?: string[] | null
  ): boolean {
    const required = (requiredRole ?? '').trim().toLowerCase();
    if (!required || required === 'all') return true;

    if (required === WILDCARD_PERMISSION) {
      return isPrivileged({ permissions: permissions ?? null });
    }

    const roleName = (subjectRole ?? '').trim().toLowerCase();

    // Tier requirements resolve through tier.* permission holding (A7).
    if (required === 'unit_office' || required === 'unit') {
      return (permissions ?? []).includes(TIER_PERMISSION_CODES.UNIT);
    }
    if (required === 'area_office' || required === 'area') {
      return (permissions ?? []).includes(TIER_PERMISSION_CODES.AREA);
    }
    if (required === 'hq_office' || required === 'hq') {
      return (permissions ?? []).includes(TIER_PERMISSION_CODES.HQ);
    }
    if (required === 'board') {
      return (permissions ?? []).includes(TIER_PERMISSION_CODES.BOARD);
    }

    // Office-routing requirements: exact normalized role.name equality (A8).
    // `gm_lre` ⇔ 'GM LRE'; `gm_planning` ⇔ 'GM Planning'; etc.
    const norm = (s: string) => s.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    return !!roleName && norm(roleName) === norm(required);
  }
}
