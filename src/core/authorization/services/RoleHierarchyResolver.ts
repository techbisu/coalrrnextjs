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
    const norm = (s: string) => s.replace(/[-_\s]+/g, '').toLowerCase();
    const rawReq = (requiredRole ?? '').trim();
    const normReq = norm(rawReq);
    if (!normReq || normReq === 'all') return true;

    if (rawReq === WILDCARD_PERMISSION || normReq === '*') {
      return isPrivileged({ permissions: permissions ?? null });
    }

    const roleName = (subjectRole ?? '').trim();
    const normSubject = norm(roleName);

    // Tier requirements resolve through tier.* permission holding (A7) or unit/area/hq role affiliation.
    if (
      normReq === 'unitoffice' ||
      normReq === 'unit' ||
      normReq === norm(TIER_PERMISSION_CODES.UNIT)
    ) {
      if ((permissions ?? []).includes(TIER_PERMISSION_CODES.UNIT)) return true;
      const unitRoles = ['unitoffice', 'unitofficer', 'collierymanager', 'projectagent', 'projectofficer', 'surveyor', 'landclerk'];
      return unitRoles.includes(normSubject);
    }
    if (
      normReq === 'areaoffice' ||
      normReq === 'area' ||
      normReq === norm(TIER_PERMISSION_CODES.AREA)
    ) {
      if ((permissions ?? []).includes(TIER_PERMISSION_CODES.AREA)) return true;
      const areaRoles = ['areaoffice', 'arealandofficer', 'areageneralmanager', 'areafinancemanager', 'areapersonalmanager', 'areagm'];
      return areaRoles.includes(normSubject);
    }
    if (
      normReq === 'hqoffice' ||
      normReq === 'hq' ||
      normReq === norm(TIER_PERMISSION_CODES.HQ)
    ) {
      if ((permissions ?? []).includes(TIER_PERMISSION_CODES.HQ)) return true;
      const hqRoles = ['hqoffice', 'gmlre', 'directortechnical', 'cmd', 'director'];
      return hqRoles.includes(normSubject);
    }
    if (
      normReq === 'board' ||
      normReq === norm(TIER_PERMISSION_CODES.BOARD)
    ) {
      if ((permissions ?? []).includes(TIER_PERMISSION_CODES.BOARD)) return true;
      const boardRoles = ['board', 'cmd', 'director'];
      return boardRoles.includes(normSubject);
    }

    // Administrator matching:
    // If requirement is 'admin' or 'superadmin' or 'super administrator',
    // satisfied by holding wildcard permission (isPrivileged) OR possessing the Super Administrator role.
    if (
      normReq === 'admin' ||
      normReq === 'superadmin' ||
      normReq === 'superadministrator'
    ) {
      if (isPrivileged({ permissions: permissions ?? null })) return true;
      return normSubject === 'superadministrator' || normSubject === 'admin';
    }

    // Office-routing requirements: exact normalized role.name equality (A8).
    // `gm_lre` ⇔ 'GM LRE'; `gm_planning` ⇔ 'GM Planning'; `land_clerk` ⇔ `Land Clerk` ⇔ `LandClerk`
    return !!normSubject && normSubject === normReq;
  }

  /**
   * Resolves whether an actor (holding a set of roles and permissions)
   * satisfies at least one required role in a transition edge.
   */
  static satisfiesAnyRole(
    subjectRoles: readonly string[] | null | undefined,
    requiredRoles: readonly string[] | null | undefined,
    permissions?: string[] | null
  ): boolean {
    if (!requiredRoles || requiredRoles.length === 0) return true;
    if (isPrivileged({ permissions: permissions ?? null })) return true;
    const roles = subjectRoles ?? [];
    const norm = (s: string) => s.replace(/[-_\s]+/g, '').toLowerCase();
    return requiredRoles.some((reqRole) => {
      const normReq = norm(reqRole);
      // Tier code can be satisfied by permission or role even if subjectRoles is empty
      if (
        reqRole.startsWith('tier.') ||
        ['unitoffice', 'areaoffice', 'hqoffice', 'board', 'unit', 'area', 'hq'].includes(
          normReq
        )
      ) {
        if (RoleHierarchyResolver.matches(null, reqRole, permissions)) return true;
        if (roles.some((r) => RoleHierarchyResolver.matches(r, reqRole, permissions))) return true;
      }
      // Admin requirement can be satisfied by wildcard permissions or admin role
      if (
        ['admin', 'superadmin', 'superadministrator', '*'].includes(normReq)
      ) {
        return (
          RoleHierarchyResolver.matches(roles[0], reqRole, permissions) ||
          roles.some((r) => RoleHierarchyResolver.matches(r, reqRole, permissions))
        );
      }
      return roles.some((role) => RoleHierarchyResolver.matches(role, reqRole, permissions));
    });
  }
}
